"""Offline geometry adapter tests with tiny, synthetic source snapshots."""
import gzip
from importlib.util import find_spec
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import shapely as sh

if __package__:
    from .normalize import normalize
else:
    from normalize import normalize

RECIPE = dict(bounds=[-.01, -.01, .01, .01], origin=[0, 0], marginM=0,
              landscape='arid', id='example', icao='TEST')
RING = [[0, 0], [.002, 0], [.002, .002], [0, .002], [0, 0]]


def coords(points):
    return [{'lon': x, 'lat': y} for x, y in points]


def way(i, points, **tags):
    return dict(type='way', id=i, geometry=coords(points), tags=tags)


def footprint(ident, offset, **props):
    ring = [[x + offset, y] for x, y in RING]
    return dict(type='Feature', id=ident, properties=props,
                geometry=dict(type='Polygon', coordinates=[ring]))


class NormalizeTest(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)

    def source(self, name, *rows):
        path = self.root / name
        with (gzip.open if name.endswith('.gz') else open)(path, 'wt') as f:
            json.dump(dict(elements=rows), f)
        return path

    def test_clipping_and_reordering(self):
        east = way(12, [[-.04, 0], [.04, 0]], highway='service', width='10 ft', surface='unpaved')
        north = way(21, [[0, -.002], [0, .002]], aeroway='runway')
        x = self.source('a.json.gz', east, north)
        y = self.source('b.json', north, east)
        first = normalize(RECIPE, [x, y])
        self.assertEqual(first, normalize(RECIPE, [y, x]))
        data, audit = first
        self.assertEqual(audit['skipped']['duplicateId'], 2)
        road, strip = data['features']
        self.assertEqual(road['points'], [[-1113.2, 0], [1113.2, 0]])
        self.assertEqual(road['surface'], 'unpaved')
        self.assertEqual(road['width'], 3.05)
        self.assertFalse(road['widthEstimated'])
        self.assertTrue(strip['widthEstimated'])
        self.assertLess(strip['points'][1][1], 0)
        self.assertNotIn('ref', strip)
        self.assertEqual(data, json.loads(json.dumps(data, allow_nan=False)))

    def test_threshold_roundabout_and_heights(self):
        src = self.source('a.json',
            way(1, RING[:2], aeroway='runway', runway='displaced_threshold', ref='09/27'),
            way(2, RING, highway='unclassified', junction='roundabout'),
            way(3, RING, building='yes', height='8 m'),
            way(4, [[x+.004, y] for x, y in RING], building='yes', height='NaN', **{'building:levels': '4'}),
            way(5, RING, building='yes', location='underground'),
            way(6, RING, natural='wood'))
        features = normalize(RECIPE, [src])[0]['features']
        self.assertEqual(len(features), 5)
        stub, road, measured, inferred, trees = features
        self.assertEqual(stub['kind'], 'taxiway')
        self.assertFalse(stub['line'])
        self.assertNotIn('ref', stub)
        self.assertTrue(road['line'])
        self.assertFalse(measured['heightEstimated'])
        self.assertTrue(inferred['heightEstimated'])
        self.assertEqual(inferred['height'], 14)
        self.assertEqual(trees['kind'], 'forest')

    def test_duplicate_footprints_preserve_strongest_evidence(self):
        src = self.source('a.json', way(1, RING, building='yes'),
                          way(2, RING[::-1], building='hangar', name='Hangar', height='12 m'))
        data, audit = normalize(RECIPE, [src])
        self.assertEqual(audit['skipped']['duplicateFootprint'], 1)
        self.assertEqual([f['id'] for f in data['features']], ['w2-0'])
        self.assertEqual(data['features'][0]['height'], 12)

    def test_stitched_relation(self):
        hole = [[x/2+.0001, y/2+.0001] for x, y in RING]
        pieces = [dict(type='way', role=role, ref=i, geometry=coords(points))
                  for i, (role, points) in enumerate([('outer', RING[:3]),
                      ('outer', RING[2:]), ('inner', hole)], 1)]
        rel = dict(type='relation', id=8, tags=dict(aeroway='apron'), members=pieces)
        path = self.source('a.json', rel, way(1, RING, aeroway='apron'))
        features = normalize(RECIPE, [path])[0]['features']
        self.assertEqual(len(features), 1)
        self.assertEqual(features[0]['id'], 'r8-0')
        self.assertEqual(len(features[0]['holes']), 1)

    def test_incomplete_response(self):
        path = self.source('failed.json')
        path.write_text('{"elements":[],"remark":"timeout"}')
        with self.assertRaises(ValueError):
            normalize(RECIPE, [path])
        with self.assertRaises(ValueError):
            normalize(RECIPE, [])

    def test_overture_footprints(self):
        source = self.source('a.json', way(1, RING, building='yes'))
        additions = self.root / 'buildings.geojson'
        rows = [footprint('covered', 0), footprint('added', .004, height=8),
                footprint('other', .0041), footprint('underground', -.005, is_underground=True),
                footprint('moved', -.006, sources=[dict(record_id='w1@12')])]
        def run(items):
            additions.write_text(json.dumps(dict(type='FeatureCollection', features=items)))
            return normalize(RECIPE, [source], additions)
        data, audit = run(rows)
        self.assertEqual((data, audit), run(rows[::-1]))
        self.assertEqual(audit['overtureAdded'], 1)
        self.assertEqual(data['features'][1]['overtureId'], 'added')
        self.assertEqual(audit['skipped']['overtureOsmOverlap'], 1)
        self.assertEqual(audit['skipped']['overtureDuplicate'], 1)

    @unittest.skipUnless(find_spec('pyarrow'), 'Optional GeoParquet reader')
    def test_geoparquet(self):
        import pyarrow as pa
        import pyarrow.parquet as pq
        source = self.source('a.json')
        overlay = self.root / 'subset.parquet'
        pq.write_table(pa.table({'id': ['test'], 'geometry': [sh.Polygon(RING).wkb],
                                 'height': [14.5]}), overlay)
        data, audit = normalize(RECIPE, [source], overlay)
        self.assertEqual(audit['overtureAdded'], 1)
        self.assertEqual(data['features'][0]['height'], 14.5)

    @unittest.skipUnless(find_spec('osmium'), 'Optional PBF and XML reader')
    def test_xml_and_pbf(self):
        import osmium
        maps = []
        for ext in ('.osm', '.osm.pbf'):
            path = self.root / ('sample' + ext)
            with osmium.SimpleWriter(str(path)) as writer:
                surround = [[-.02, -.02], [.02, -.02], [.02, .02], [-.02, .02]]
                for i, point in enumerate(RING[:-1] + surround, 1):
                    writer.add_node(osmium.osm.mutable.Node(id=i, location=tuple(point)))
                writer.add_way(osmium.osm.mutable.Way(id=2, nodes=[1, 2, 3, 4, 1],
                                                      tags={'building': 'yes'}))
                writer.add_way(osmium.osm.mutable.Way(id=3, nodes=[1, 3],
                                                      tags={'highway': 'secondary'}))
                # No vertices in the chart. The line crosses it and the polygon encloses it.
                writer.add_way(osmium.osm.mutable.Way(id=4, nodes=[5, 6, 7, 8, 5],
                                                      tags={'natural': 'wood'}))
                writer.add_way(osmium.osm.mutable.Way(id=5, nodes=[5, 7],
                                                      tags={'railway': 'rail'}))
                writer.add_way(osmium.osm.mutable.Way(id=6, nodes=[5, 6],
                                                      tags={'highway': 'residential'}))
            data, audit = normalize(RECIPE, [path])
            self.assertEqual(audit['counts'], dict(building=1, road=1, forest=1, rail=1))
            maps.append(data)
        self.assertEqual(maps[0], maps[1])
