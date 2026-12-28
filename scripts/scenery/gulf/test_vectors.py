"""Small offline fixtures for the pinned OSM Gulf preview compiler."""
from collections import Counter
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import shapely as sh

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vectors
import vector_layers


class VectorTests(unittest.TestCase):
    def test_partial_or_mismatched_download(self):
        with TemporaryDirectory() as temp:
            path = Path(temp) / 'source.osm.pbf'
            path.write_bytes(b'partial')
            with self.assertRaisesRegex(ValueError, 'revision changed'):
                vectors.source_info(path, 'iran')

    def test_sea_holes_and_signed_coordinates(self):
        # The first and last cells are homogeneous. The middle one contains
        # an island and a tongue of land extending from the eastern shore.
        land = sh.union(sh.box(180, -100, 300, 0), sh.box(105, -25, 115, -15))
        with patch.multiple(vectors, COLS=3, ROWS=1, WIDTH=300, DEPTH=100, CELL=100):
            cells = list(vectors.masks(land))
        self.assertEqual([c[2] for c in cells], ['S', 'M', 'L'])
        water, = cells[1][3]
        outer, hole = [list(zip(r[::2], r[1::2])) for r in water]
        self.assertEqual(sh.Polygon(outer, [hole]).area, 7900)
        self.assertEqual(sh.Polygon(hole).bounds, (5, 15, 15, 25))

    def test_crossing_feature_ownership(self):
        def geographic(g):
            return sh.transform(g, lambda xy: xy / [vectors.MX, -vectors.MY]
                                + [vectors.WEST, vectors.NORTH])

        edge = vectors.CELL
        house = geographic(sh.box(edge-5, 10, edge+7, 27))
        road = geographic(sh.LineString([(edge-8, 24), (edge+9, 24)]))
        records = [('w1', {'highway': 'secondary'}, 'road', road),
                   ('w2', {'height': '13'}, 'building', house),
                   ('r3', {'height': '18'}, 'building', house)]
        with TemporaryDirectory() as temp:
            folder = Path(temp)
            spool = vector_layers.Buckets(folder)
            try:
                with patch.object(vector_layers, 'osm_extract', return_value=records):
                    vector_layers.process(folder, vectors, spool, Counter())
            finally:
                spool.close()
            cells = [dict(roads=[], buildings=[]) for _ in range(2)]
            for i, cell in enumerate(cells):
                vectors.read_layers(folder, {'r3': ['w2']}, i, 0, cell)
            self.assertEqual(cells[0]['roads'], [[8, [edge-8, 24, edge, 24]]])
            self.assertEqual(cells[1]['roads'], [[8, [0, 24, 9, 24]]])
            self.assertEqual(cells[0]['buildings'], [])
            (height, (ring,)), = cells[1]['buildings']
            self.assertEqual(height, 18)
            self.assertEqual(min(ring[::2]), -5)

    def test_closed_road_is_not_a_polygon(self):
        path = [(1, 3), (2, 1), (3, 3), (1, 3)]
        self.assertEqual(len(vectors.coords(sh.LineString(path), 0, 0)), 8)
        self.assertEqual(len(vectors.coords(sh.LinearRing(path), 0, 0)), 6)

    def test_height_sources_and_clamps(self):
        stats = Counter()
        for tags, expected in [({'height': '100 ft'}, 30.5),
                               ({'height': '2000'}, 900),
                               ({'building:levels': '4'}, 13.8),
                               ({'building': 'industrial'}, 10)]:
            self.assertEqual(vector_layers.height(tags, 'w12', stats), expected)
        self.assertEqual(stats, dict(tagged=2, levels=1, inferred=1))


if __name__ == '__main__':
    unittest.main()
