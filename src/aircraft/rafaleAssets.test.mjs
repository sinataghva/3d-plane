import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { MAX_MODEL_BYTES } from '../assets/modelFormat.js';

function inspect(path) {
    const file = readFileSync('public/aircraft/' + path + '.glb');
    expect(file.length).toBeLessThanOrEqual(MAX_MODEL_BYTES);
    expect(file.readUInt32LE(8)).toBe(file.length);
    const doc = JSON.parse(
        file.toString('utf8', 20, 20 + file.readUInt32LE(12))
    );
    const parts = doc.scenes[0].nodes.map((i) => doc.nodes[i]);
    const crew = parts.filter((n) => n.name.startsWith('Pilot'));
    for (const mesh of crew) expect(mesh.extras.joint).toBe('Cockpit');
    const names = crew.map((n) => n.name);
    expect(names).toEqual(
        expect.arrayContaining(['Pilot helmet', 'Pilot visor', 'Pilot harness'])
    );
    expect(
        parts.some((n) => /^(Helmet|Glove|Feather|Nozzle rib)/.test(n.name))
    ).toBe(false);
    for (const node of parts) {
        for (const p of doc.meshes[node.mesh].primitives) {
            expect(doc.materials[p.material]).toBeDefined();
            const count = doc.accessors[p.attributes.POSITION].count;
            expect(doc.accessors[p.attributes.NORMAL].count).toBe(count);
            expect(doc.accessors[p.indices].count % 3).toBe(0);
        }
    }
    return {
        names,
        rig: parts.map((n) => [
            n.name,
            doc.meshes[n.mesh].primitives.map(
                (p) => doc.accessors[p.indices].count
            )
        ])
    };
}

it('keeps the player crew on the canopy rig and the unit patches exclusive to Provence', () => {
    const full = inspect('provence/rafale/b-full');
    expect(inspect('provence/rafale/b-compact')).toEqual(full);
    const display = inspect('rafale');
    for (const badge of ['Pilot Provence', 'Pilot Mistral']) {
        expect(full.names).toContain(badge);
        expect(display.names).not.toContain(badge);
    }
});
