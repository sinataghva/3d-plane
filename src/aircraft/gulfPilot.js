import * as T from 'three';
import { loadModel } from '../assets/modelLoader.js';
import { groundLevel } from '../scenery/geography.js';
import { loadFleet } from './fleet.js';
import { disposeModel } from './modelResources.js';
import { parisPaint } from './parisJetPaint.js';

const studio = import.meta.env.BASE_URL + 'aircraft/provence/';

/** Replace the cached Paris paint on this procedural rig only.
 * @param {T.Object3D} airplane */
export function neutralGulfSkin(airplane) {
    airplane.name = 'Rafale C · Al Dhafra';
    const panels = new Set([
        parisPaint(false, 'body'),
        parisPaint(false, 'duct'),
        parisPaint(false, 'wing'),
        parisPaint(false, 'belly'),
        parisPaint(false, 'fin', -1),
        parisPaint(false, 'fin', 1)
    ]);
    const grey = new T.MeshStandardMaterial({
        color: 0x8e999f,
        roughness: 0.48,
        metalness: 0.14,
        side: T.DoubleSide
    });
    airplane.traverse((part) => {
        if (!(part instanceof T.Mesh)) return;
        // The procedural canard wraps Paris graphics and a coloured rim.
        if (Array.isArray(part.material)) {
            if (part.material.some((m) => panels.has(m))) part.material = grey;
        } else if (panels.has(part.material)) part.material = grey;
    });
}

/** @param {string} file */
async function read(file) {
    const { scene } = await loadModel(studio + file + '.glb');
    return scene;
}

/** @typedef {{id:number, x:number, y:number, z:number}} Station */
/** @returns {Promise<Station[]>} */
async function stations() {
    const response = await fetch(studio + 'mica/stations.json');
    if (!response.ok) throw Error('Missing Gulf loadout');
    const points = await response.json();
    if (
        !Array.isArray(points) ||
        points.length !== 8 ||
        points.some(
            (p, i) => p?.id !== i + 1 || ![p.x, p.y, p.z].every(Number.isFinite)
        )
    )
        throw Error('Invalid Gulf loadout');
    return points;
}

/** @param {string} profile */
async function loadStores(profile) {
    const [rails, source, layout] = await Promise.allSettled([
        read('mica/mounts'),
        read('mica/' + profile),
        stations()
    ]);
    if (
        rails.status === 'rejected' ||
        source.status === 'rejected' ||
        layout.status === 'rejected'
    ) {
        if (rails.status === 'fulfilled') disposeModel(rails.value);
        if (source.status === 'fulfilled') disposeModel(source.value);
        console.warn('Gulf mounts or props unavailable. Flying clean.');
        return null;
    }
    const group = new T.Group();
    group.name = 'MICA · cosmetic loadout';
    group.add(rails.value);
    // Keep distinct placements for the aircraft's reflection and wreckage
    // passes. Cloning the nodes shares geometry, material and texture storage.
    const props = layout.value.map(({ x, y, z, id }) => {
        const prop = source.value.clone();
        prop.name = 'MICA ' + id;
        prop.position.set(x, y, z);
        group.add(prop);
        return prop;
    });
    let draws = 0;
    group.traverse((part) => {
        if (!(part instanceof T.Mesh)) return;
        part.castShadow = part.receiveShadow = true;
        if (part.material.map) part.material.map.anisotropy = 4;
        draws++;
    });
    return { group, props, draws, stations: layout.value };
}

/** Vertical gap to local terrain at the centre of the part's footprint.
 * Use exact wheel vertices and conservative transformed boxes for the props.
 * @param {T.Object3D} part @param {boolean} precise */
function clearance(part, precise) {
    const box = new T.Box3().setFromObject(part, precise);
    const { x, z } = box.getCenter(new T.Vector3());
    // groundLevel includes the half-metre aircraft datum.
    return box.min.y + 0.5 - groundLevel(x, z);
}

/** @param {T.Scene} scene @param {T.Object3D} airplane @param {boolean} smallTextures */
export async function loadGulfPilot(scene, airplane, smallTextures) {
    const profile = smallTextures ? 'compact' : 'full';
    // Preserve the standard Rafale binding while keeping its Paris cache
    // separate. The rig must be bound before adding anything to the root.
    const [detach, loadout] = await Promise.all([
        loadFleet(scene, [['rafale', [airplane]]], smallTextures, {
            async acquire() {
                const model = await read('rafale/b-' + profile);
                if (
                    ['Canopy', 'Canard', 'Delta', 'Fin'].some(
                        (name) => !model.getObjectByName(name)
                    )
                ) {
                    disposeModel(model);
                    throw Error('Invalid Gulf exterior');
                }
                return { model, release: () => disposeModel(model) };
            }
        }),
        loadStores(profile)
    ]);
    const loaded = Boolean(scene.userData.models.rafale?.[0]);
    if (loaded) airplane.name = 'Rafale C · Tête de Furie';
    else neutralGulfSkin(airplane);
    // The cosmetic rails fit the Blender wing only.
    let stores = loaded ? loadout : null;
    if (stores) airplane.add(stores.group);
    else if (loadout) disposeModel(loadout.group);
    const parts = airplane.userData.jetParts;
    function dispose() {
        if (stores) {
            stores.group.removeFromParent();
            disposeModel(stores.group);
            stores = null;
        }
        detach();
    }
    scene.userData.releaseLaunchModel = dispose;
    return {
        dispose,
        stations: stores?.stations,
        stores,
        stats() {
            airplane.updateWorldMatrix(true, true);
            const props = stores?.props ?? [];
            return {
                livery: loaded ? 'B' : 'fallback',
                profile,
                stores: props.length,
                storeDraws: stores?.draws ?? 0,
                gearVisible: parts.gear.visible,
                wheelsM: parts.gear.visible
                    ? parts.gearLegs.map((/** @type {T.Object3D} */ leg) =>
                          clearance(leg, true)
                      )
                    : [],
                storeClearanceM: props.length
                    ? Math.min(...props.map((p) => clearance(p, false)))
                    : null,
                canopyVisible: parts.canopy.visible,
                controlsRad: {
                    canard: parts.canards[0].rotation.z,
                    left: parts.elevons[0].rotation.z,
                    right: parts.elevons[1].rotation.z,
                    rudder: parts.rudder.userData.deflection ?? 0
                }
            };
        }
    };
}
