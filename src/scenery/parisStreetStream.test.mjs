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

it('keeps baked footpaths off the replacement Trocadéro terraces', async () => {
    const { createTrocadero } = await import('./trocadero.js');
    const trocadero = createTrocadero({ x: -2708, z: 846, yaw: 0.806 }, 28.37);
    const world = {
        minX: -25261.909225,
        minZ: -18924.4,
        width: 50523.81845,
        depth: 37848.8,
        height: () => 0,
        trocadero
    };
    vi.stubGlobal('fetch', async (url) =>
        url.endsWith('index.json')
            ? globalThis.Response.json(['14-16'])
            : new globalThis.Response(
                  await readFile(
                      new URL(
                          '../../public/paris-detail/streets/14-16.gz',
                          import.meta.url
                      )
                  )
              )
    );
    const stream = createParisStreetStream(world);
    try {
        await vi.waitFor(() => {
            stream.update({ x: -2570, y: 95, z: 980 }, 'high', 0.2);
            expect(stream.group.children.length).toBe(1);
        });
        let kept = 0,
            removed = 0;
        for (const cell of stream.group.children[0].children) {
            const {
                index,
                attributes: { position: p }
            } = cell.geometry;
            for (let i = 0; i < index.count; i += 3) {
                const a = index.getX(i),
                    b = index.getX(i + 1),
                    c = index.getX(i + 2);
                if (a === b && b === c) {
                    removed++;
                    continue;
                }
                const x =
                        cell.position.x +
                        (p.getX(a) + p.getX(b) + p.getX(c)) / 3,
                    z =
                        cell.position.z +
                        (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
                if (trocadero.height(x, z) !== undefined)
                    throw Error('Path crosses fountain');
                kept++;
            }
        }
        expect(kept).toBeGreaterThan(removed);
        expect(removed).toBeGreaterThan(0);
    } finally {
        stream.dispose();
        vi.unstubAllGlobals();
    }
});
