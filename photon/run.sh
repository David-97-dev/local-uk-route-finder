#!/bin/sh
# Usage: ./run.sh            -> UK (data in uk/)
#        ./run.sh andorra    -> Andorra test data (data in this folder)
cd "$(dirname "$0")"
DATA=uk
[ "$1" = "andorra" ] && DATA=.
exec java -Xmx4g -jar photon-1.3.0.jar serve -data-dir "$DATA" -listen-ip 127.0.0.1 -listen-port 2322
