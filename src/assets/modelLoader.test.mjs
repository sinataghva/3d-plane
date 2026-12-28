import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { ReadableStream } from 'node:stream/web';
import { URL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { loadModel, readModel } from './modelLoader.js';

const model = readFileSync(
    new URL('../../public/scenery/shed.glb', import.meta.url)
);
afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
});

it('loads a local production model from gzip with its original scene graph', async () => {
    vi.stubEnv('PROD', true);
    const get = vi.fn(async () => new globalThis.Response(gzipSync(model)));
    vi.stubGlobal('fetch', get);
    const { scene } = await loadModel('/3d-plane/scenery/shed.glb');
    expect(get).toHaveBeenCalledWith('/3d-plane/scenery/shed.glb.gz');
    expect(scene.getObjectByName('roof1').isMesh).toBe(true);
});

it('handles browser-decoded model responses split within the GLB header', async () => {
    const body = new ReadableStream({
        start(controller) {
            controller.enqueue(model.subarray(0, 3));
            controller.enqueue(model.subarray(3, 10));
            controller.enqueue(model.subarray(10));
            controller.close();
        }
    });
    const data = await readModel(
        new globalThis.Response(body, {
            headers: { 'Content-Encoding': 'gzip' }
        })
    );
    expect(Buffer.from(data).equals(model)).toBe(true);
});

it('rejects missing, oversized, truncated and overlong models before parsing', async () => {
    const read = (data) => readModel(new globalThis.Response(gzipSync(data)));
    const header = Buffer.from(model.subarray(0, 12));
    header.writeUInt32LE(0xffffffff, 8);
    await expect(
        readModel(new globalThis.Response(null, { status: 404 }))
    ).rejects.toThrow('Missing model');
    await expect(read(header)).rejects.toThrow('Invalid model header');
    await expect(read(model.subarray(0, 3))).rejects.toThrow('Truncated model');
    await expect(read(model.subarray(0, 50))).rejects.toThrow(
        'Truncated model'
    );
    header.writeUInt32LE(20, 8);
    await expect(
        read(Buffer.concat([header, model.subarray(12, 21)]))
    ).rejects.toThrow('Excess model bytes');
});
