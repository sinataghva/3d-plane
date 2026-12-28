import { createCanvas } from '@napi-rs/canvas';
import { expect, it } from 'vitest';
import { traceSea } from './closeMapStyle.js';

it('fills clipped sea edges without a seam at fractional detail scales', () => {
    for (const scale of [1 / 9, 1 / 3, 1, 1 / 13.7]) {
        const ctx = createCanvas(32, 32).getContext('2d');
        ctx.fillStyle = '#4b8d9b';
        for (const x of [-4096, 0])
            for (const z of [-4096, 0]) {
                ctx.beginPath();
                traceSea(
                    ctx,
                    [
                        [x, z],
                        [x + 4096, z],
                        [x + 4096, z + 4096],
                        [x, z + 4096],
                        [x, z]
                    ],
                    scale,
                    -14.5 / scale,
                    -12.6 / scale
                );
                ctx.fill('evenodd');
            }
        const rgba = ctx.getImageData(0, 0, 32, 32).data;
        expect(rgba.every((v, i) => i % 4 !== 3 || v === 255)).toBe(true);
    }
});
