#!/bin/sh
# One-time setup: downloads the programs and UK map data, then builds the Photon
# search database. This is the only step that needs the internet.
#
#   ./setup.sh           UK data (about 3.3 GB download)
#   ./setup.sh andorra   small Andorra test data only (a few MB)
#
# Needs: Java 17+, curl, zstd and osmium (brew install zstd osmium-tool), python3.
set -e
cd "$(dirname "$0")"

GH_VERSION=11.1
PHOTON_VERSION=1.3.0

fetch() { # url -> current dir, skipped if already present
  f=$(basename "$1")
  if [ -s "$f" ]; then echo "  have $f"; else echo "  downloading $f"; curl -fL --progress-bar -O "$1"; fi
}

check_md5() { # file  (compares against file.md5)
  want=$(cut -d' ' -f1 "$1.md5"); got=$(md5 -q "$1" 2>/dev/null || md5sum "$1" | cut -d' ' -f1)
  [ "$want" = "$got" ] || { echo "Checksum mismatch for $1"; exit 1; }
  echo "  checksum ok: $1"
}

echo "GraphHopper:"
(cd graphhopper
 fetch https://github.com/graphhopper/graphhopper/releases/download/$GH_VERSION/graphhopper-web-$GH_VERSION.jar
 fetch https://raw.githubusercontent.com/graphhopper/graphhopper/$GH_VERSION/core/files/andorra.osm.pbf)

echo "Photon:"
(cd photon
 fetch https://github.com/komoot/photon/releases/download/$PHOTON_VERSION/photon-$PHOTON_VERSION.jar
 B=https://download1.graphhopper.com/public/europe/andorra
 fetch $B/photon-db-andorra-1.0-latest.tar.bz2; fetch $B/photon-db-andorra-1.0-latest.tar.bz2.md5
 check_md5 photon-db-andorra-1.0-latest.tar.bz2
 [ -d photon_data ] || tar xjf photon-db-andorra-1.0-latest.tar.bz2)

# The fun profile needs custom_areas/scenic.geojson. Andorra has no UK scenery,
# so it gets a tiny placeholder until the UK step builds the real one.
SCENIC=graphhopper/custom_areas/scenic.geojson
if [ ! -s "$SCENIC" ]; then
  mkdir -p graphhopper/custom_areas
  echo '{"type":"FeatureCollection","features":[{"type":"Feature","id":"scenic","properties":{"id":"scenic"},"geometry":{"type":"Polygon","coordinates":[[[0,0],[0.001,0],[0.001,0.001],[0,0]]]}}]}' > "$SCENIC"
fi

[ "$1" = "andorra" ] && { echo "Andorra data ready. Run: ./start-all.sh andorra"; exit 0; }

echo "UK road map for GraphHopper:"
(cd graphhopper
 fetch https://download.geofabrik.de/europe/united-kingdom-latest.osm.pbf
 fetch https://download.geofabrik.de/europe/united-kingdom-latest.osm.pbf.md5
 check_md5 united-kingdom-latest.osm.pbf)

echo "UK scenic areas for the fun profile (national parks, National Landscapes):"
(cd graphhopper
 if [ -s custom_areas/scenic.geojson ] && [ custom_areas/scenic.geojson -nt united-kingdom-latest.osm.pbf ] \
    && [ "$(wc -c < custom_areas/scenic.geojson)" -gt 1000 ]; then
   echo "  have custom_areas/scenic.geojson"
 else
   T=$(mktemp -d)
   osmium tags-filter united-kingdom-latest.osm.pbf r/boundary=national_park,protected_area -o "$T/p.pbf"
   osmium export "$T/p.pbf" -f geojsonseq --geometry-types=polygon -o "$T/p.geojsonseq"
   python3 make_scenic_area.py "$T/p.geojsonseq" custom_areas/scenic.geojson
   rm -rf "$T"
   echo "  (delete graphhopper/graph-cache-uk so the next start re-imports with the new areas)"
 fi)

echo "UK places for Photon:"
(cd photon
 mkdir -p dl
 cd dl
 B=https://download1.graphhopper.com/public/europe/british-islands
 fetch $B/photon-dump-british-islands-1.0-latest.jsonl.zst
 fetch $B/photon-dump-british-islands-1.0-latest.jsonl.zst.md5
 check_md5 photon-dump-british-islands-1.0-latest.jsonl.zst
 cd ..
 if [ -d uk/photon_data ]; then
   echo "  Photon UK database already built (delete photon/uk to rebuild)"
 else
   echo "  building Photon UK database (UK only, takes a while)..."
   zstd --stdout -d dl/photon-dump-british-islands-1.0-latest.jsonl.zst \
     | java -Xmx4g -jar photon-$PHOTON_VERSION.jar import -import-file - -data-dir uk -country-codes gb -j 4
 fi)

echo
echo "Done. Run ./start-all.sh (the first start imports the UK road network: a few minutes)."
