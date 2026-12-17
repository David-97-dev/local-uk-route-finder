#!/usr/bin/env python3
"""Builds custom_areas/scenic.geojson: one MultiPolygon (id "scenic") covering
national parks, National Landscapes (AONBs) and National Scenic Areas.

Input is GeoJSON lines from `osmium export` of the protected-area relations
(see setup.sh). Coordinates are rounded to about 100 m: plenty for "is this
road in a scenic area" and it keeps the file and the import fast.

Usage: python3 make_scenic_area.py in.geojsonseq out.geojson
"""
import json
import sys

SCENIC = {"national_park", "area_of_outstanding_natural_beauty", "national_scenic_area"}


def is_scenic(p):
    return p.get("boundary") == "national_park" or p.get("designation") in SCENIC


def simplify_ring(ring):
    out = []
    for lon, lat in ring:
        pt = [round(lon, 3), round(lat, 3)]
        if not out or out[-1] != pt:
            out.append(pt)
    if out[0] != out[-1]:
        out.append(out[0])
    return out if len(out) >= 4 else None


def main(src, dst):
    polys, names = [], []
    with open(src) as fh:
        for line in fh:
            f = json.loads(line.lstrip("\x1e"))
            if not is_scenic(f["properties"]):
                continue
            names.append(f["properties"].get("name", "?"))
            g = f["geometry"]
            for poly in g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]:
                outer = simplify_ring(poly[0])
                if outer:  # drop slivers that vanish at this resolution
                    polys.append([outer] + [h for h in (simplify_ring(r) for r in poly[1:]) if h])
    feature = {"type": "Feature", "id": "scenic", "properties": {"id": "scenic"},
               "geometry": {"type": "MultiPolygon", "coordinates": polys}}
    with open(dst, "w") as fh:
        json.dump({"type": "FeatureCollection", "features": [feature]}, fh, separators=(",", ":"))
    print("scenic areas: %d (%d polygons) -> %s" % (len(names), len(polys), dst))


if __name__ == "__main__":
    main(*sys.argv[1:3])
