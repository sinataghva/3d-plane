// Keep the same Rafale flight model in Paris and Al Dhafra. Only the Gulf
// assignment installs the Provence exterior, apron and interception game.
import { departurePose, departureStart } from './departure.js';
import { createGulfParking, gulfApronStart } from '../aircraft/gulfParking.js';
import { loadGulfPilot, neutralGulfSkin } from '../aircraft/gulfPilot.js';

/**
 * @param {import('../scenery/geography.js').Geography} world
 * @param {import('three').Scene} scene
 * @param {import('three').PerspectiveCamera} camera
 * @param {HTMLCanvasElement} canvas
 * @param {import('three').Object3D} airplane
 * @param {import('../flight/physics.js').PlaneState} state
 * @param {URLSearchParams} options
 * @param {boolean} draft
 */
export async function createProvence(
    world,
    scene,
    camera,
    canvas,
    airplane,
    state,
    options,
    draft
) {
    state.taxiSteering = true;
    const review = import.meta.env.DEV && draft;
    const study = options.get('intercept') ?? '';
    const rehearsal =
        import.meta.env.DEV &&
        options.get('automation') === '1' &&
        ['homing', 'rack'].includes(study);
    const requested = review || rehearsal ? study : 'endless';
    const mode = [
        'radar',
        'visual',
        'lock',
        'homing',
        'rack',
        'impact',
        'single',
        'wave',
        'endless'
    ].includes(requested)
        ? /** @type {import('./types').Mode} */ (requested)
        : null;
    const apron = !!mode || options.get('start') === 'apron';
    /** @type {Awaited<ReturnType<typeof import('./mission.js').createMission>>|undefined} */
    let combat;
    // Stand heights need the streamed departure surface, not the overview.
    const queue = mode === 'endless';
    await world.elevationStream?.prepare(
        queue
            ? [
                  departurePose(world, -210),
                  departurePose(world, 350),
                  world.spawn
              ]
            : [world.spawn]
    );
    // Retain the verified apron height for retry even after its tiles have
    // been evicted. The normal terrain gate waits for the return pages.
    const start = queue ? departureStart(world) : gulfApronStart(world);
    const parking = createGulfParking(world, camera, scene, canvas);
    /** @type {Awaited<ReturnType<typeof loadGulfPilot>>|undefined} */
    let pilot;
    /** @type {Awaited<ReturnType<typeof import('../aircraft/gulfFlyby.js').createGulfFlyby>>|undefined} */
    let flyby;
    /** @typedef {{subject:'pilot'|'row'|number,range:number,angle:number,elevation:number,height?:number}} View */
    /** @type {View|null} */
    let view = null;
    const eye = camera.position.clone();
    const target = eye.clone();
    const anchors = parking.stats().stands;
    const api = {
        stats: () => ({
            pilot: pilot?.stats(),
            parking: parking.stats(),
            flyby: flyby?.stats()
        }),
        /** @param {View|null} next */
        inspect(next) {
            view = next;
        },
        /** @param {number} seconds */
        seek(seconds) {
            flyby?.seek(seconds);
        },
        /** @param {boolean} playing */
        play(playing) {
            flyby?.play(playing);
        }
    };
    if (options.get('automation') === '1')
        Object.assign(window, { provence: api });
    return {
        parking,
        get combat() {
            return combat;
        },
        intercept: !!mode,
        reset() {
            if (!apron) return;
            const { x, y, z, yaw } = start;
            Object.assign(state.position, { x, y, z });
            state.yawAngle = yaw;
            if (mode && !['single', 'wave', 'endless'].includes(mode)) {
                const { x, z } = world.spawn;
                Object.assign(state.position, {
                    x,
                    z,
                    y: world.height(x, z) + 400
                });
                Object.assign(state, {
                    yawAngle: Math.PI / 2,
                    pitchAngle: 0,
                    rollAngle: 0,
                    speed: 122 / 60,
                    isAirborne: true,
                    gearDown: false,
                    gearExtension: 0,
                    enginePower: 0.15,
                    thrust: 0.15
                });
                delete state.attitude;
                delete state.rafale;
            }
            combat?.reset();
        },
        /** @param {boolean} compact */
        async load(compact, models = true) {
            if (models) pilot = await loadGulfPilot(scene, airplane, compact);
            else neutralGulfSkin(airplane);
            if (mode) {
                const { createMission } = await import('./mission.js');
                combat = await createMission(
                    world,
                    scene,
                    camera,
                    canvas,
                    airplane,
                    state,
                    mode,
                    options,
                    pilot?.stations
                );
                parking.patrol(combat.friends, pilot?.stores);
            } else if (
                import.meta.env.DEV &&
                review &&
                options.get('flyby') === '1' &&
                options.get('automation') === '1'
            ) {
                const { createGulfFlyby } =
                    await import('../aircraft/gulfFlyby.js');
                flyby = await createGulfFlyby(scene, camera, canvas, state);
            }
        },
        /** @param {number} delta */
        update(delta) {
            if (flyby) return flyby.update(delta);
            if (!view) return;
            const { angle, elevation, subject, range, height = 1.65 } = view;
            const a = (angle * Math.PI) / 180,
                b = (elevation * Math.PI) / 180;
            const jet =
                combat && typeof subject === 'number'
                    ? combat.friends.find(
                          (actor) => actor.id === 'P' + (subject + 1)
                      )
                    : undefined;
            const p =
                subject === 'pilot'
                    ? null
                    : (jet ?? anchors[subject === 'row' ? 2 : subject]);
            if (p) target.set(p.x, p.y + height - (jet ? 1.6 : 0), p.z);
            else target.copy(airplane.position).y += height;
            const yaw = p?.yaw ?? state.yawAngle;
            eye.set(
                Math.cos(a - yaw) * Math.cos(b),
                Math.sin(b),
                Math.sin(a - yaw) * Math.cos(b)
            );
            camera.position.copy(target).addScaledVector(eye, range);
            camera.up.set(0, 1, 0);
            camera.lookAt(target);
            camera.updateMatrixWorld(true);
        },
        dispose() {
            if (Reflect.get(window, 'provence') === api)
                Reflect.deleteProperty(window, 'provence');
            combat?.dispose();
            parking.dispose();
            flyby?.dispose();
            // The scenery library releases the pilot lease with releaseDetails.
        }
    };
}
