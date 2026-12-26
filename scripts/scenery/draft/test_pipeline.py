"""One real cached chart through the same compiler as packaged gameplay."""
import json
from pathlib import Path
import subprocess
import shutil
import sys
from tempfile import TemporaryDirectory
import unittest
from uuid import uuid4

from sources import ROOT, DRAFTS


class Pipeline(unittest.TestCase):
    def test_isolated_rebuild_and_failure(self):
        def catalog():
            return subprocess.check_output([
                'node', '--input-type=module', '-e',
                "import {cityPlugin} from './scripts/scenery/cityPlugin.js';"
                "console.log(JSON.stringify(cityPlugin().config().define))"
            ], cwd=ROOT)

        sample = Path(__file__).parent / 'examples/local.json'
        recipe = json.loads(sample.read_bytes())
        cache = (sample.parent / recipe['tileCache']).resolve()
        recipe.update(tileCache=str(cache), osm={'manifest': str(cache / 'manifest.json')})
        DRAFTS.mkdir(parents=True, exist_ok=True)
        before = catalog()
        with TemporaryDirectory(dir=DRAFTS) as tmp:
            # TemporaryDirectory names can include underscores. Use a valid unique
            # chart ID so the test cannot replace an interactive draft.
            recipe['id'] = 'test-' + uuid4().hex
            folder = DRAFTS / recipe['id']
            folder.mkdir()
            self.addCleanup(shutil.rmtree, folder)
            path = Path(tmp) / 'recipe.json'
            def invoke(action, expected=0):
                path.write_text(json.dumps(recipe))
                proc = subprocess.run([sys.executable, '-B', 'scripts/scenery/draft/prepare.py',
                                       action, str(path)], cwd=ROOT, capture_output=True, text=True)
                self.assertEqual(proc.returncode, expected, proc.stderr)

            invoke('build')
            invoke('check')
            self.assertEqual(before, catalog())
            current = folder / 'current'
            self.assertFalse(any(folder.rglob('region.json')))
            self.assertFalse((ROOT / 'data' / recipe['id']).exists())
            pack = current / 'pack' / recipe['id'] / 'region.gz'
            self.assertTrue(pack.is_file())
            data = pack.read_bytes()
            recipe['osm'] = [{'file': 'missing.osm.pbf', 'release': '1'}]
            invoke('build', 1)
            self.assertEqual(pack.read_bytes(), data)
            recipe.update(osm={'manifest': str(cache / 'manifest.json')}, icao='ZZZZ')
            recipe.pop('airfieldId')
            invoke('build', 2)
            self.assertFalse(pack.exists())
            self.assertEqual((folder / 'previous' / pack.relative_to(current)).read_bytes(), data)
            self.assertEqual(json.loads((current / 'report.json').read_bytes())['status'], 'map-only')
            self.assertEqual(before, catalog())
