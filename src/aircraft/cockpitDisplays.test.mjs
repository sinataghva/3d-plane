import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { afterEach, expect, it, vi } from 'vitest';
import { displaySurface, missionDisplays } from './cockpitDisplays.js';

afterEach(() => vi.unstubAllGlobals());

it.each(['standard', 'ultra'])(
    'keeps one static Rafale card on the %s label atlas and updates on flight change',
    (tier) => {
        const glb = readFileSync('public/cockpits/rafale.glb');
        const { nodes } = JSON.parse(
            glb.toString('utf8', 20, 20 + glb.readUInt32LE(12))
        );
        const userData = nodes.find((o) => o.name === 'Markings').extras;
        const canvas = createCanvas(1, 1);
        vi.stubGlobal('document', { createElement: () => canvas });
        const mesh = { userData };
        const draw = displaySurface(mesh, tier);
        const paint = vi.spyOn(canvas.getContext('2d'), 'fillText');
        const texture = mesh.material.map;
        const paris = {},
            gulf = {};
        missionDisplays.set(gulf, {});
        const frame = (state, time) => {
            paint.mockClear();
            draw(state, null, time, 0);
            return paint.mock.calls.map(([label]) => label);
        };
        expect(frame(paris, 0)).toContain('Le Bourget');
        const version = texture.version;
        expect(frame(paris, 120)).toEqual([]);
        expect(texture.version).toBe(version);
        const words = frame(gulf, 121);
        expect(words).toEqual(
            expect.arrayContaining([
                ...userData.tiles.split(','),
                'Provence Six',
                'Al Dhafra',
                '31 L',
                'P6'
            ])
        );
        expect(words).not.toContain('Le Bourget');
        expect(frame(gulf, 300)).toEqual([]);
        expect(frame(paris, 301)).not.toContain('P6');
        expect(texture.repeat.toArray()).toEqual([2, 16 / 6]);
        missionDisplays.delete(gulf);
        texture.dispose();
        mesh.material.dispose();
    }
);
