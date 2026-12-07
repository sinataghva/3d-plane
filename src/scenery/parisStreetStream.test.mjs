import { URL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { createParisStreetStream } from './parisStreetStream.js';

it('loads local street packs on approach, evicts them on departure and reloads them on return', async () => {
    const requested = [];
    vi.stubGlobal('fetch', async (url) => {
        const name = url.split('/').at(-1);
        requested.push(name);
        return new globalThis.Response(
            await readFile(
                new URL(
                    '../../public/paris-detail/streets/' + name,
                    import.meta.url
                )
            )
        );
    });
    const sx = 1580,
        sz = 1180;
    const world = {
        minX: -16 * sx,
        minZ: -16 * sz,
        width: 32 * sx,
        depth: 32 * sz,
        height: () => 0
    };
    const stream = createParisStreetStream(world);
    const focus = { x: 1325, y: 80, z: -1952 };
    const update = () => stream.update(focus, 'balanced', 0.2);
    try {
        await vi.waitFor(() => {
            update();
            expect(stream.group.children.length).toBeGreaterThan(0);
        });
        expect(requested).toContain('16-14.gz');
        expect(requested.length).toBeLessThan(12);
        const first = stream.group.children[0].children[0].geometry;
        const disposed = vi.fn();
        first.addEventListener('dispose', disposed);
        focus.y = 2500;
        update();
        expect(disposed).toHaveBeenCalledOnce();
        expect(stream.group.children).toHaveLength(0);
        focus.x = -7850;
        focus.z = -435;
        focus.y = 80;
        await vi.waitFor(() => {
            update();
            expect(stream.group.children.length).toBeGreaterThan(0);
        });
        expect(requested).toContain('11-15.gz');
        focus.x = 1325;
        focus.z = -1952;
        await vi.waitFor(() => {
            update();
            expect(requested.filter((n) => n === '16-14.gz').length).toBe(2);
            expect(stream.group.children.length).toBeGreaterThan(0);
        });
    } finally {
        stream.dispose();
        vi.unstubAllGlobals();
    }
});
