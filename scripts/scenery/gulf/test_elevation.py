"""Small offline checks for the Gulf Terrarium compiler."""
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import sys

import numpy as np
import shapely as sh
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from elevation import blend, coastal_posts, grade, mosaic, repair_qeshm, STEP


class TerrainTests(unittest.TestCase):
    def test_qeshm_repair_is_local_and_snapshot_specific(self):
        slope = np.indices((256, 256), dtype=np.float32).sum(axis=0)
        slope[44, 99] = 900
        tile = slope.copy()
        tile[45:53, 152:160] = 1543
        tile[25:36, 186:194] = -1745
        raw = tile.copy()
        repair_qeshm(tile, 'different source')
        np.testing.assert_array_equal(tile, raw)
        repair_qeshm(tile, '6a3377d721356244d89af091bafb55c18f7b699a10ff90d195d8818ad57031ff')
        np.testing.assert_allclose(tile, slope, atol=0.002)

    def test_interpolation_at_edges(self):
        surface = np.array([[1, 3], [5, 7]])
        coords = np.array([0, .5, 1])
        np.testing.assert_array_equal(blend(surface, coords, coords), [[1, 2, 3], [3, 4, 5], [5, 6, 7]])
        with self.assertRaisesRegex(ValueError, 'Missing source pixels'):
            blend(surface, np.array([-0.01]), coords)

    def test_four_tile_corner(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            args = SimpleNamespace(control={}, control_root=root, cache=root, fetch=False)
            from sources import digest
            for y in range(2):
                for x in range(2):
                    path = root/f'{x}-{y}.png'
                    Image.new('RGB', (256, 256), (128, 40*y+20*x, 128)).save(path)
                    args.control[f'terrarium/1/{x}/{y}'] = dict(file=path.name, sha256=digest(path))
            origin = np.array([0.0])
            sample = mosaic(origin, origin, 1, args, {})
            self.assertEqual(sample(origin, origin)[0, 0], 30.5)
            path.write_bytes(b'corrupt')
            with self.assertRaisesRegex(ValueError, 'Checksum mismatch'):
                mosaic(origin, origin, 1, args, {})

    def test_inlet_entirely_between_posts(self):
        chart = sh.box(0, -4*STEP, 4*STEP, 0)
        hole = sh.box(STEP+2, -STEP-9, STEP+6, -STEP-3)
        mask = coastal_posts(chart.difference(hole), 4, 4)
        expected = np.zeros((5, 5), dtype=bool)
        expected[1:3, 1:3] = True
        np.testing.assert_array_equal(mask, expected)

    def test_diagonal_and_aligned_coasts(self):
        for land in [sh.Polygon([(0, 0), (0, -6*STEP), (6*STEP, 0)]),
                     sh.box(0, -6*STEP, 2*STEP, 0)]:
            marked = coastal_posts(land, 6, 6)
            for x in range(6):
                for z in range(6):
                    square = sh.box(x*STEP, -(z+1)*STEP, (x+1)*STEP, -z*STEP)
                    if land.intersects(square) and not land.covers(square):
                        self.assertTrue(marked[z:z+2, x:x+2].all())
            self.assertFalse(marked[0, 0])

    def test_grade_whole_and_in_strips(self):
        coords = np.arange(-8, 9)*STEP
        axis = dict(width=46, elevation=15, points=[(-400, 0), (400, 0)])
        h = np.full((17, 17), 50.)
        split = h.copy()
        grade(h, coords, coords, [axis])
        grade(split[:8], coords, coords[:8], [axis])
        grade(split[8:], coords, coords[8:], [axis])
        np.testing.assert_array_equal(h, split)
        self.assertTrue(np.all(h[7:10, 2:-2] == 15))
        self.assertTrue(15 < h[10, 8] < 50)
        self.assertEqual(h[15, 8], 50)


if __name__ == '__main__':
    unittest.main()
