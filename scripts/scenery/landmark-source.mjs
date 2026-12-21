import { tabiatSection } from '../../src/scenery/tabiatBridge.js';
import { Buffer } from 'node:buffer';
// Feed the same local silhouettes to Blender that the flight and collision
// models use. No images or geographic downloads are needed.
import fs from 'node:fs';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { landmarkGeometry } from '../../src/scenery/tehranLandmarks.js';
import { createAzadiStadiumGeometry } from '../../src/scenery/azadiStadium.js';
import { azadiCrownContour } from '../../src/scenery/azadiTower.js';
import {
    createParisLandmarks,
    PARIS_LANDMARKS
} from '../../src/scenery/parisLandmarks.js';
const out = 'note/graphics-migration/refresh/reference/';
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(
    out + 'deck.json',
    JSON.stringify(
        Array.from({ length: 81 }, (_, i) => {
            const x = i * 3.5 - 140;
            return { x, ...tabiatSection(x) };
        })
    )
);
fs.writeFileSync(out + 'crown.json', JSON.stringify(azadiCrownContour()));
for (const id of [
    'azadi',
    'stadium',
    'milad',
    'tabiat',
    'eiffel',
    'triomphe',
    'sacre',
    'notre',
    'pyramid'
]) {
    const site = PARIS_LANDMARKS.find((o) => o.id === id);
    const g = site
        ? createParisLandmarks({
              parisSites: [site],
              parisGates: [],
              height: () => 0
          }).children[0].geometry
        : landmarkGeometry(id);
    pack(id + '.bin', g);
}
// Keep the full procedural bowl as the original in the comparison.
pack('stadium.shell', createAzadiStadiumGeometry({ seating: false }));

function pack(file, g) {
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    const z = mergeVertices(g, 0.00001);
    const { position: p, color: c } = z.attributes;
    // Normalized and half-float attributes must be decoded before packing.
    const rgb = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
        rgb[i * 3] = c.getX(i);
        rgb[i * 3 + 1] = c.getY(i);
        rgb[i * 3 + 2] = c.getZ(i);
    }
    const buffer = Buffer.concat([
        Buffer.from(new Uint32Array([p.count, z.index.count]).buffer),
        Buffer.from(p.array.buffer),
        Buffer.from(rgb.buffer),
        Buffer.from(Uint32Array.from(z.index.array).buffer)
    ]);
    fs.writeFileSync(out + file, buffer);
}
