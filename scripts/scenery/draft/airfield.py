"""Resolve a draft airport in projected metres, before building region.json."""

import math
import re
from collections import defaultdict


def _reference(value):
    """Match a physical strip independently of OSM way and reference direction."""
    if not isinstance(value, str):
        return None
    pair = re.fullmatch(r"(\d{1,2})([LRC]?)\s*/\s*(\d{1,2})([LRC]?)", value.strip().upper())
    if not pair:
        return None
    a, left, b, right = pair.groups()
    a, b = int(a), int(b)
    if not (1 <= a <= 36 and 1 <= b <= 36 and abs(a - b) == 18):
        return None
    if right != {"L": "R", "R": "L", "C": "C", "": ""}[left]:
        return None
    return "/".join(sorted([f"{a:02d}{left}", f"{b:02d}{right}"]))


def _inside(point, ring):
    # Same even-odd rule as geography.js.
    x, z = point
    inside = False
    for i, (ax, az) in enumerate(ring):
        bx, bz = ring[i - 1]
        if (az > z) != (bz > z) and x < ax + (bx - ax) * (z - az) / (bz - az):
            inside = not inside
    return inside


def _contains(airport, point):
    return _inside(point, airport["points"]) and not any(
        _inside(point, hole) for hole in airport.get("holes", [])
    )


def _crosses(airport, points):
    # A two-point source way can cross a hole or a second airport between vertices.
    def side(p, a, b):
        return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])

    for ring in [airport["points"], *airport.get("holes", [])]:
        for i, a in enumerate(ring):
            b = ring[i - 1]
            for c, d in zip(points, points[1:]):
                if side(c, a, b) * side(d, a, b) < 0 and side(a, c, d) * side(b, c, d) < 0:
                    return True
    return False


def _chain(parts):
    """Require one open, unbranched path. Match runwayLayout.js's 2 m tolerance."""
    tips = {(i, j): f["points"][j] for i, f in enumerate(parts) for j in (0, -1)}
    links = {}
    for tip, point in tips.items():
        matches = [t for t, p in tips.items() if t[0] != tip[0] and math.dist(point, p) < 2]
        if len(matches) > 1:
            raise ValueError("ambiguous junction")
        if matches:
            links[tip] = matches[0]
    ends = [t for t in tips if t not in links]
    if len(ends) != 2:
        raise ValueError("disconnected or closed centerline")
    # JS sorts by x, stably. Tie-break exact north/south from south to north.
    tip = min(ends, key=lambda t: (tips[t][0], -tips[t][1]))
    points = []
    visited = set()
    while tip is not None:
        i, end = tip
        visited.add(i)
        path = parts[i]["points"]
        if end == -1:
            path = path[::-1]
        points.extend(path[1:] if points else path)
        tip = links.get((i, -1 - end))
    if len(visited) != len(parts):
        raise ValueError("detached centerline loop")
    return points


