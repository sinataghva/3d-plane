import process from 'node:process';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { loadImage } from '@napi-rs/canvas';

const rings = (encoded) =>
    encoded.map((row) => {
        const points = [];
        for (let i = 0; i < row.length; i += 2)
            points.push([row[i] / 10, row[i + 1] / 10]);
        return points;
    });

// Layer selection is a build option. Never ship duplicate candidate packs.
export const layers = new Set(
    (process.env.TEHRAN_LAYERS ?? 'buildings,land,roofs,sports,terrain').split(
        ','
    )
);
export function assembleTehran(data, life, root = 'data/tehran/') {
    const read = (name) =>
        JSON.parse(gunzipSync(readFileSync(root + name + '.gz')));
    if (layers.has('buildings')) {
        const input = read('buildings');
        const pilot = layers.has('pilot');
        const includes = ([x, z]) =>
            !pilot || (x >= -9195 && x <= -1655 && z >= -4857.5 && z <= 287.5);
        for (const f of data.features) {
            const row = input.replace[f.id];
            if (row && includes(f.points[0]))
                [f.points, ...f.holes] = rings(row);
        }
        for (const [key, row, known, type] of input.add) {
            const [points, ...holes] = rings(row);
            if (!includes(points[0])) continue;
            const id = 'o' + key;
            if (known) life.fixed.push(id);
            const feature = {
                id: id + '-0',
                kind: 'building',
                name: '',
                line: false,
                points,
                holes,
                height: known || 8
            };
            if (type) feature.buildingType = type;
            data.features.push(feature);
        }
        for (const [key, cell] of Object.entries(read('tree-cells'))) {
            const [i, j] = key.split(',').map(Number);
            if (includes([i * 400 + 200, j * 400 + 200]))
                life.trees[key] = cell;
        }
    }
    if (layers.has('sports')) {
        data.sports = JSON.parse(readFileSync(root + 'sports.json'));
        const standIds = new Set(data.sports.flatMap((v) => v.ids));
        data.features = data.features.filter((f) => !standIds.has(f.id));
        for (const v of data.sports) {
            const c = Math.cos(v.angle),
                s = Math.sin(v.angle);
            for (const [i, p] of (v.pitch?.ground ?? []).entries()) {
                const [points, ...holes] = p.map((r) =>
                    r.map(([a, b]) => [
                        v.x + a * c + b * s,
                        v.z + b * c - a * s
                    ])
                );
                data.features.push({
                    kind: 'grass',
                    id: 'pitch-' + v.id + '-' + i,
                    landUse: 'pitch',
                    line: false,
                    points,
                    holes,
                    name: ''
                });
            }
        }
    }
    if (layers.has('roofs')) {
        const tints = read('roofs');
        for (const f of data.features)
            if (f.kind === 'building' && tints[f.id] && !f.palace && !f.aeroway)
                f.roofTint = tints[f.id];
    }
}
export async function tehranSurface(root = 'data/tehran/') {
    if (layers.has('land')) return loadImage(root + 'land.png');
}
