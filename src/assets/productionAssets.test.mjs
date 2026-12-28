import { it, expect, afterEach } from 'vitest';
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    rmSync,
    writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { MAX_MODEL_BYTES } from './modelFormat.js';
import {
    publishPublic,
    publishRegion
} from '../../scripts/scenery/productionAssets.mjs';

let temp;
afterEach(() => {
    if (temp) rmSync(temp, { recursive: true, force: true });
    temp = undefined;
});

it('publishes the same lossless model format for public and compact assets while retaining source credits', () => {
    temp = mkdtempSync(join(tmpdir(), 'open-skies-assets-'));
    const root = join(temp, 'public'),
        dist = join(temp, 'built');
    mkdirSync(join(root, 'audio'), { recursive: true });
    const bytes = readFileSync('public/scenery/shed.glb');
    writeFileSync(join(root, 'model.glb'), bytes);
    writeFileSync(join(root, 'audio/gunfire.wav'), 'source');
    writeFileSync(join(root, 'audio/cannon.wav'), 'active');
    writeFileSync(join(root, 'audio/README.md'), 'credits');
    publishPublic(root, dist);
    publishRegion('@shared', root, join(dist, 'shared'), ['model.glb']);
    expect(readdirSync(join(dist, 'audio')).sort()).toEqual([
        'README.md',
        'cannon.wav'
    ]);
    expect(readFileSync(join(dist, 'audio/README.md'), 'utf8')).toBe('credits');
    expect(readFileSync(join(root, 'audio/gunfire.wav'), 'utf8')).toBe(
        'source'
    );
    for (const dir of [dist, join(dist, 'shared')]) {
        expect(readdirSync(dir)).not.toContain('model.glb');
        expect(
            gunzipSync(readFileSync(join(dir, 'model.glb.gz'))).equals(bytes)
        ).toBe(true);
    }
});
it('fails the build before publishing a model too large for the loader', () => {
    temp = mkdtempSync(join(tmpdir(), 'open-skies-limit-'));
    const root = join(temp, 'public');
    mkdirSync(root);
    writeFileSync(join(root, 'huge.glb'), new Uint8Array(MAX_MODEL_BYTES + 1));
    expect(() => publishPublic(root, join(temp, 'dist'))).toThrow(
        'runtime size limit'
    );
});
