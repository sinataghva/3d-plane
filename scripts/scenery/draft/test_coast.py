"""Directed shoreline coverage, island preservation and sparse reuse."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

try:
    import shapely as sh
    import coast
except ImportError:
    sh = None


@unittest.skipUnless(sh and hasattr(sh, 'polygonize_full'), 'Requires Shapely 2')
class Coast(unittest.TestCase):
    def test_missing_and_contradictory_evidence(self):
        window = sh.box(0, -8192, 8192, 0)
        for lines in ([], [sh.LineString([(0, -10), (100, -10)])],
                      [sh.LineString([(0, -10), (8200, -10)]),
                       sh.LineString([(0, -30), (8200, -30)])]):
            with self.subTest(lines), self.assertRaises(ValueError):
                coast.resolve(lines, window)

    def test_island_seam_and_reuse(self):
        lines = [sh.LineString(sh.box(4000, -140, 4200, -10).exterior.coords),
                 sh.LineString([(8200, -4096), (-100, -4096)])]
        geometry = coast.resolve(lines, sh.box(0, -8192, 8192, 0))
        self.assertAlmostEqual(geometry.area, 8192 * 4096 + 200 * 130)
        with TemporaryDirectory() as tmp:
            out = Path(tmp)
            grid = dict(step=64, columns=2, rows=2)
            result = coast.encode(geometry, grid, out, {})
            self.assertEqual(result, dict(land=2, coast=2, sea=0))
            records = {p: p.stat().st_ino for p in out.glob('*/*.json')}
            self.assertEqual(len(records), 3)
            coast.encode(geometry, grid, out, {})
            self.assertEqual({p: p.stat().st_ino for p in out.glob('*/*.json')}, records)
            sector = json.loads(next((out / 'sectors').glob('*.json')).read_bytes())
            for slot, x in [('0', 40960), ('1', 0)]:
                ring = json.loads((out / 'masks' / (sector[slot]+'.json')).read_bytes())[0][0]
                self.assertEqual({v for u, v in ring if u == x}, {100, 1400})
