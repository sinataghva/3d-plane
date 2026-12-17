"""Rebuild Paris tree cells and passenger routes from the local Geofabrik extract.

Run from the repository root with osmium and shapely after import-paris.py.
All coordinates are metres east and south of the flight origin. OSM contributors, ODbL.
"""
from collections import defaultdict
import heapq
import json
import math
from pathlib import Path
import random

import osmium as osm
from shapely import contains_xy, Polygon, prepare

folder = Path("data/paris")
data = json.loads((folder / "map.json").read_text())
source = folder / "cache/ile-de-france.osm.pbf"
south, west, north, east = data["bounds"]
lat, lon = data["origin"]
mx = 111320 * math.cos(math.radians(lat))


def xy(node):
    return round((node.lon-lon)*mx, 2), round((lat-node.lat)*111320, 2)


def inside(x, z):
    return (west-lon)*mx < x < (east-lon)*mx and (lat-north)*111320 < z < (lat-south)*111320


# Keep mapped street rows ahead of supplemental woodland. A minimum spacing
# prevents dense surveys from consuming an entire neighbourhood's draw budget.
cells = defaultdict(list)
occupied = set()
esplanade = {tuple(map(round, point)) for point in data["esplanadeTrees"]}


def plant(x, z, spacing):
    x, z = round(x), round(z)
    if not inside(x, z) or (x, z) in esplanade:
        return
    key = x//spacing, z//spacing, spacing
    if key in occupied or (spacing > 6 and (x//6, z//6, 6) in occupied):
        return
    occupied.add(key)
    occupied.add((x//6, z//6, 6))
    # Local metre offsets packed into one integer, grouped by 400 m cell.
    cells[f"{x//400},{z//400}"].append(x % 400 + 400 * (z % 400))


for node in osm.FileProcessor(source).with_filter(osm.filter.EntityFilter(osm.osm.NODE)).with_filter(osm.filter.KeyFilter("natural")):
    if node.tags.get("natural") == "tree":
        plant(*xy(node.location), 6)

rng = random.Random(116)
for f in data["features"]:
    if f["kind"] != "forest":
        continue
    poly = Polygon(f["points"], f["holes"])
    prepare(poly)
    a, b, c, d = poly.bounds
    # Uniform spacing across the region, irrespective of feature order.
    spacing = 26 if abs(a) < 8000 and abs(b) < 7000 else 45
    for i in range(math.floor(a/spacing), math.ceil(c/spacing)):
        for j in range(math.floor(b/spacing), math.ceil(d/spacing)):
            x, z = (i+rng.random())*spacing, (j+rng.random())*spacing
            if contains_xy(poly, x, z):
                plant(x, z, spacing)

# Route on shared node IDs, not proximity. Keep tunnel links in the graph
# for continuity but mark them so a train never travels through a street.
pos = {}
adj = defaultdict(list)
ways = osm.FileProcessor(source).with_locations().with_filter(osm.filter.EntityFilter(osm.osm.WAY)).with_filter(osm.filter.KeyFilter("railway"))
for way in ways:
    if way.tags["railway"] != "rail" or len(way.nodes) < 2:
        continue
    first = way.nodes[0]
    if not (west-.04 < first.lon < east+.04 and south-.03 < first.lat < north+.03):
        continue
    hidden = way.tags.get("location") == "underground" or any(
        way.tags.get(t, "no") != "no" for t in ("tunnel", "covered"))
    penalty = 1 + .7*bool(way.tags.get("service")) + 2*hidden
    prev = None
    for node in way.nodes:
        i = node.ref
        pos[i] = xy(node)
        if prev is not None:
            cost = math.dist(pos[prev], pos[i])*penalty
            if cost > .01:
                adj[i].append((prev, cost, hidden))
                adj[prev].append((i, cost, hidden))
        prev = i

# Station origin, platform axis, stopping position along the platform.
stations = {
    "gare-nord": (2224, -1223, -.30, 20),
    "gare-est": (2518, -776, -.375, -50),
    "saint-lazare": (8, -779, .24, 15),
    "gare-montparnasse": (-449, 3361, 2.483, -110),
    "gare-lyon": (3645, 2819, -2.246, 25),
    "austerlitz": (3014, 3144, -2.684, -65),
    "gare-bercy": (4361, 3517, -2.128, 116)
}
used = set()


def route(name, x, z, yaw, stop):
    queue, best, parent = [], {}, {}
    for i, (a, b) in pos.items():
        u = (a-x)*math.cos(yaw)-(b-z)*math.sin(yaw)
        v = (a-x)*math.sin(yaw)+(b-z)*math.cos(yaw)
        if abs(u) > (29 if name in ("austerlitz", "gare-bercy") else 75) or abs(v-stop) > 55:
            continue
        if name == "gare-lyon" and u < 6 or name == "gare-bercy" and u > 9:
            continue
        best[i] = abs(v-stop)*16+abs(u+7)*4
        heapq.heappush(queue, (best[i], i))
    while queue:
        cost, i = heapq.heappop(queue)
        if cost != best[i]:
            continue
        if not inside(*pos[i]):
            points = []
            while i in parent:
                j, hidden = parent[i]
                used.add(i)
                points.append([*pos[i], 1] if hidden else list(pos[i]))
                i = j
            points.append(list(pos[i]))
            return points[::-1]
        for j, distance, hidden in adj[i]:
            if i in parent:
                a, b = pos[parent[i][0]]
                u, v = pos[i]
                c, d = pos[j]
                if (u-a)*(c-u)+(v-b)*(d-v) < 0:
                    continue
            score = cost + distance*(4 if j in used else 1)
            if score < best.get(j, math.inf):
                best[j] = score
                parent[j] = (i, hidden)
                heapq.heappush(queue, (score, j))
    raise RuntimeError(f"No route to map edge from {name}")


routes = {name: route(name, *station) for name, station in stations.items()}
print(len(cells), sum(map(len, cells.values())), {k: len(v) for k, v in routes.items()})
(folder / "life.json").write_text(json.dumps(dict(trees=cells, routes=routes), separators=(",", ":"))+"\n")
