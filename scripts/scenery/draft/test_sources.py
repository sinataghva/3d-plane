"""Small input, cache and replay tests. No network or production data required."""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from PIL import Image

import sources
from prepare import corrections


class DraftSources(unittest.TestCase):
    def setUp(self):
        self.spec = dict(schema=1, id='dry-field', airport='Example', icao='TEST', landscape='arid',
                         bounds=[-.01, -.01, .01, .01], zoom=10, spacingM=20,
                         osm='overpass', snapshot='2026-01-01T00:00:00Z')
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def test_grid_and_unsupported_recipes(self):
        recipe, grid = sources.plan(self.spec)
        self.assertEqual(recipe['origin'], [0, 0])
        self.assertEqual(grid['size'], 129)
        for changes in (dict(id='../public'), dict(flights=[]), dict(provider='overture'),
                        dict(bounds=[2, 1, 0, 3]), dict(spacingM=1), dict(zoom=16),
                        dict(snapshot='now'), dict(origin=[1, 1]), dict(osm=[]),
                        dict(projection='mercator'), dict(bounds=[0, 0, 1, 1])):
            with self.subTest(changes), self.assertRaises(ValueError):
                sources.plan(dict(self.spec, **changes))

    def test_partial_download_and_offline_replay(self):
        recipe, grid = sources.plan(self.spec)
        tile = BytesIO()
        Image.new('RGB', (256, 256), (128, 24, 0)).save(tile, format='PNG')
        count = len(grid['tiles'])
        cache = self.root / 'tiles'
        def collect(network):
            return sources.collect(recipe, grid, self.root, cache, network)
        with patch.object(sources, 'urlopen', side_effect=[
            BytesIO(b'{"elements":[]}'), BytesIO(tile.getvalue()), TimeoutError()
        ]), self.assertRaises(TimeoutError):
            collect(True)
        with patch.object(sources, 'urlopen', return_value=None) as request:
            with self.assertRaisesRegex(ValueError, 'Offline cache miss'):
                collect(False)
            request.assert_not_called()
        with patch.object(sources, 'urlopen', side_effect=lambda *a, **k: BytesIO(tile.getvalue())) as request:
            result = collect(True)
            self.assertEqual(request.call_count, count-1)
        with patch.object(sources, 'urlopen', side_effect=AssertionError):
            self.assertEqual(result, collect(False))
            dem = sources.elevation(recipe, grid, result[2])
            self.assertEqual(set(dem['values']), {24})
            next(iter(result[2].values())).write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'Checksum mismatch'):
                collect(False)

    def test_partial_response_is_not_a_valid_empty_cell(self):
        recipe, grid = sources.plan(self.spec)
        with patch.object(sources, 'urlopen', return_value=BytesIO(b'{"elements":[],"remark":"timeout"}')):
            with self.assertRaisesRegex(ValueError, 'Incomplete Overpass'):
                sources.collect(recipe, grid, self.root, self.root / 'cache', True)

    def test_unknown_or_stale_edits_fail(self):
        data = dict(features=[{'id': 'w1', 'surface': 'grass'}])
        recipe = dict(corrections='patch.json')
        patch_file = self.root / 'patch.json'
        patch_file.write_text(sources.encode([dict(id='w1', key='surface', was='grass',
                                                  value='paved', reason='Reviewed survey')]))
        corrections(self.root, recipe, data)
        with self.assertRaisesRegex(ValueError, 'Stale'):
            corrections(self.root, recipe, data)
