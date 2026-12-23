import { expect, it } from 'vitest';
import { resolveCrossings, lanePacks } from '../../scripts/scenery/roads.mjs';
import { crossingProfiles } from './bridgeApproaches.js';
import { roadWidth, roadKind, ROAD_BLEND_START } from './roadSurface.js';
import { getRoadStructures, isStructuredBridge } from './roadStructures.js';
import { regionalTrafficNetwork } from './roadTraffic.js';
const road = (id, points, tags = {}) => ({
    id,
    points,
    line: true,
    holes: [],
    class: 'secondary',
    kind: 'road',
    width: 8,
    ...tags
});
const river = () => [
    road('south', [
        [0, 0],
        [-100, 0]
    ]),
    road(
        'deck',
        [
            [0, 0],
            [20, 0]
        ],
        { bridge: 'yes', layer: '1' }
    ),
    road('north', [
        [120, 0],
        [20, 0]
    ]),
    road(
        'water',
        [
            [8, -10],
            [8, 10]
        ],
        { kind: 'waterway' }
    )
];
const find = (features, overrides = [], height = () => 0) =>
    resolveCrossings(features, overrides, height, crossingProfiles);
const world = (features, settings) => ({
    data: { airfield: 'ZZZZ', features, ...settings },
    width: 2000,
    depth: 2000,
    minX: -1000,
    minZ: -1000,
    height: () => 0
});
it('derives one span with reversed banks and keeps the original lane directions and source owners', () => {
    const features = river(),
        original = JSON.stringify(features);
    const { crossings } = find(features);
    expect(crossings).toEqual([['south', 'deck', 'north', 2.2]]);
    const w = world(features, { crossings });
    const { structures, network } = regionalTrafficNetwork(w);
    expect(network.edges.filter((e) => e.road === features[1])).toHaveLength(2);
    const [a, b, c] = [...structures.profiles.values()];
    expect(a.samples.at(-1)).toEqual(b.samples[0]);
    expect(c.samples[0]).toEqual(b.samples.at(-1));
    expect(a.joins.at(-1)).toEqual(b.joins[0]);
    expect(structures.elevation(features[1], 5, 0)).toBeCloseTo(2.2);
    expect(features.slice(0, 3).every(isStructuredBridge)).toBe(true);
    expect(JSON.stringify(features)).toBe(original);
});
it('leaves uncertain crossings with ordinary road ownership and explains each rejection', () => {
    for (const change of [
        (f) => f.pop(),
        (f) =>
            f.push(
                road('branch', [
                    [0, 0],
                    [0, 30]
                ])
            ),
        (f) =>
            f.push(
                road('lower', [
                    [13, -50],
                    [13, 50]
                ])
            ),
        (f) => f[0].points.push([100, 0]),
        (f) => (f[0].width = 12),
        (f) => (f[0].covered = 'yes'),
        (f) => {
            f[2].points[0] = [23, 0];
        }
    ]) {
        const features = river();
        change(features);
        const { crossings, skipped } = find(features);
        expect(crossings).toEqual([]);
        expect(Object.values(skipped).flat()).toContain('deck');
        expect(isStructuredBridge(features[1])).toBe(false);
    }
    expect(find(river(), [], (x) => x * 0.2).crossings).toEqual([]);
});
it('accepts a measured correction once and rejects conflicting or missing ways', () => {
    const row = ['south', 'deck', 'north', 2.4];
    expect(find(river(), [row]).crossings).toEqual([row]);
    expect(() => find(river(), [row, row])).toThrow(/overlapping/);
    expect(() => find(river(), [['missing', 'deck', 'north', 2]])).toThrow(
        /crossing/
    );
});
it('cuts only verified tunnel entrances, leaving ambiguous mouths intact', () => {
    const f = [
        road('in', [
            [-120, 0],
            [0, 0]
        ]),
        road(
            'underground',
            [
                [0, 0],
                [100, 0]
            ],
            { tunnel: 'yes', layer: '-1' }
        ),
        road('out', [
            [100, 0],
            [210, 0]
        ])
    ];
    const settings = find(f);
    expect(settings.tunnelIds).toEqual(['underground']);
    const s = getRoadStructures(world(f, settings));
    expect(s.portals).toHaveLength(2);
    expect(s.cuts.length).toBeGreaterThan(0);
    expect(s.elevation(f[0], -2, 0)).toBeLessThan(0);
    const extra = [
        ...f,
        road('branch', [
            [100, 0],
            [110, 20]
        ])
    ];
    expect(getRoadStructures(world(extra, find(extra))).cuts).toEqual([]);
});
it('indexes a lane in every traversed pack even with no intermediate source vertices', () => {
    const keys = new Set();
    lanePacks(
        [
            [-4050, -1],
            [4132, 15]
        ],
        2000,
        (x, z) => keys.add(Math.floor(x / 2000) + ',' + Math.floor(z / 2000))
    );
    expect([...keys]).toEqual([
        '-3,-1',
        '-2,-1',
        '-2,0',
        '-1,0',
        '0,0',
        '1,0',
        '2,0'
    ]);
});
it('shares road defaults and leaves replaced streets to their owner', () => {
    const f = river()[0],
        w = world([]);
    expect(roadWidth({})).toBe(5);
    expect(ROAD_BLEND_START).toBe(0.69);
    expect(roadKind(f, w)).toBe('road');
    w.quays = { replaced: new Set([f.id]) };
    expect(roadKind(f, w)).toBeUndefined();
});
