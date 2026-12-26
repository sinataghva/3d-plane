"""Small independent pack fixture. Tests do not need a compiler or local cache."""

import gzip
import json
from pathlib import Path
import struct
import tempfile
import unittest
import zlib

if __package__:
    from .verify import _Pack, _terrain, inventory, verify
else:
    from verify import _Pack, _terrain, inventory, verify


def encode(obj):
    return json.dumps(obj).encode()


class PackTest(unittest.TestCase):
    def write(self, name, data):
        raw = data if isinstance(data, bytes) else encode(data)
        stored = gzip.compress(raw, mtime=0)
        (self.root / (name + ".gz")).write_bytes(stored)
        return len(stored)

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        # One-pixel VP8 frame for the 32 m overview sheet.
        image = bytes.fromhex("524946462600000057454250565038201a0000003001009d012a"
                              "0100010000800825a400037000feffab50800000")
        for size in (2048, 3072, 4096):
            (self.root / f"{size}.webp").write_bytes(image)
        spawn = dict(x=8, z=8)
        bounds = dict(minX=0, minZ=0, width=32, depth=32, spawn=spawn)
        header = dict(version=1, bounds=bounds, pages=[["whole", len(image)]])
        self.write("ground-meta", encode(header) + b"\n" + image)
        self.write("landscape", dict(startX=0, startZ=0, cols=1, rows=1, count=0,
                                     page=2400, texels=256, gutter=2, wood=False))
        self.write("index0,0", bytes(1024))

        self.cell = struct.pack("<hhid8h", 0, 0, 12, 8.5, 1, 3, 10, 10, 10, 20, 20, 10)
        n = self.write("contact-0,0", self.cell)
        self.write("collision", self.cell)
        descriptor = [len(self.cell), n, zlib.crc32(self.cell), len(self.cell)]
        contacts = dict(format=1, span=2000, spawn=spawn, pages={"0,0": descriptor})
        self.write("m1-0", [{"points": [[0, 0], [1, 0]], "line": True}])
        leaf = dict(version=1, key="geo-sector-0", items={"m1-0": 0})
        self.write(leaf["key"], leaf)
        directory = dict(version=1, map=[dict(key=leaf["key"], box=[0]*4, bytes=len(encode(leaf)))])
        region = dict(origin=[0, 0], bounds=[-32/111320, 0, 0, 32/111320],
                      source="fixture", license="test", features=[], crossings=[], tunnelIds=[])
        self.payload = dict(region=region, directory=directory, counts=dict(trees=0),
                            manifest=[], packBytes={}, collisionIndex=contacts, collisionBytes=len(self.cell))
        self.write("region", self.payload)
        self.write_crossings(1)

    def write_crossings(self, key):
        obj = dict(crossings=[], tunnelIds=[], skipped={"ambiguous": [key]})
        (self.root / "crossings.json").write_bytes(encode(obj))

    def test_terrain_addresses_and_shared_edges(self):
        grid = dict(version=1, revision=17, columns=2, rows=1, step=64,
                    origin=[0, 0], minX=0, minZ=0, datum=12)
        bounds = dict(minX=0, minZ=0, width=8192, depth=4096)
        region = dict(origin=[0, 0], bounds=[-4096/111320, 0, 0, 8192/111320])
        (self.root / "terrain.json").write_bytes(encode(grid))
        self.write("map", region)
        self.write("overview", dict(size=2, bounds=region["bounds"], values=[12]*4))
        folder = self.root / "elevation"
        folder.mkdir()

        def page(level, x, height):
            data = struct.pack("<5If", 0x31534b59, 17, level, x, 0, height)
            (folder / f"{level}-{x}-0.bin").write_bytes(data + struct.pack("<I", zlib.crc32(data)))

        for level, x in [(1, 0), (1, 1), (8, 0)]:
            page(level, x, 0)
        _terrain(_Pack(self.root), region, bounds)
        page(1, 1, 1)
        with self.assertRaisesRegex(ValueError, "halo"):
            _terrain(_Pack(self.root), region, bounds)
        (folder / "1-1-0.bin").write_bytes((folder / "1-0-0.bin").read_bytes())
        with self.assertRaisesRegex(ValueError, "address"):
            _terrain(_Pack(self.root), region, bounds)

    def test_roundtrip_and_modified_valid_json(self):
        saved = json.loads(encode(inventory(self.root)))
        self.assertEqual(verify(self.root, saved)["summary"]["contactPages"], 1)
        self.assertEqual(saved["files"]["m1-0.gz"]["bounds"], [0, 0, 32, 32])
        self.assertEqual(saved["summary"]["distinctSkipped"], 1)
        self.write_crossings(2)
        with self.assertRaisesRegex(ValueError, "checksum"):
            verify(self.root, saved)

    def test_missing_references(self):
        for name in ("contact-0,0.gz", "ground-meta.gz", "geo-sector-0.gz", "m1-0.gz", "index0,0.gz"):
            with self.subTest(name=name):
                f = self.root / name
                raw = f.read_bytes()
                f.unlink()
                with self.assertRaisesRegex(ValueError, "Missing"):
                    inventory(self.root)
                f.write_bytes(raw)

    def test_contact_tree(self):
        def directory(name, rows):
            raw = encode(rows)
            return [len(raw), self.write("contact-" + name, raw), zlib.crc32(raw), 0]

        index = self.payload["collisionIndex"]
        sectors = {"0,0": directory("sector-0,0", index.pop("pages"))}
        branches = {"0,0": directory("branch-1-0,0", sectors)}
        index.update(format=2, branches=branches, levels=1)
        self.write("region", self.payload)
        self.assertEqual(inventory(self.root)["summary"]["contactPages"], 1)
        branches["0,0"] = directory("branch-1-0,0", {"-1,0": sectors["0,0"]})
        self.write("region", self.payload)
        with self.assertRaisesRegex(ValueError, "Wrong contact branch"):
            inventory(self.root)

    def test_bad_contact_crc_valid_gzip(self):
        self.payload["collisionIndex"]["pages"]["0,0"][2] += 1
        self.write("region", self.payload)
        with self.assertRaisesRegex(ValueError, "checksum"):
            inventory(self.root)

    def test_contact_coverage_gap(self):
        self.payload["collisionIndex"]["pages"] = {}
        self.write("region", self.payload)
        with self.assertRaisesRegex(ValueError, "coverage"):
            inventory(self.root)

    def test_invalid_geometry_or_nonfinite(self):
        for ring in ([[0, 0], [0, 0]], [[0, 0], [None, 1]], [[0, 0], [1, float("nan")]]):
            self.write("m1-0", [{"points": ring, "line": True}])
            with self.assertRaises(ValueError):
                inventory(self.root)

    def test_invalid_ground_payload(self):
        path = self.root / "ground-meta.gz"
        self.write("ground-meta", gzip.decompress(path.read_bytes())[:-1])
        with self.assertRaisesRegex(ValueError, "ground"):
            inventory(self.root)

    def test_inaccessible_directory_entry(self):
        self.payload["directory"]["map"][0]["box"] = [-1, -1, -1, -1]
        self.write("region", self.payload)
        with self.assertRaisesRegex(ValueError, "sector"):
            inventory(self.root)


if __name__ == "__main__":
    unittest.main()
