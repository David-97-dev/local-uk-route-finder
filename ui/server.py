#!/usr/bin/env python3
"""Tiny local server for the route-finder UI.

Serves the static page and forwards API calls to the local backends, so the
browser only ever talks to one localhost origin (no CORS setup needed):

  /api/search   -> Photon      http://127.0.0.1:2322/api
  /api/reverse  -> Photon      http://127.0.0.1:2322/reverse
  /api/route    -> GraphHopper http://127.0.0.1:8989/route

Standard library only. Listens on 127.0.0.1 so nothing outside this machine
can reach it.
"""
import http.server
import os
import sys
import urllib.error
import urllib.request

HOST = "127.0.0.1"
PORT = int(os.environ.get("UI_PORT", "8080"))
PHOTON = os.environ.get("PHOTON_URL", "http://127.0.0.1:2322")
GRAPHHOPPER = os.environ.get("GRAPHHOPPER_URL", "http://127.0.0.1:8989")

ROUTES = {
    "/api/search": PHOTON + "/api",
    "/api/reverse": PHOTON + "/reverse",
    "/api/route": GRAPHHOPPER + "/route",
}

HERE = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=HERE, **kwargs)

    def do_GET(self):
        path, _, query = self.path.partition("?")
        upstream = ROUTES.get(path)
        if upstream is None:
            return super().do_GET()
        url = upstream + ("?" + query if query else "")
        try:
            with urllib.request.urlopen(url, timeout=15) as resp:
                status, body = resp.status, resp.read()
        except urllib.error.HTTPError as e:  # pass 4xx/5xx bodies through (GraphHopper explains errors in JSON)
            status, body = e.code, e.read()
        except (urllib.error.URLError, TimeoutError) as e:
            status = 502
            body = ('{"message": "Backend not reachable: %s. Is it running?"}' % upstream).encode()
            sys.stderr.write("proxy error for %s: %s\n" % (url, e))
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        # Make the browser re-check the page files every time, so edits to
        # index.html / app.js show up on a normal reload.
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("[ui] " + (fmt % args) + "\n")


if __name__ == "__main__":
    server = http.server.ThreadingHTTPServer((HOST, PORT), Handler)
    print("Route finder UI on http://%s:%d/" % (HOST, PORT), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
