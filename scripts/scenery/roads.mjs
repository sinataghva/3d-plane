// Resolve short water crossings against the complete source graph. The client
// receives only the chosen IDs, never a partial graph to infer topology from.
const active = (tag) => tag && tag !== 'no';
const key = (p) => p.join(',');
const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const classes = new Set([
    'primary',
    'secondary',
    'tertiary',
    'unclassified',
    'residential'
]);

function intersects(a, b, c, d) {
    const side = (u, v, p) =>
        (v[0] - u[0]) * (p[1] - u[1]) - (v[1] - u[1]) * (p[0] - u[0]);
    return (
        side(a, b, c) * side(a, b, d) <= 0 &&
        side(c, d, a) * side(c, d, b) <= 0 &&
        a.every(
            (v, i) =>
                Math.max(v, b[i]) >= Math.min(c[i], d[i]) &&
                Math.min(v, b[i]) <= Math.max(c[i], d[i])
        )
    );
}

export function resolveCrossings(features, overrides, height, profiles) {
    const roads = features.filter(
        (f) => f.kind === 'road' && f.line && f.points.length >= 2
    );
    const byId = new Map(roads.map((f) => [f.id, f]));
    const owners = new Set(),
        crossings = [],
        skipped = {};
    const accept = (row) => {
        crossings.push(row);
        for (const id of row.slice(0, 3)) owners.add(id);
    };
    for (const row of overrides) {
        if (
            !Array.isArray(row) ||
            row.length !== 4 ||
            row.slice(0, 3).some((id) => owners.has(id)) ||
            !profiles(byId, row, height).length
        )
            throw Error(
                'Invalid or overlapping reviewed crossing ' +
                    JSON.stringify(row)
            );
        accept(row);
    }
    const candidates = roads.filter(
        (f) => f.bridge === 'yes' && !owners.has(f.id) && classes.has(f.class)
    );
    // Only index segments in cells containing a candidate. Include junctions
    // inside ways, so a through road cannot be mistaken for a free bank.
    const cells = new Map(),
        nodes = new Map();
    const cell = (v) => Math.floor(v / 128);
    for (const f of candidates)
        for (const [x, z] of f.points) cells.set(cell(x) + ',' + cell(z), []);
    for (const f of features) {
        const water = f.kind === 'waterway' || f.kind === 'water';
        if (!water && f.kind !== 'road' && f.kind !== 'rail') continue;
        if (f.kind === 'road')
            for (const p of f.points) {
                const k = key(p);
                if (!nodes.has(k)) nodes.set(k, []);
                nodes.get(k).push(f);
            }
        for (let i = 1; i < f.points.length; i++) {
            const a = f.points[i - 1],
                b = f.points[i];
            for (
                let x = cell(Math.min(a[0], b[0]));
                x <= cell(Math.max(a[0], b[0]));
                x++
            )
                for (
                    let z = cell(Math.min(a[1], b[1]));
                    z <= cell(Math.max(a[1], b[1]));
                    z++
                )
                    cells.get(x + ',' + z)?.push({ a, b, f, water });
        }
    }
    function bank(deck, end, other) {
        const adjacent = nodes.get(key(end)).filter((f) => f !== deck);
        if (adjacent.length !== 1) return;
        const f = adjacent[0];
        if (
            owners.has(f.id) ||
            active(f.bridge) ||
            active(f.covered) ||
            active(f.tunnel) ||
            f.class !== deck.class ||
            f.width !== deck.width ||
            f.junction ||
            Number(f.layer || 0) !== 0
        )
            return;
        const pts =
            key(f.points[0]) === key(end) ? f.points : [...f.points].reverse();
        if (key(pts[0]) !== key(end)) return;
        const next = pts[1];
        const dot =
            (end[0] - other[0]) * (next[0] - end[0]) +
            (end[1] - other[1]) * (next[1] - end[1]);
        if (dot < 0.85 * length(end, other) * length(end, next)) return;
        let s = 0;
        for (let i = 1; i < pts.length; i++) {
            s += length(pts[i - 1], pts[i]);
            if (s >= 65) return f;
            if (nodes.get(key(pts[i])).length !== 1) return;
        }
    }
    function resolve(deck) {
        const [a, b] = deck.points;
        if (
            deck.points.length !== 2 ||
            length(a, b) < 8 ||
            length(a, b) > 55 ||
            ![0, 1].includes(Number(deck.layer || 0)) ||
            !(deck.width >= 4 && deck.width <= 12) ||
            active(deck.tunnel) ||
            active(deck.covered)
        )
            return 'unsupported span';
        const start = bank(deck, a, b),
            end = bank(deck, b, a);
        if (!start || !end || start === end) return 'ambiguous approaches';
        let water = false;
        for (
            let x = cell(Math.min(a[0], b[0]));
            x <= cell(Math.max(a[0], b[0]));
            x++
        )
            for (
                let z = cell(Math.min(a[1], b[1]));
                z <= cell(Math.max(a[1], b[1]));
                z++
            )
                for (const seg of cells.get(x + ',' + z) ?? []) {
                    if (
                        seg.f === deck ||
                        (seg.f === start &&
                            [seg.a, seg.b].some((p) => key(p) === key(a))) ||
                        (seg.f === end &&
                            [seg.a, seg.b].some((p) => key(p) === key(b))) ||
                        !intersects(a, b, seg.a, seg.b)
                    )
                        continue;
                    if (!seg.water) return 'other transport below';
                    if (!active(seg.f.tunnel) && !active(seg.f.covered))
                        water = true;
                }
        if (!water) return 'no mapped water crossing';
        const row = [start.id, deck.id, end.id, 2.2];
        const parts = profiles(byId, row, height);
        if (!parts.length) return 'unsupported geometry';
        for (const p of parts)
            for (let i = 1; i < p.samples.length; i++) {
                const [x, y, z] = p.samples[i],
                    [u, h, v] = p.samples[i - 1];
                if (y === height(x, z) && h === height(u, v)) continue;
                if (Math.abs(y - h) >= 0.08 * Math.hypot(x - u, z - v))
                    return 'steep approach';
            }
        const span = parts[1];
        for (const [i, [x, y, z]] of span.samples.entries()) {
            const [dx, dz] = span.joins[i];
            for (const sign of [-1, 1])
                if (
                    y -
                        0.65 -
                        height(
                            x + (sign * dx * deck.width) / 2,
                            z + (sign * dz * deck.width) / 2
                        ) <
                    1.5
                )
                    return 'insufficient clearance';
        }
        accept(row);
    }
    for (const deck of candidates) {
        const reason = resolve(deck);
        if (reason) (skipped[reason] ??= []).push(deck.id);
    }
    // A portal cut needs two isolated, aligned banks and an explicit
    // underground road. An incomplete way or a junction stays uncut.
    const tunnelIds = [];
    for (const f of roads) {
        if (f.tunnel !== 'yes' || !classes.has(f.class)) continue;
        const a = f.points[0],
            b = f.points.at(-1);
        const first = bank(f, a, f.points[1]),
            last = bank(f, b, f.points.at(-2));
        if (
            Number(f.layer) === -1 &&
            !active(f.bridge) &&
            !active(f.covered) &&
            first &&
            last &&
            first !== last &&
            length(a, b) > 80 &&
            f.width >= 4 &&
            f.width <= 12 &&
            f.points.slice(1, -1).every((p) => nodes.get(key(p)).length === 1)
        ) {
            tunnelIds.push(f.id);
            owners.add(first.id);
            owners.add(last.id);
        } else (skipped['unverified portal'] ??= []).push(f.id);
    }
    return { crossings, skipped, tunnelIds };
}

// A straight lane can cross several packs without any intermediate nodes.
// Visit both sides of each grid intersection in travel order.
export function lanePacks(points, size, visit) {
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
            b = points[i],
            ts = [0, 1];
        for (let axis = 0; axis < 2; axis++) {
            const start = a[axis],
                end = b[axis];
            for (
                let edge = (Math.floor(Math.min(start, end) / size) + 1) * size;
                edge < Math.max(start, end);
                edge += size
            )
                ts.push((edge - start) / (end - start));
        }
        ts.sort((x, y) => x - y);
        visit(...a);
        for (let j = 1; j < ts.length; j++) {
            const t = (ts[j - 1] + ts[j]) / 2;
            visit(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
        }
        visit(...b);
    }
}
