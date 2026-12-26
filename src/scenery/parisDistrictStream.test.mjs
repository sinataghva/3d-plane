import { expect, it, vi } from 'vitest';
import { parisDistrictStream } from './parisDistrictStream.js';
import { pageStats } from './pageScheduler.js';

it('shares a Paris district request, retries failed packs and cancels abandoned transfers', async () => {
    const postMessage = vi.fn(),
        terminate = vi.fn();
    vi.stubGlobal(
        'Worker',
        class {
            postMessage = postMessage;
            terminate = terminate;
        }
    );
    let signal,
        time = 0;
    vi.spyOn(globalThis.performance, 'now').mockImplementation(() => time);
    const read = vi
        .fn()
        .mockResolvedValueOnce(new globalThis.Response(null, { status: 503 }))
        .mockImplementationOnce((url, options) => {
            signal = options.signal;
            return new Promise((resolve, reject) =>
                signal.addEventListener('abort', () => reject(signal.reason))
            );
        })
        .mockResolvedValueOnce(new globalThis.Response(new Uint8Array([5])));
    vi.stubGlobal('fetch', read);
    const world = {
        minX: 0,
        minZ: 0,
        width: 32000,
        depth: 32000,
        height: () => 0
    };
    const material = {
        userData: {
            buildingClock: { value: 0 },
            regionDetailRange: { value: 1000 }
        }
    };
    const district = parisDistrictStream(
        world,
        new Set(),
        new Float32Array(0),
        material
    );
    const update = (x) => district.update({ x, z: 10 }, new Set(['0-0']), 700);
    try {
        update(50);
        await expect(district.bytesFor('0-0')).rejects.toThrow(
            'Missing local buildings'
        );
        update(50);
        expect(read).toHaveBeenCalledTimes(1);
        time += 2600;
        update(50);
        expect(read).toHaveBeenCalledTimes(2);
        update(20000);
        expect(signal.aborted).toBe(true);
        await vi.waitFor(() => expect(pageStats().pageActive).toBe(0));
        update(50);
        await vi.waitFor(() => expect(postMessage).toHaveBeenCalledTimes(2));
        expect(read).toHaveBeenCalledTimes(3);
    } finally {
        district.dispose();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    }
    expect(terminate).toHaveBeenCalledOnce();
});
