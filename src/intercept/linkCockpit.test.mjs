import { Buffer } from 'node:buffer';
import { createCanvas } from '@napi-rs/canvas';
import { afterEach, expect, it, vi } from 'vitest';
import {
    displaySurface,
    missionDisplays
} from '../aircraft/cockpitDisplays.js';
import { createLinkCockpit } from './linkCockpit.js';

afterEach(() => vi.unstubAllGlobals());

it.each(['standard', 'high'])(
    'isolates the two mission displays on the %s atlas',
    (tier) => {
        const canvas = createCanvas(1, 1);
        vi.stubGlobal('document', {
            createElement: () => canvas,
            getElementById: () => null
        });
        vi.stubGlobal('HTMLCanvasElement', canvas.constructor);
        vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
        const mesh = { userData: { surface: 'Panels', tiles: 'NAV,MAP,PFD' } };
        const draw = displaySurface(mesh, tier);
        const plane = {
            position: { x: 150000, y: 3400, z: -135000 },
            aircraft: 'rafale',
            yawAngle: Math.PI / 2,
            speed: 2.4,
            thrust: 1,
            pitchAngle: 0,
            rollAngle: 0
        };
        const game = { time: 2, lock: 'idle', targetId: null, shots: [] };
        const track = {
            id: 1,
            x: plane.position.x + 50000,
            z: plane.position.z - 90000,
            heading: 175,
            speed: 200,
            age: 0,
            local: false,
            engaged: false
        };
        const picture = {
            sensors: [],
            sectors: [],
            tracks: [track],
            selected: 1,
            aims: [
                {
                    id: 2,
                    distance: 70000,
                    radar: true,
                    azimuth: 12,
                    elevation: 0
                }
            ],
            state: game,
            range: 160000
        };
        const ctx = canvas.getContext('2d');
        const paint = vi.spyOn(ctx, 'fillText');
        let t = 0;
        const frame = (flight = plane) => {
            draw(flight, null, (t += 100), 0);
            const w = canvas.width / 6;
            return [0, 1, 2].map((i) =>
                Buffer.from(ctx.getImageData(i * w, 0, w, w).data)
            );
        };
        const paris = frame();
        const cycle = vi.fn();
        const dispose = createLinkCockpit(plane, picture, {}, cycle);
        const tools = missionDisplays.get(plane);
        expect(tools.tap('MAP')).toBe(false);
        expect(tools.tap('NAV')).toBe(true);
        expect(cycle).toHaveBeenCalledTimes(1);
        const live = frame();
        expect(live[0].equals(paris[0])).toBe(false);
        expect(live[1].equals(paris[1])).toBe(false);
        expect(live[2].equals(paris[2])).toBe(true);
        expect(
            paint.mock.calls.some(([label]) => label === 'S01 175° 720 KM/H')
        ).toBe(true);
        picture.range = 20000;
        const zoom = frame();
        expect(zoom[0].equals(live[0])).toBe(false);
        expect(zoom[1].equals(live[1])).toBe(true);
        track.engaged = true;
        const pending = frame();
        expect(pending[1].equals(live[1])).toBe(false);
        track.age = 2.5;
        const stale = frame();
        expect(stale[1].equals(pending[1])).toBe(false);
        expect(
            paint.mock.calls.some(([label]) => label === 'S01 LOST 2s')
        ).toBe(true);
        // A live off-screen selection gives a directional cue. Once stale,
        // moving the hidden report between edges cannot reveal a bearing.
        track.x = plane.position.x + 300000;
        const lostEast = frame()[1];
        track.x = plane.position.x - 300000;
        expect(frame()[1].equals(lostEast)).toBe(true);
        track.age = 0;
        const west = frame()[1];
        track.x = plane.position.x + 300000;
        expect(frame()[1].equals(west)).toBe(false);
        expect(
            frame({ ...plane }).every((tile, i) => tile.equals(paris[i]))
        ).toBe(true);
        dispose();
        expect(missionDisplays.has(plane)).toBe(false);
        expect(frame().every((tile, i) => tile.equals(paris[i]))).toBe(true);
        mesh.material.map.dispose();
        mesh.material.dispose();
    }
);
