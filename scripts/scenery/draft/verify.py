"""Audit a prepare-cities pack offline, following the runtime's references.

The inventory lives outside the pack. File sizes describe transport and gzip
expansion (WebP dimensions are separate), not browser or GPU memory.
"""

import gzip
import hashlib
import json
import math
from pathlib import Path
import re
import struct
import zlib


MAX_CONTACT = 32 * 1024**2


def _check(condition, reason):
    if not condition:
        raise ValueError(reason)


def _number(value):
    return type(value) in (float, int) and math.isfinite(value)


def _json(raw):
    def finite(token):
        value = float(token)
        _check(math.isfinite(value), "Nonfinite JSON number")
        return value

    return json.loads(raw, parse_constant=finite, parse_float=finite)


def _geometry(features):
    for f in features:
        for i, ring in enumerate([f["points"], *f.get("holes", [])]):
            minimum = 2 if not i and f.get("line") else 3
            _check(len(ring) >= minimum and all(
                len(p) == 2 and _number(p[0]) and _number(p[1]) for p in ring
            ) and len(set(map(tuple, ring))) >= minimum, f"Invalid geometry {f.get('id', f.get('kind'))}")


def _box(x, z, step):
    return [x * step, z * step, (x + 1) * step, (z + 1) * step]


def _webp(raw):
    _check(raw[:4] == b"RIFF" and raw[8:12] == b"WEBP"
           and int.from_bytes(raw[4:8], "little") + 8 == len(raw), "Malformed WebP")
    # @napi-rs/canvas can emit a VP8X envelope ahead of the lossy VP8 image.
    offset = 12
    while offset < len(raw):
        kind, size = struct.unpack_from("<4sI", raw, offset)
        start = offset + 8
        _check(start + size <= len(raw), "Truncated WebP")
        if kind == b"VP8 " and raw[start + 3:start + 6] == b"\x9d\x01\x2a":
            return [n & 0x3fff for n in struct.unpack_from("<HH", raw, start + 6)]
        if kind == b"VP8L" and raw[start] == 47:
            bits = struct.unpack_from("<I", raw, start + 1)[0]
            return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]
        offset = start + size + size % 2
    raise ValueError("Missing WebP image")


class _Pack:
    def __init__(self, path):
        self.root = Path(path)
        self.files = {}
        self.current = "region.gz"

    def read(self, name, size=None, bounds=None):
        self.current = name
        _check(name not in self.files, f"Duplicate page {name}")
        path = self.root / name
        safe = path.name == name or re.fullmatch(r"elevation/[18]-[0-9]+-[0-9]+\.bin", name)
        _check(safe and not path.is_symlink() and path.is_file(), f"Missing or unsafe page {name}")
        data = path.read_bytes()
        raw = gzip.decompress(data) if name.endswith(".gz") else data
        _check(size is None or size == len(raw), f"Decoded size mismatch for {name}")
        item = self.files[name] = dict(sha256=hashlib.sha256(data).hexdigest(),
                                      storedBytes=len(data), decodedBytes=len(raw))
        if bounds is not None:
            item["bounds"] = bounds
        if name.endswith(".webp"):
            item["pixels"] = _webp(raw)
        return raw


