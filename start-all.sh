#!/bin/sh
# Starts GraphHopper and Photon (if they aren't already running), then the UI.
# Usage: ./start-all.sh  (UK)   or   ./start-all.sh andorra  (small test map)
# Press Ctrl-C to stop everything this script started.
cd "$(dirname "$0")"

up() { curl -s -o /dev/null --max-time 1 "$1"; }
PIDS=""

if up http://127.0.0.1:8989/health; then
  echo "GraphHopper already running on 8989"
else
  echo "Starting GraphHopper (log: graphhopper/server.log)"
  ./graphhopper/run.sh "$1" > graphhopper/server.log 2>&1 &
  PIDS="$PIDS $!"
fi

if up "http://127.0.0.1:2322/api?q=a&limit=1"; then
  echo "Photon already running on 2322"
else
  echo "Starting Photon (log: photon/server.log)"
  ./photon/run.sh "$1" > photon/server.log 2>&1 &
  PIDS="$PIDS $!"
fi

trap '[ -n "$PIDS" ] && kill $PIDS 2>/dev/null; exit 0' INT TERM

echo "Waiting for backends (a first UK start, or one after a routing change, rebuilds the map: a few minutes)"
for i in $(seq 1 2400); do
  if up http://127.0.0.1:8989/health && up "http://127.0.0.1:2322/api?q=a&limit=1"; then break; fi
  sleep 1
done

echo "Open http://127.0.0.1:8080/"
python3 ui/server.py
[ -n "$PIDS" ] && kill $PIDS 2>/dev/null