def _strip(ref, parts, warnings):
    parts = sorted(parts, key=lambda f: f["id"])
    path = _chain(parts)
    a, b = path[0], path[-1]
    length = math.dist(a, b)
    if length <= 60:  # geography.js places the aircraft 60 m past the threshold.
        raise ValueError("strip too short for spawn")
    dx, dz = b[0] - a[0], b[1] - a[1]
    widths = {f["width"] for f in parts if f.get("width") and not f.get("widthEstimated")}
    surfaces = {f["surface"] for f in parts if f.get("surface")}
    if len(widths) > 1 or len(surfaces) > 1:
        raise ValueError("review conflicting widths or surfaces")
    strip = dict(parts[0], points=path, ref=ref)
    if widths:
        strip["width"] = widths.pop()
        strip.pop("widthEstimated", None)
    else:
        warnings.append(f"{ref}: no measured width")
    if surfaces:
        strip["surface"] = surfaces.pop()
    else:
        warnings.append(f"{ref}: surface unknown")
    width = strip.get("width") or 45
    prior = -1
    for x, z in path:
        along = (x - a[0]) * dx + (z - a[1]) * dz
        offset = abs((x - a[0]) * dz - (z - a[1]) * dx) / length
        if along <= prior or offset >= width / 2:
            raise ValueError("centerline doubles back or deviates outside strip")
        prior = along

    # Compare true bearing only to orient the two supplied labels, never to invent one.
    bearing = math.degrees(math.atan2(dx, -dz)) % 360
    def error(label):
        return abs((bearing - 10 * int(label[:2]) + 180) % 360 - 180)
    start, end = sorted(ref.split("/"), key=error)
    if error(start) >= 45:
        raise ValueError("runway labels disagree with centerline bearing")
    return strip, {
        "id": strip["id"], "ref": ref, "sourceIds": [f["id"] for f in parts],
        "lengthM": round(length, 2), "widthM": strip.get("width"),
        "surface": strip.get("surface"), "bearing": round(bearing, 2),
        "start": a, "end": b, "startRef": start, "endRef": end,
    }


def _validate_strips(recipe, runways, errors):
    """Source clipping includes a margin beyond the playable terrain."""
    for i, strip in enumerate(runways):
        a, b = strip["start"], strip["end"]
        if "bounds" in recipe and "origin" in recipe:
            south, west, north, east = recipe["bounds"]
            lat, lon = recipe["origin"]
            scale = 111320 * math.cos(math.radians(lat))
            if not all(west <= lon + x / scale <= east and south <= lat - z / 111320 <= north
                       for x, z in (a, b)):
                errors.append(f"{strip['ref']}: threshold outside chart bounds")
        for other in runways[:i]:
            c, d = other["start"], other["end"]
            if ((math.dist(a, c) < 2 and math.dist(b, d) < 2) or
                    (math.dist(a, d) < 2 and math.dist(b, c) < 2)):
                errors.append(f"{strip['ref']} and {other['ref']} share the same centerline")


def _choose(request, runways):
    if not runways:
        raise ValueError("No verified numbered strip at selected airport")
    if request == "longest":
        ranked = sorted(runways, key=lambda r: -r["lengthM"])
        if len(ranked) > 1 and ranked[0]["lengthM"] == ranked[1]["lengthM"]:
            raise ValueError("Equal longest runways, specify runwayRef")
        return {"runwayRef": ranked[0]["ref"], "reverse": False}
    if request is None and len(runways) == 1:
        return {"runwayRef": runways[0]["ref"], "reverse": False}
    if not isinstance(request, dict) or set(request) - {"runwayRef", "reverse"}:
        raise ValueError("Specify departure as longest or {runwayRef, reverse}")
    ref = _reference(request.get("runwayRef"))
    if not any(r["ref"] == ref for r in runways):
        raise ValueError("Unknown departure runwayRef at selected airport")
    reverse = request.get("reverse", False)
    if not isinstance(reverse, bool):
        raise ValueError("departure.reverse must be boolean")
    return {"runwayRef": ref, "reverse": reverse}


def _infer_taxiways(features, airport, runways):
    """Propagate a unanimous paved surface only along connected airport ways."""
    surfaces = {r["surface"] for r in runways}
    if not runways or not surfaces <= {"asphalt", "concrete", "paved"}:
        return [], features
    # Use the measured pavement width at intersections. Taxiways often end
    # short of a centerline. Never cross an explicit surface or boundary.
    strips = {r["id"] for r in runways}
    strips = [f for f in features if f["id"] in strips]
    candidates, nodes = {}, defaultdict(set)
    connected = set()
    for f in features:
        if (f.get("aeroway") != "taxiway" or not f["line"] or f.get("surface") or
                f.get("landUse") or not all(_contains(airport, p) for p in f["points"])):
            continue
        key = f["id"]
        candidates[key] = f
        for p in f["points"]:
            nodes[tuple(p)].add(key)
    if not candidates:
        return [], features
    from shapely import LineString, union_all
    surface = union_all([LineString(f["points"]).buffer((f.get("width") or 45)/2, cap_style="flat")
                         for f in strips])
    pending = [key for key, f in candidates.items() if surface.intersects(LineString(f["points"]))]
    while pending:
        key = pending.pop()
        if key in connected:
            continue
        connected.add(key)
        for p in candidates[key]["points"]:
            pending.extend(nodes.pop(tuple(p), ()))
    return sorted(connected), [dict(f, surface="paved", surfaceEstimated=True)
                               if f["id"] in connected else f for f in features]