def _ground(pack, region):
    # Mirror groundGrid.js. Check both the complete grid and the startup subset.
    raw = pack.read("ground-meta.gz")
    header, images = raw.split(b"\n", 1)
    meta = _json(header)
    b = meta["bounds"]
    south, west, north, east = region["bounds"]
    lat, lon = region["origin"]
    _check(-90 < south < north < 90 and -180 <= west < east <= 180, "Invalid geographic extent")
    scale = 111320 * math.cos(math.radians(lat))
    expected = [(west - lon) * scale, (lat - north) * 111320, (east - west) * scale,
                (north - south) * 111320]
    _check(meta["version"] in (1, 2) and all(math.isclose(actual, b[k], abs_tol=0.001)
           for actual, k in zip(expected, ("minX", "minZ", "width", "depth"))), "Ground bounds mismatch")
    _check(b["minX"] <= b["spawn"]["x"] <= b["minX"] + b["width"]
           and b["minZ"] <= b["spawn"]["z"] <= b["minZ"] + b["depth"], "Spawn outside ground bounds")
    startup = {}
    cursor = 0
    sea = b""
    if meta["version"] == 2:
        cols0, rows0 = (math.ceil(math.floor(n / 32 + .5) / 128) for n in (b["width"], b["depth"]))
        cursor = (cols0 * rows0 + 7) // 8
        _check(0 < cursor <= 8192 and cursor <= len(images) and max(cols0,rows0) > 7, "Sea coverage extent")
        sea = images[:cursor]
        checksum = 2166136261
        for byte in sea:
            checksum = ((checksum ^ byte) * 16777619) & 0xffffffff
        _check(checksum == meta["seaHash"], "Invalid sea coverage checksum")
    for name, size in meta["pages"]:
        _check(name not in startup and size > 0, "Invalid startup ground page")
        startup[name] = images[cursor:cursor + size]
        cursor += size
    _check(cursor == len(images), "Invalid ground header offsets")
    width, height = (max(1, math.floor(n / 32 + .5)) for n in [b["width"], b["depth"]])
    for n in (2048, 3072, 4096):
        pack.read(f"{n}.webp")
    if max(width, height) <= 7 * 128:
        _check(set(startup) == {"whole"} and _webp(startup["whole"]) == [width, height], "Missing ground sheet")
        return b, 1
    count = 0
    for level, scale, slots in ((0, 1, 7), (1, 4, 4)):
        w, h = math.ceil(width / scale), math.ceil(height / scale)
        dx, dz = b["width"] / width * scale, b["depth"] / height * scale
        cols, rows = math.ceil(w / 128), math.ceil(h / 128)

        def origin(coord, limit):
            return max(0, min(limit - slots, math.floor(coord / 128 - slots / 2 + .5)))
        sx = origin((b["spawn"]["x"] - b["minX"]) / dx, cols)
        sz = origin((b["spawn"]["z"] - b["minZ"]) / dz, rows)
        for i in range(cols):
            for j in range(rows):
                key = f"surface-{level}-{i}-{j}"
                if sea:
                    ids = (row * cols0 + col for row in range(j * scale, min(rows0, (j+1) * scale))
                           for col in range(i * scale, min(cols0, (i+1) * scale)))
                    if all(sea[k // 8] & (1 << (k % 8)) for k in ids):
                        continue
                x, z = b["minX"] + i * 128 * dx, b["minZ"] + j * 128 * dz
                u, v = min(128, w - i * 128), min(128, h - j * 128)
                page = pack.read(key + ".webp", bounds=[x, z, x + u * dx, z + v * dz])
                _check(pack.files[key + ".webp"]["pixels"] == [u + 8, v + 8], "Ground gutter size mismatch")
                if sx <= i < sx + slots and sz <= j < sz + slots:
                    _check(startup.pop(key, None) == page, "Spawn ground pages disagree")
                count += 1
    _check(not startup, "Unknown startup pages")
    return b, count


def _landscape(pack):
    land = _json(pack.read("landscape.gz"))
    _check((land["page"], land["texels"], land["gutter"]) == (2400, 256, 2), "Unknown landscape grid")
    if land["wood"]:
        pack.read("canopy.gz", land["width"] * land["height"])
    trees = 0
    sectors = {}
    for x in range(land["startX"], land["startX"] + land["cols"]):
        for z in range(land["startZ"], land["startZ"] + land["rows"]):
            key = f"{x},{z}.gz"
            sector = f"index{x // 16},{z // 16}.gz"
            if sector not in sectors:
                sectors[sector] = struct.unpack("<256I", pack.read(sector, 1024))
            entry = sectors[sector][x % 16 + z % 16 * 16]
            box = _box(x, z, land["page"])
            if entry & 1:
                pack.read("land" + key, 260 * 260 * 4, box)
            if entry > 1:
                page = pack.read("trees" + key, entry & ~1, box)
                count = sum(struct.unpack_from("<36I", page))
                _check((count + 36) * 4 == len(page), "Tree cell count mismatch")
                trees += count
    _check(trees == land["count"], "Tree coverage mismatch")
    return trees


def _contacts(pack, payload, bounds):
    index = payload["collisionIndex"]
    levels = index.get("levels", 0)
    legacy = (index["format"] == 1 and ("pages" in index) != ("sectors" in index)
              and "branches" not in index and "levels" not in index)
    tree = (index["format"] == 2 and "pages" not in index and "sectors" not in index
            and "branches" in index and isinstance(levels, int) and 1 <= levels <= 3
            and len(index["branches"]) <= 256)
    _check((legacy or tree) and index["span"] == 2000 and index["spawn"] == bounds["spawn"],
           "Contact grid mismatch")

    def get(key, descriptor, span, prefix=""):
        size, stored, crc, split = descriptor
        _check(0 <= split <= size <= MAX_CONTACT, "Invalid contact split or size")
        name = f"contact-{prefix}{key}.gz"
        x, z = map(int, key.split(","))
        _check(key == f"{x},{z}", "Noncanonical contact address")
        page = pack.read(name, size, _box(x, z, span))
        _check(pack.files[name]["storedBytes"] == stored and zlib.crc32(page) == crc,
               f"Contact checksum mismatch for {name}")
        return page

    pages = dict(index.get("pages", {}))
    rows = index.get("branches", index.get("sectors", {}))
    for level in range(levels, 0, -1):
        children = {}
        for parent, descriptor in rows.items():
            raw = get(parent, descriptor, 12000 * 16 ** level, f"branch-{level}-")
            for key, ref in _json(raw).items():
                x, z = map(int, key.split(","))
                _check(key not in children and parent == f"{x // 16},{z // 16}",
                       "Wrong contact branch")
                children[key] = ref
        rows = children
    for sector, descriptor in rows.items():
        for key, ref in _json(get(sector, descriptor, 12000, "sector-")).items():
            x, z = map(int, key.split(","))
            _check(key not in pages and sector == f"{x // 6},{z // 6}", "Wrong contact sector")
            pages[key] = ref
    total = largest = 0
    for key, descriptor in pages.items():
        page = get(key, descriptor, 2000)
        split = descriptor[3]
        total += split
        largest = max(len(page), largest)
        for offset, stop in ((0, split), (split, len(page))):
            seen = set()
            while offset < stop:
                x, z, words = struct.unpack_from("<hhi", page, offset)
                _check(key == f"{x // 8},{z // 8}" and (x, z) not in seen, "Wrong or duplicate contact cell")
                seen.add((x, z))
                offset += 8
                end = offset + 2 * words
                _check(words > 0 and end <= stop, "Invalid contact cell length")
                while offset < end:
                    level, rings = struct.unpack_from("<dh", page, offset)
                    _check(math.isfinite(level) and rings > 0, "Invalid contact height or rings")
                    offset += 10
                    for _ in range(rings):
                        points = struct.unpack_from("<h", page, offset)[0]
                        _check(points >= 3, "Invalid contact polygon")
                        offset += 2 + 4 * points
                _check(offset == end, "Invalid contact geometry offsets")
    _check(total == payload["collisionBytes"], "Contact coverage gap")
    if total <= MAX_CONTACT:
        pack.read("collision.gz", total)
    return len(pages), largest


def _manifest(pack, payload, bounds):
    directory = payload["directory"]
    _check(directory["version"] == 1, "Unknown geographic directory")
    entries = {}
    manifest = payload["manifest"]
    sizes = payload["packBytes"]
    _check(len(set(manifest)) == len(manifest) and sizes.keys() <= set(manifest), "Invalid inline manifest")
    entries.update((key, (sizes.get(key, 0), None)) for key in manifest)

    def visit(layer, rows, parent=None):
        for row in rows:
            box = row["box"]
            _check(len(box) == 4 and all(_number(v) for v in box) and box[0] <= box[2] and box[1] <= box[3],
                   "Invalid directory bounds")
            if parent:
                _check(all(parent[i] <= box[i] <= box[i + 2] <= parent[i + 2] for i in (0, 1)),
                       "Directory coverage gap")
            if "entries" in row:
                _check(layer in ("flight", "map"), "Invalid inline directory layer")
                items = row["entries"]
            else:
                key = row["key"]
                leaf = {"land": "land", "labels": "label"}.get(layer, "sector")
                limit = 512 * 1024 if layer == "flight" else 6 * 1024**2
                _check(re.fullmatch(rf"geo-(branch|{leaf})-\d+", key)
                       and 0 < row["bytes"] <= limit, "Unusable directory reference")
                obj = _json(pack.read(key + ".gz", row["bytes"], box))
                _check(obj["version"] == 1 and obj["key"] == key, "Invalid geographic child page")
                items = obj["items"]
                if key.startswith("geo-branch-"):
                    visit(layer, items, box)
                    continue
                if layer == "land":
                    _geometry(item[1] for item in items)
                    continue
                if layer == "labels":
                    for label in items:
                        _check(all(box[i] <= label["point"][i] <= box[i + 2] for i in (0, 1)), "Label out of bounds")
                    continue
            for key, size in items.items():
                _check(key not in entries, "Duplicate geographic key")
                _check((layer == "map") == (key[0] in "mr"), "Wrong geographic layer")
                entries[key] = (size, box)

    for layer in ("flight", "map", "land", "labels"):
        visit(layer, directory.get(layer, []))
    for key, (size, sector) in entries.items():
        grid = re.fullmatch(r"[mr](\d+)-(\d+)", key)
        if grid:
            columns, index = map(int, grid.groups())
            _check(columns > 0, "Invalid map tile grid")
            step = bounds["width"] / columns
            x = bounds["minX"] + index % columns * step
            z = bounds["minZ"] + index // columns * step
            box = [x, z, x + step, z + step]
        else:
            _check(re.fullmatch(r"[abhst]-?\d+,-?\d+", key) and size > 0, f"Unknown flight page {key}")
            x, z = map(int, key[1:].split(","))
            box = _box(x, z, 6000 if key[0] in "ah" else 2000)
        if sector is not None:
            owner = [(box[i] + box[i + 2]) / 2 if grid else box[i] for i in (0, 1)]
            _check(all(sector[i] == math.floor(owner[i] / 12000) == sector[i + 2] for i in (0, 1)),
                   f"Wrong geographic sector for {key}")
        raw = pack.read(key + ".gz", size or None, box)
        if key.startswith("h"):
            count = struct.unpack_from("<I", raw)[0]
            total = 0
            for i in range(count):
                first, n = struct.unpack_from("<ii", raw, 16 + i * 20)
                _check(first == total and n > 0, "Invalid skyline directory")
                total += n
            _check(len(raw) == 4 + 20 * count + 12 * total, "Truncated skyline")
        else:
            page = _json(raw)
            if grid:
                _geometry(page)
            if key.startswith(("a", "b")):
                for features in page.values():
                    for f in features:
                        if isinstance(f, list):
                            _check(len(f) >= 12 and len(f) % 2 == 0 and all(type(v) is int for v in f[6:]),
                                   "Invalid compact building ring")
                        else:
                            _geometry([f])
    return len(entries)


def _terrain(pack, region, bounds):
    grid = _json(pack.read("terrain.json"))
    cols, rows = grid["columns"], grid["rows"]
    _check(grid["version"] == 1 and grid["step"] == 64 and
           all(type(n) is int and 1 <= n <= 8192 for n in (cols, rows)) and
           type(grid["revision"]) is int and 0 < grid["revision"] <= 0xffffffff and
           _number(grid["datum"]) and grid["origin"] == region["origin"] and
           all(abs(grid[k] - bounds[k]) <= .01 for k in ("minX", "minZ")) and
           abs(cols * 4096 - bounds["width"]) <= .01 and abs(rows * 4096 - bounds["depth"]) <= .01,
           "Invalid terrain grid")
    overview = _json(pack.read("overview.gz"))
    n = overview["size"]
    _check(type(n) is int and 2 <= n <= 513 and overview["bounds"] == region["bounds"] and
           len(overview["values"]) == n*n and all(map(_number, overview["values"])), "Invalid overview")
    pack.read("map.gz")
    folder = pack.root / "elevation"
    _check(folder.is_dir() and not folder.is_symlink(), "Missing elevation directory")
    extra = {p.name for p in folder.iterdir()}
    # A three-post overlap gives the same height and both normal samples.
    # Retain only the southern edge of the last row, including on flat pages.
    for level in (1, 8):
        north = {}
        for z in range(math.ceil(rows / level)):
            west = None
            for x in range(math.ceil(cols / level)):
                name = f"{level}-{x}-{z}.bin"
                raw = pack.read("elevation/" + name)
                extra.discard(name)
                header = (0x31534b59, grid["revision"], level, x, z)
                _check(len(raw) in (28, 24 + 67*67*4) and struct.unpack_from("<5I", raw) == header and
                       zlib.crc32(raw[:-4]) == struct.unpack_from("<I", raw, len(raw)-4)[0],
                       "Terrain address or checksum mismatch")
                data = raw[20:-4]
                _check(all(map(math.isfinite, struct.unpack(f"<{len(data)//4}f", data))), "Invalid height")
                if len(data) == 4:
                    data *= 67*67
                edge = 67*4
                left = b"".join(data[i:i+12] for i in range(0, len(data), edge))
                _check((not z or north[x] == data[:3*edge]) and (not x or west == left),
                       "Terrain halo mismatch")
                north[x] = data[-3*edge:]
                west = b"".join(data[i-12:i] for i in range(edge, len(data)+1, edge))
    _check(not extra, "Unreferenced elevation pages")


def inventory(root):
    """Check all page references and produce a deterministic, JSON-safe report."""
    pack = _Pack(root)
    try:
        payload = _json(pack.read("region.gz"))
        region = payload["region"]
        _check(region.get("source") and region.get("license"), "Missing source credits")
        _geometry(region["features"])
        bounds, ground = _ground(pack, region)
        trees = _landscape(pack)
        _check(trees == payload["counts"]["trees"], "Inconsistent tree count")
        contacts, largest = _contacts(pack, payload, bounds)
        entries = _manifest(pack, payload, bounds)
        warnings = []
        crossings = _json(pack.read("crossings.json"))
        _check(crossings["crossings"] == region["crossings"] and crossings["tunnelIds"] == region["tunnelIds"],
               "Inconsistent crossing data")
        skips = crossings["skipped"]
        distinct = len({item for values in skips.values() for item in values})
        if distinct:
            warnings.append(f"{distinct} skipped crossing candidates need review")
        allowed = set(pack.files)
        if (pack.root / "terrain.json").exists():
            _terrain(pack, region, bounds)
            allowed.add("elevation")
        extra = sorted({p.name for p in pack.root.iterdir()} - allowed)
        _check(not extra, f"Unreferenced files: {extra[:5]}")
    except (OSError, EOFError, ValueError, TypeError, KeyError, IndexError, AttributeError, struct.error,
            OverflowError, zlib.error) as error:
        raise ValueError(f"{pack.current}: {error}") from error
    summary = dict(fileCount=len(pack.files),
                   storedBytes=sum(f["storedBytes"] for f in pack.files.values()),
                   decodedBytes=sum(f["decodedBytes"] for f in pack.files.values()),
                   groundPages=ground, contactPages=contacts, maxDecodedContactBytes=largest,
                   manifestEntries=entries, crossings=len(crossings["crossings"]),
                   skipCounts={k: len(v) for k, v in skips.items()}, distinctSkipped=distinct,
                   numberedRunways=[f["ref"] for f in region["features"]
                                    if f.get("ref") and f["kind"] == "runway" and f["line"]])
    return dict(files=pack.files, summary=summary, bounds=region["bounds"], localBounds=bounds,
                credits={k: region[k] for k in ("source", "license", "sourceUrl") if k in region},
                warnings=warnings)


def verify(root, previous):
    """Check an existing pack against its previously saved inventory."""
    result = inventory(root)
    if result != previous:
        for name, metadata in result["files"].items():
            if previous.get("files", {}).get(name) != metadata:
                raise ValueError(f"{name}: pack checksum or metadata changed")
        raise ValueError("Pack inventory mismatch")
    return result
