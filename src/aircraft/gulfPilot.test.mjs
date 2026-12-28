import { afterEach, expect, it, vi } from 'vitest';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadGulfPilot } from './gulfPilot.js';
import { createLaunchAircraft } from './launch.js';
import { updateMirage } from './mirage.js';
import { updateAirplaneCockpitVisibility } from './airplane.js';
import { parisPaint } from './parisJetPaint.js';
import { createPlaneState, syncPlaneMesh } from '../flight/physics.js';

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function assets() {
    // The local studio is ignored by git. Exercise the rig with small test
    // meshes, including a panel that needs to be cut at the hinge.
    const exterior = new T.Group();
    for (const name of ['Canard', 'Canopy', 'Delta', 'Fin']) {
        const panel = new T.Mesh(new T.BoxGeometry(15, 2, 1));
        panel.name = name;
        exterior.add(panel);
    }
    const mica = new T.Mesh(new T.BoxGeometry(3, 0.3, 0.3));
    const mounts = new T.Mesh();
    const points = Array.from({ length: 8 }, (_, i) => ({
        x: -1,
        y: 1,
        z: (i % 2 ? 1 : -1) * (2 + Math.floor(i / 2)),
        id: i + 1
    }));
    vi.stubGlobal(
        'fetch',
        vi.fn(async () => globalThis.Response.json(points))
    );
    const read = vi
        .spyOn(GLTFLoader.prototype, 'loadAsync')
        .mockImplementation(async (path) => {
            if (path.includes('/rafale/')) return { scene: exterior };
            return {
                scene: new T.Group().add(
                    path.endsWith('/mounts.glb') ? mounts : mica
                )
            };
        });
    return { mica, mounts, exterior, read };
}

it.each([true, false])(
    'keeps eight cosmetic props on the live B rig, compact=%s',
    async (compact) => {
        const { mica, read } = assets();
        const scene = new T.Scene();
        const rig = createLaunchAircraft('rafale');
        const { airplane } = rig;
        const planeState = createPlaneState('rafale');
        const flight = await loadGulfPilot(scene, airplane, compact);
        const profile = compact ? 'compact' : 'full';
        expect(
            read.mock.calls.map(([url]) => url.split('aircraft/provence/')[1]).sort()
        ).toEqual(
            [
                'rafale/b-' + profile + '.glb',
                'mica/mounts.glb',
                'mica/' + profile + '.glb'
            ].sort()
        );
        syncPlaneMesh({ ...rig, planeState });
        const first = airplane.getObjectByName('MICA 1').children[0];
        const last = airplane.getObjectByName('MICA 8').children[0];
        expect(first.geometry).toBe(mica.geometry);
        expect(last.material).toBe(mica.material);
        const taxi = flight.stats();
        expect(taxi).toMatchObject({
            livery: 'B',
            profile,
            stores: 8,
            storeDraws: 9,
            gearVisible: true
        });
        for (const wheel of taxi.wheelsM) expect(wheel).toBeCloseTo(0, 5);
        expect(taxi.storeClearanceM).toBeGreaterThan(1);
        planeState.pitchAngle = 0.1;
        syncPlaneMesh({ ...rig, planeState });
        const rotation = flight.stats();
        expect(rotation.wheelsM[0]).toBeGreaterThan(0.45);
        expect(Math.abs(rotation.wheelsM[1])).toBeLessThan(0.01);
        expect(rotation.storeClearanceM).toBeGreaterThan(1);
        updateMirage(
            airplane,
            {
                gearExtension: 0,
                rafale: { canard: 0.15, leftElevon: -0.2, rightElevon: 0.2 }
            },
            { stickPitch: 0, stickRoll: 0, stickRudder: 1 },
            0
        );
        updateAirplaneCockpitVisibility({ airplane, isCockpit: true });
        expect(flight.stats()).toMatchObject({
            gearVisible: false,
            wheelsM: [],
            canopyVisible: false,
            controlsRad: { canard: 0.15, left: -0.2, right: 0.2, rudder: 0.46 }
        });
        expect(first.parent.parent.parent).toBe(airplane);
        const free = vi.spyOn(mica.geometry, 'dispose');
        scene.userData.releaseLaunchModel();
        flight.dispose();
        expect(free).toHaveBeenCalledOnce();
        expect(airplane.getObjectByName('MICA 1')).toBeUndefined();
    }
);

it('falls back to grey without changing Paris paint or retaining orphaned props', async () => {
    const { exterior, mica } = assets();
    exterior.getObjectByName('Fin').removeFromParent();
    const free = vi.spyOn(mica.material, 'dispose');
    vi.spyOn(globalThis.console, 'warn').mockImplementation(() => {});
    const paris = createLaunchAircraft('rafale').airplane;
    const gulf = createLaunchAircraft('rafale').airplane;
    const paint = parisPaint(false, 'body');
    const color = paint.color.clone();
    const pilot = await loadGulfPilot(new T.Scene(), gulf, false);
    expect(pilot.stats()).toMatchObject({ livery: 'fallback', stores: 0 });
    expect(paris.getObjectByProperty('material', paint)).toBeDefined();
    expect(paint.color).toEqual(color);
    expect(gulf.getObjectByProperty('material', paint)).toBeUndefined();
    pilot.dispose();
    expect(free).toHaveBeenCalledOnce();
});

it('flies B clean if a mount or placement file is missing', async () => {
    const { mica, mounts } = assets();
    const free = [mica, mounts].map((m) => vi.spyOn(m.geometry, 'dispose'));
    vi.spyOn(globalThis.console, 'warn').mockImplementation(() => {});
    globalThis.fetch.mockResolvedValueOnce(globalThis.Response.json([]));
    const { airplane } = createLaunchAircraft('rafale');
    const pilot = await loadGulfPilot(new T.Scene(), airplane, true);
    expect(pilot.stats()).toMatchObject({
        livery: 'B',
        stores: 0,
        storeClearanceM: null
    });
    pilot.dispose();
    for (const dispose of free) expect(dispose).toHaveBeenCalledOnce();
});
