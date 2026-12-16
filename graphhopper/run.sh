#!/bin/sh
# Usage: ./run.sh            -> UK (config.yml)
#        ./run.sh andorra    -> Andorra test map (config-andorra.yml)
cd "$(dirname "$0")"
CONFIG=config.yml
[ "$1" = "andorra" ] && CONFIG=config-andorra.yml
exec java -Xmx8g -jar graphhopper-web-11.1.jar server "$CONFIG"
