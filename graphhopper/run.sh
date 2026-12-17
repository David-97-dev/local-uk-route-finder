#!/bin/sh
# Usage: ./run.sh            -> UK (config.yml)
#        ./run.sh andorra    -> Andorra test map (config-andorra.yml)
#
# GraphHopper reuses the graph it saved last time, which starts in seconds.
# If the routing setup (config, custom models, scenic areas) or the map file
# has changed since that graph was built, the saved graph no longer fits, so
# it is deleted and rebuilt (a few minutes for the UK).
cd "$(dirname "$0")"
CONFIG=config.yml
[ "$1" = "andorra" ] && CONFIG=config-andorra.yml

CACHE=$(sed -n 's/^ *graph.location: *//p' "$CONFIG")
PBF=$(sed -n 's/^ *datareader.file: *//p' "$CONFIG")
STAMP=$( { cat "$CONFIG" custom_models/*.json custom_areas/*.geojson 2>/dev/null; ls -l "$PBF"; } | shasum | cut -d' ' -f1)

if [ -d "$CACHE" ] && [ "$(cat "$CACHE/setup.stamp" 2>/dev/null)" != "$STAMP" ]; then
  if [ -f "$CACHE/setup.stamp" ]; then
    echo "Routing setup changed since $CACHE was built: rebuilding it"
  else
    echo "$CACHE has no record of the setup it was built with: rebuilding it"
  fi
  rm -rf "$CACHE"
fi

# Record the setup once GraphHopper is up (so the graph is complete). $$ is
# GraphHopper itself after the exec below, so this stops if it dies.
( while kill -0 $$ 2>/dev/null; do
    if curl -s -o /dev/null --max-time 1 http://127.0.0.1:8989/health; then
      echo "$STAMP" > "$CACHE/setup.stamp"; exit 0
    fi
    sleep 5
  done ) &

exec java -Xmx8g -jar graphhopper-web-11.1.jar server "$CONFIG"
