# Local UK route finder

Place search and car routing that run entirely on your own machine:

- **[Photon](https://github.com/komoot/photon)** finds places (autocomplete, typo-tolerant, reverse lookup).
- **[GraphHopper](https://github.com/graphhopper/graphhopper)** works out the route and returns it as an encoded polyline in Google's format.
- **A small web UI** shows it on an OpenStreetMap map.

Search and routing never leave the machine. The only outside traffic is the OpenStreetMap map images the UI displays.

## Setup (one time, needs internet)

Needs Java 17+, `curl`, `zstd`, `osmium` (`brew install zstd osmium-tool`) and `python3`.

```bash
./setup.sh            # UK: about 3.3 GB download, then builds the Photon database
./setup.sh andorra    # or just the small Andorra test data
```

## Run

```bash
./start-all.sh            # UK
./start-all.sh andorra    # small test map
```

Then open http://127.0.0.1:8080/. The first UK start imports the road network, which takes a few minutes and is cached in `graphhopper/graph-cache-uk/` after that. Ctrl-C stops everything the script started.

## Fast and fun routes

Every route is worked out twice:

- **Fast** (`profile=car`): the quickest way there.
- **Fun** (`profile=fun&ch.disable=true`): a blend of twisty roads, quiet rural B roads and minor roads, and scenery. It avoids motorways, towns, straight roads and unpaved tracks, and prefers national parks, National Landscapes (AONBs) and National Scenic Areas.

The UI shows both with their times. Click a card or a line on the map to pick one.

The rules for "fun" are in `graphhopper/custom_models/fun.json`. Every factor is a penalty between 0 and 1, so a road that ticks every box keeps its full value. Fun uses GraphHopper's hybrid mode, so you can try changes per request without a re-import, as long as every value stays between 0 and 1:

```bash
curl -s 127.0.0.1:8989/route -H 'Content-Type: application/json' -d '{
  "points": [[-3.43, 54.43], [-2.94, 54.60]], "profile": "fun", "ch.disable": true,
  "custom_model": { "priority": [ { "if": "road_class == PRIMARY", "multiply_by": "0.3" } ] } }'
```

Changing `fun.json` itself, `config.yml` or the scenic areas needs a re-import. `graphhopper/run.sh` notices this (it keeps a fingerprint of the setup in the graph cache) and rebuilds the graph on the next start. The scenic areas come from OpenStreetMap boundaries (`graphhopper/make_scenic_area.py`, run by `setup.sh`). Scotland's National Scenic Areas are barely mapped in OSM yet, so only its two national parks and a couple of NSAs count as scenic there.

## Services (all listen on 127.0.0.1 only)

| Service | Port | Example |
|---|---|---|
| UI and API proxy | 8080 | http://127.0.0.1:8080/ |
| Photon | 2322 | `curl "127.0.0.1:2322/api?q=kings%20cross&limit=5"` |
| GraphHopper | 8989 | `curl "127.0.0.1:8989/route?point=51.5308,-0.1238&point=53.4776,-2.2309&profile=car"` (use `profile=fun&ch.disable=true` for fun) |

GraphHopper takes points as `lat,lon`. Photon returns GeoJSON with coordinates as `[lon, lat]`.

## Using the polyline with Google Maps

`paths[0].points` in a GraphHopper response is a standard encoded polyline:

```js
const path = google.maps.geometry.encoding.decodePath(data.paths[0].points);
new google.maps.Polyline({ path, map });
```

Keep elevation off (the default). With elevation on, the string carries a third value per point, which Google's decoder misreads.

## Layout

```
setup.sh, start-all.sh      download data; start everything
graphhopper/                config.yml (UK), config-andorra.yml, run.sh,
                            custom_models/fun.json, make_scenic_area.py
photon/                     run.sh (data in photon/uk after setup)
ui/                         index.html, app.js, server.py, vendor/leaflet
```