def resolve_airfield(recipe, data):
    """Return a transformed draft map, verified departure or None, and review data."""
    errors, warnings, runways, pavement, ignored = [], [], [], [], []
    report = {"airportId": None, "runways": runways, "unnumberedPavement": pavement,
              "ignoredRunways": ignored, "errors": errors, "warnings": warnings, "departure": None}
    icao = recipe["icao"]
    airfields = [f for f in data["features"] if f["kind"] == "airfield" and not f["line"]]
    matches = [f for f in airfields if f.get("icao") == icao]
    override = recipe.get("airfieldId")
    if override is not None and not matches:
        matches = [f for f in airfields if f["id"] == override and not f.get("icao")]
    if len(matches) != 1 or (override is not None and matches[0]["id"] != override):
        errors.append(f"{icao}: expected one matching airport boundary, found {len(matches)}. Check airfieldId.")
        return data, None, report
    airport = matches[0]
    report["airportId"] = airport["id"]
    if not airport.get("icao"):
        warnings.append(f"{icao}: using explicit boundary {airport['id']} without source ICAO")

    groups = defaultdict(list)
    features = []
    for f in data["features"]:
        if f is airport:
            features.append(dict(f, icao=icao))
            continue
        if f["kind"] not in ("runway", "taxiway"):
            features.append(f)
            continue
        displaced = f.get("runway") in ("displaced_threshold", "stopway", "blast_pad")
        if not displaced and (f["kind"] != "runway" or not f["line"]):
            features.append(f)
            continue
        points = f["points"]
        inside = [_contains(airport, p) for p in points]
        if not any(inside) and f.get("ref") and not displaced:
            ignored.append(f["id"])
            if _crosses(airport, points):
                errors.append(f"{f['id']}: strip crosses airport boundary")
            features.append(f)
            continue
        if displaced or not f.get("ref"):
            (pavement if any(inside) else ignored).append(f["id"])
            plain = dict(f, kind="taxiway")
            plain.pop("ref", None)
            features.append(plain)
            if not displaced:
                warnings.append(f"{f['id']}: missing runway reference, kept as plain pavement")
            continue
        ref = _reference(f.get("ref"))
        if not ref:
            errors.append(f"{f['id']}: invalid reciprocal runway reference {f['ref']}")
        elif f.get("clipped") or len(points) < 2 or not all(inside) or _crosses(airport, points):
            errors.append(f"{f['id']}: incomplete or clipped centerline")
        elif any(other is not airport and (any(_contains(other, p) for p in points)
                                          or _crosses(other, points)) for other in airfields):
            errors.append(f"{f['id']}: ambiguous airport ownership")
        else:
            groups[ref].append(f)
            continue
        features.append(f)
    for ref, parts in sorted(groups.items()):
        try:
            strip, details = _strip(ref, parts, warnings)
            runways.append(details)
            features.append(strip)
        except ValueError as exc:
            errors.append(f"{ref}: {exc}")
            features.extend(parts)
    _validate_strips(recipe, runways, errors)
    if not errors:
        try:
            report["departure"] = _choose(recipe.get("departure"), runways)
        except ValueError as exc:
            errors.append(str(exc))
    report["inferredPavement"], features = _infer_taxiways(features, airport, runways)
    return dict(data, features=features), report["departure"], report
