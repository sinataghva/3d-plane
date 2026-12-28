import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createCanvas } from '@napi-rs/canvas';
import { SHORE_SIDE, SHORE_BYTES } from '../../../src/scenery/shoreMask.js';
import { referenceFrame } from '../../../src/scenery/referenceFrame.js';

export function sources(base) {
    const read = (name) =>
        JSON.parse(readFileSync(base + '/' + name + '.json', 'utf8'));
    const index = read('vectors/index'),
        grid = { ...read('terrain/grid'), shore: true };
    for (const k of ['columns', 'rows', 'minX', 'minZ', 'origin'])
        if (JSON.stringify(index[k]) !== JSON.stringify(grid[k]))
            throw Error('Mismatched ' + k);
    const { minX, minZ, columns, rows, origin, bounds } = index;
    const { cell } = index;
    const frame = referenceFrame(origin);
    const places = index.places.map(({ name, kind, lat, lon }, id) => {
        const { x, z } = frame.local(lat, lon);
        return { id, name, kind, point: [x, z] };
    });
    const dem = read('terrain/elevation');
    const draft = read('../region-drafts/wide/current/map');
    const previous = referenceFrame(draft.origin);
    function project(ring) {
        return ring.map(([x, z]) => {
            const { latitude, longitude } = previous.geographic({ x, z });
            const p = frame.local(latitude, longitude);
            return [Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10];
        });
    }
    const features = draft.features
        .filter(
            (f) =>
                ['airfield', 'runway', 'taxiway'].includes(f.kind) &&
                Math.abs(f.points[0][0]) < 8000 &&
                Math.abs(f.points[0][1]) < 8000
        )
        .map((f) => ({
            ...f,
            points: project(f.points),
            holes: f.holes.map(project)
        }));
    const region = {
        features,
        airfield: 'OMAM',
        origin,
        bounds,
        landscape: 'arid',
        regionalSites: true,
        places,
        credits: index.credit,
        license: 'ODbL-1.0',
        timestamp: index.sources[0].timestamp
    };
    const departure = { icao: 'OMAM', runwayRef: '13R/31L', reverse: false };
    const input = {
        icao: 'OMAM',
        departure,
        grid: { bounds, origin, size: dem.size, zoom: 10 }
    };
    const state = (i, j) => index.states[j]?.[i];
    function raw(i, j) {
        if (!'LMS'.includes(state(i, j))) throw Error('Unknown surface');
        if (index.present[j][i] === '1')
            return JSON.parse(
                gunzipSync(
                    readFileSync(base + '/vectors/' + i + '-' + j + '.json.gz')
                )
            );
        if (state(i, j) === 'M') throw Error('Missing shoreline');
        return { water: [], buildings: [], cover: [], roads: [] };
    }
    function readCell(i, j, includeBuildings) {
        const x = minX + cell * i,
            z = minZ + cell * j;
        const data = raw(i, j);
        const list = [];
        function ring(points, line = false) {
            const r = [];
            for (let k = 0; k < points.length; k += 2)
                r.push([
                    Math.round((points[k] + x) * 10) / 10,
                    Math.round((points[k + 1] + z) * 10) / 10
                ]);
            if (!line) r.push(r[0]);
            return r;
        }
        const prefix = 'g' + (j * columns + i) + '-';
        function polygon(kind, [exterior, ...rest], height) {
            const f = {
                id: prefix + list.length,
                name: '',
                kind,
                line: false,
                points: ring(exterior),
                holes: rest.map((h) => ring(h))
            };
            if (height) f.height = height;
            if (kind === 'water') f.waterType = 'sea';
            list.push(f);
        }
        if (state(i, j) === 'S')
            polygon('water', [[0, 0, cell, 0, cell, cell, 0, cell]]);
        else for (const poly of data.water) polygon('water', poly);
        for (const [kind, poly] of data.cover) polygon(kind, poly);
        for (const [width, points] of data.roads)
            list.push({
                id: prefix + list.length,
                name: '',
                kind: 'road',
                line: true,
                width,
                class:
                    {
                        13: 'motorway',
                        11: 'trunk',
                        10: 'primary',
                        8: 'secondary',
                        7: 'tertiary'
                    }[width] ?? 'residential',
                points: ring(points, true),
                holes: []
            });
        if (includeBuildings)
            for (const [height, poly] of data.buildings)
                polygon('building', poly, height);
        return list;
    }
    const surface = createCanvas(SHORE_SIDE, SHORE_SIDE),
        ctx = surface.getContext('2d');
    function shoreline(i, j) {
        const kind = state(i, j);
        if (kind === 'L' || kind === 'S')
            return Uint8Array.of(Number(kind === 'S'));
        const { water } = raw(i, j);
        if (!water.length) throw Error('Missing mixed cell');
        ctx.clearRect(0, 0, SHORE_SIDE, SHORE_SIDE);
        const factor = SHORE_SIDE / cell;
        for (const poly of water) {
            ctx.beginPath();
            for (const r of poly) {
                ctx.moveTo(r[0] * factor, r[1] * factor);
                for (let k = 2; k < r.length; k += 2)
                    ctx.lineTo(r[k] * factor, r[k + 1] * factor);
                ctx.closePath();
            }
            ctx.fill('evenodd');
        }
        const { data } = ctx.getImageData(0, 0, SHORE_SIDE, SHORE_SIDE);
        const mask = new Uint8Array(SHORE_BYTES);
        for (let k = 0; k < SHORE_SIDE ** 2; k++)
            if (data[k * 4 + 3] >= 128) mask[k >> 3] |= 1 << (k & 7);
        return mask;
    }
    return {
        index,
        grid,
        region,
        input,
        dem,
        state,
        raw,
        readCell,
        shoreline,
        columns,
        rows
    };
}
