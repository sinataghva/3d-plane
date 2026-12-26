"""Small, offline airport fixtures. Coordinates are local x (east), z (south)."""

from copy import deepcopy
import itertools
import unittest

if __package__:
    from .airfield import resolve_airfield
else:
    from airfield import resolve_airfield


def airport(icao="TEST", west=-50, east=500):
    return {"id": f"airport-{icao}", "kind": "airfield", "line": False,
            "points": [[west, -500], [east, -500], [east, 500], [west, 500]],
            "holes": [], "icao": icao}


def line(key, x0, x1, z=0, ref="09/27", **tags):
    return {"kind": "runway", "line": True, "ref": ref, "holes": [],
            "id": key, "points": [[x0, z], [x1, z]], "width": 30, **tags}


def resolve(*features, **options):
    recipe = {"icao": "TEST", **options}
    data = {"features": list(features)}
    original = deepcopy(data)
    result = resolve_airfield(recipe, data)
    if data != original:
        raise AssertionError("Source features were mutated")
    return result


class AirfieldTest(unittest.TestCase):
    def assert_blocked(self, *features, **options):
        _, departure, report = resolve(*features, **options)
        self.assertIsNone(departure)
        self.assertTrue(report["errors"])

    def test_only_connected_unmarked_taxiways_inherit_paving(self):
        def taxi(key, a, b, z, **tags):
            return dict(line(key, a, b, z, **tags), kind='taxiway', aeroway='taxiway')
        data, _, report = resolve(airport(), line('r', 0, 100, surface='asphalt'),
                                  taxi('a', 100, 150, 5), taxi('b', 150, 220, 5),
                                  taxi('c', 220, 250, 5, surface='grass'), taxi('d', 250, 300, 5))
        self.assertEqual(report['inferredPavement'], ['a', 'b'])
        by_id = {f['id']: f for f in data['features']}
        self.assertEqual(by_id['c']['surface'], 'grass')
        self.assertNotIn('surface', by_id['d'])

    def test_fragment_order_and_direction(self):
        for order in itertools.permutations([
            line("a", 100, 0, ref="27/09", width=45, widthEstimated=True),
            line("b", 100, 200, ref="9/27", surface="asphalt"),
            line("c", 300, 200),
        ]):
            result, departure, report = resolve(airport(), *order)
            self.assertEqual(departure, {"runwayRef": "09/27", "reverse": False})
            self.assertEqual(report["runways"][0]["sourceIds"], ["a", "b", "c"])
            strip = result["features"][-1]
            self.assertEqual(strip["points"], [[0, 0], [100, 0], [200, 0], [300, 0]])
            self.assertEqual(strip["width"], 30)
            self.assertEqual(strip["surface"], "asphalt")

    def test_same_reference_neighbor_does_not_join_or_win(self):
        result, departure, report = resolve(
            airport(east=101), airport("NEXT", west=101, east=800), line("other", 101.5, 700),
            line("local", 0, 100), departure="longest")
        self.assertEqual(report["ignoredRunways"], ["other"])
        self.assertEqual(report["runways"][0]["lengthM"], 100)
        self.assertEqual(departure["runwayRef"], "09/27")
        self.assertEqual(result["features"][2]["id"], "other")

    def test_parallel_runways_keep_designators(self):
        parallel = [airport(), line("a", 0, 200, -50, "09L/27R"), line("b", 200, 0, 50, "27L/09R")]
        self.assert_blocked(*parallel)
        self.assert_blocked(*parallel, departure="longest")
        _, departure, report = resolve(*parallel, departure={"runwayRef": "27L/09R", "reverse": True})
        self.assertEqual(departure, {"runwayRef": "09R/27L", "reverse": True})
        self.assertEqual([r["endRef"] for r in report["runways"]], ["27R", "27L"])

    def test_north_south_stable_when_way_reversed(self):
        for sign in (-1, 1):
            ns = line("ns", 0, 0, ref="36/18", points=[[0, -100 * sign], [0, 100 * sign]])
            result, _, report = resolve(airport(), ns)
            self.assertEqual(result["features"][-1]["points"][0], [0, 100])
            self.assertEqual(report["runways"][0]["startRef"], "36")

    def test_thresholds_are_not_strips(self):
        apron = dict(airport(), kind="apron", holes=[[[5, 5], [5, 10], [10, 10]]])
        taxi = line("taxi", 200, 300, kind="taxiway", ref="A")
        end = line("end", 200, 250, runway="displaced_threshold", surface="concrete")
        ext = line("ext", 250, 300, ref=None)
        result, _, report = resolve(airport(), apron, taxi, end, ext, line("strip", 0, 200))
        self.assertEqual(report["runways"][0]["lengthM"], 200)
        self.assertEqual(report["unnumberedPavement"], ["end", "ext"])
        self.assertEqual(result["features"][1:3], [apron, taxi])
        self.assertEqual(result["features"][3]["surface"], "concrete")
        for pavement in result["features"][3:5]:
            self.assertEqual(pavement["kind"], "taxiway")
            self.assertNotIn("ref", pavement)
        self.assert_blocked(airport(), end, ext)

    def test_no_guessing(self):
        strip = line("a", 0, 200)
        self.assert_blocked(airport(), strip, departure={"runwayRef": "11/29"})
        self.assert_blocked(airport(), strip, departure={"runwayRef": "09/27", "reverse": "false"})
        for value in (None, "09L/27L", "11/27", "00/18", "18/36", "unknown"):
            self.assert_blocked(airport(), dict(strip, ref=value))

    def test_duplicate_or_missing_icao_and_reviewed_override(self):
        strip = line("a", 0, 200)
        self.assert_blocked(airport(), airport(), strip)
        self.assert_blocked(airport(), airport("OTHER"), strip)
        self.assert_blocked(airport("OTHER"), strip, airfieldId="airport-OTHER")
        self.assert_blocked(airport(None), strip)
        result, _, report = resolve(airport(None), strip, airfieldId="airport-None")
        self.assertEqual(result["features"][0]["icao"], "TEST")
        self.assertTrue(report["warnings"])

    def test_clipped_and_disjoint_runways(self):
        first = line("a", 0, 100)
        self.assert_blocked(airport(), dict(first, clipped=True))
        self.assert_blocked(airport(), first, bounds=[-0.01, -0.01, 0.01, 0.0005], origin=[0, 0])
        self.assert_blocked(airport(), first, line("b", 100, 0, ref="09L/27R"),
                            departure={"runwayRef": "09/27"})
        self.assert_blocked(airport(), line("a", -200, 50))
        self.assert_blocked(airport(), line("a", -200, 700))
        self.assert_blocked(airport(), first, line("b", 110, 200))
        self.assert_blocked(airport(), first, line("b", 100, 200), line("c", 100, 300))
        self.assert_blocked(airport(), first, line("b", 100, 20))
        self.assert_blocked(airport(), first, line("b", 100, 200, width=50))
        hole = [[25, -5], [50, -5], [50, 5], [25, 5]]
        self.assert_blocked(dict(airport(), holes=[hole]), first)


if __name__ == "__main__":
    unittest.main()
