# Local UK route finder

Place search and car routing that run entirely on your own machine:

- **[Photon](https://github.com/komoot/photon)** finds places (autocomplete, typo-tolerant, reverse lookup).
- **[GraphHopper](https://github.com/graphhopper/graphhopper)** works out the route and returns it as an encoded polyline in Google's format.
- **A small web UI** shows it on an OpenStreetMap map.

Search and routing never leave the machine. The only outside traffic is the OpenStreetMap map images the UI displays.

## Setup (one time, needs internet)

Needs Java 17+, `curl`, `zstd` (`brew install zstd`) and `python3`.

```bash
./setup.sh            # UK: about 3.3 GB download, then builds the Photon database
./setup.sh andorra    # or just the small Andorra test data
```

## Run

```bash
./start-all.sh            # UK
./start-all.sh andorra    # small test map
```

Then open http://127.0.0.1:8080/. The first UK start imports the road network, which takes about 10 to 20 minutes and is cached in `graphhopper/graph-cache-uk/` after that. Ctrl-C stops everything the script started.

## Services (all listen on 127.0.0.1 only)

| Service | Port | Example |
|---|---|---|
| UI and API proxy | 8080 | http://127.0.0.1:8080/ |
| Photon | 2322 | `curl "127.0.0.1:2322/api?q=kings%20cross&limit=5"` |
| GraphHopper | 8989 | `curl "127.0.0.1:8989/route?point=51.5308,-0.1238&point=53.4776,-2.2309&profile=car"` |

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
graphhopper/                config.yml (UK), config-andorra.yml, run.sh
photon/                     run.sh (data in photon/uk after setup)
ui/                         index.html, app.js, server.py, vendor/leaflet
```
