"""Permissions used when rejoining the cached highway geometry."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import traffic


class RoadTrafficTests(unittest.TestCase):
    def test_allowed_directions(self):
        for tags, code in [
            ({'highway': 'motorway'}, 1),
            ({'highway': 'trunk', 'oneway': '1'}, 1),
            ({'highway': 'primary', 'junction': 'roundabout'}, 1),
            ({'highway': 'primary'}, 2),
            ({'highway': 'motorway', 'oneway': 'no'}, 2),
            ({'highway': 'trunk', 'oneway': '-1'}, 3)
        ]:
            with self.subTest(tags=tags):
                self.assertEqual(traffic.direction(tags), code)

    def test_restricted_or_unsupported_segments(self):
        for key, value in [
            ('access', 'private'), ('motorcar', 'no'), ('vehicle', 'military'),
            ('motor_vehicle', 'emergency'), ('area', 'yes'), ('covered', 'yes'),
            ('location', 'underground'), ('tunnel', 'building_passage'),
            ('bridge', 'viaduct'), ('layer', '1'), ('oneway', 'reversible')
        ]:
            with self.subTest(key=key):
                self.assertEqual(traffic.direction({'highway': 'trunk', key: value}), 0)


if __name__ == '__main__':
    unittest.main()
