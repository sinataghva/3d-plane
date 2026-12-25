import { cityPath } from '../scenery/cityStream.js';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { aircraftCapabilities } from './capabilities.js';
import { disposeModel } from './modelResources.js';
import { splitSurface } from './hingedSurface.js';

const asset = import.meta.env.BASE_URL + 'aircraft/';
/** @param {T.Object3D} root @param {T.Group} model */
function rigRafale(root, model) {
    const parts = root.userData.jetParts;
    const moving = [
        ...parts.canards,
        ...parts.elevons,
        parts.rudder,
        parts.canopy
    ];
    // GLB uses the same +X-forward coordinates as the gear and plume sockets.
    const skins =
        /** @type {T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]} */ ([]);
    model.traverse((o) => {
        if (o instanceof T.Mesh) skins.push(o);
    });
    if (
        !skins.length ||
        skins.some(
            (o) =>
                !o.geometry.attributes.position ||
                (/^(Delta|Fin\d*$)/.test(o.name) &&
                    !o.geometry.attributes.normal)
        )
    )
        throw Error('Invalid Rafale exterior');
    for (const p of moving) p.clear();
    for (const child of [...root.children])
        if (![parts.gear, parts.flame, ...moving].includes(child))
            root.remove(child);
    root.add(model, parts.rudder);
    /** @type {T.BufferGeometry[]} */
    const cuts = [];
    /** @type {T.Mesh[]} */
    const attached = [];
    for (const o of skins) {
        o.castShadow = o.receiveShadow = !o.material.transparent;
        if (o.material.map) o.material.map.anisotropy = 4;
        o.geometry.computeBoundingBox();
        const side =
            (o.geometry.boundingBox?.getCenter(new T.Vector3()).z ?? 0) < 0
                ? 0
                : 1;
        if (/^Canard/.test(o.name)) {
            const h = parts.canards[side];
            h.add(o);
            o.position.sub(h.position);
        } else if (/^(Delta|Fin\d*$)/.test(o.name)) {
            const fin = o.name.startsWith('Fin'),
                h = fin ? parts.rudder : parts.elevons[side];
            // splitSurface consumes its input. Keep the library source intact.
            const [fixed, flap] = splitSurface(
                o.geometry.clone(),
                h,
                fin ? -0.54 : 0
            );
            cuts.push(fixed, flap);
            o.geometry = fixed;
            const panel = new T.Mesh(flap, o.material);
            panel.position.sub(h.position);
            panel.castShadow = panel.receiveShadow = true;
            h.add(panel);
            attached.push(panel);
        } else if (
            /^(Canopy|Bow|Helmet|Pilot|Sun_visor|Oxygen|Headset|Headrest|Harness|Upper_arm|Seat|Tub|HUD|Sill|Cockpit|Coaming)/.test(
                o.name
            )
        )
            parts.canopy.add(o);
    }
    return {
        count: model.children.length,
        detach() {
            model.removeFromParent();
            for (const mesh of skins) mesh.removeFromParent();
            for (const mesh of attached) mesh.removeFromParent();
            for (const geometry of cuts) geometry.dispose();
        }
    };
}
/** Bind each Blender mesh in aircraft space. Resolve every joint before
 * removing any procedural surfaces, so an outdated file leaves the rig intact.
 * @param {T.Object3D} root @param {T.Group} model @param {string} name */
function bindAirframe(root, model, name) {
    const data = root.userData;
    /** @type {Map<string,T.Object3D>} */
    const joints = new Map();
    const parts = data.jetParts;
    const cabin = new T.Group();
    cabin.name = 'Cockpit';
    joints.set('Cockpit', parts?.canopy ?? cabin);
    if (parts) {
        if (parts.rudder) joints.set('Rudder', parts.rudder);
        joints.set('Elevon -1', parts.elevons[0]);
        joints.set('Elevon 1', parts.elevons[1]);
    }
    if (name === 'robin') {
        joints.set('Propeller', data.propeller);
        for (const [key, obj] of Object.entries(data.controlSurfaces))
            joints.set(key, obj);
    }
    for (const obj of root.children) {
        if (obj.userData.f5Control) joints.set(obj.name, obj);
        if (obj.userData.engineJoint) joints.set(obj.userData.engineJoint, obj);
    }
    const panels =
        /** @type {T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]} */ ([]);
    model.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        const { joint, airframe } = o.userData;
        if (airframe !== name || (joint !== 'Hull' && !joints.get(joint)))
            throw Error('Incompatible aircraft joint ' + joint);
        panels.push(o);
    });
    if (!panels.length) throw Error('Empty airframe');
    const used = new Set(panels.map((o) => o.userData.joint));
    for (const [key, joint] of joints) {
        if (!used.has(key)) {
            if (key === 'Cockpit' && joint === cabin) continue;
            throw Error('Missing aircraft joint ' + key);
        }
    }
    for (const obj of [...root.children])
        if (obj.userData.originalSkin) root.remove(obj);
    if (name === 'atlas' && root instanceof T.Mesh) {
        root.material = new T.MeshBasicMaterial({ visible: false });
        model.rotation.y = -Math.PI / 2;
    }
    for (const joint of joints.values()) {
        joint.clear();
        if (joint instanceof T.Mesh)
            joint.material = new T.MeshBasicMaterial({ visible: false });
    }
    if (used.has('Cockpit') && !parts) {
        root.add(cabin);
        if (name === 'robin') {
            cabin.visible = data.glazing.visible;
            data.glazing = cabin;
            // Keep the live gauges inside the narrower DR400 instrument hood.
            if (data.instrumentPanel) data.instrumentPanel.scale.z = 0.84;
            delete data.pilot;
        }
    }
    root.add(model);
    if (name === 'mirage' && parts?.flame) {
        // The GLB petals extend 0.02 nozzle radii aft of the rim in
        // build.py. Keep the procedural rig at its own, shorter nozzle.
        parts.flame.position.set(-6.547 - 0.02 * 0.647, 1.54, 0);
    }
    for (const o of panels) {
        const joint = o.userData.joint;
        if (joint === 'Propeller') {
            o.material = data.bladeMaterial;
            // These blades fade into the spinning disc and don't write depth.
            // Paint them after the distant transparent cloud layers.
            if (data.propDisc) o.renderOrder = data.propDisc.renderOrder;
        }
        o.castShadow = o.receiveShadow = !o.material.transparent;
        if (o.material.transparent) o.material.depthWrite = false;
        if (o.material.map) o.material.map.anisotropy = 4;
        if (joint !== 'Hull') joints.get(joint)?.attach(o);
    }
    return {
        count: panels.length,
        detach() {
            model.removeFromParent();
            // The movable panels have been reparented to the live hinges.
            for (const panel of panels) panel.removeFromParent();
            if (name === 'robin') data.bladeMaterial.dispose();
        }
    };
}
// Resize before the first upload. The environment also determines the size
// of both floating-point reflection targets created by Three.js.
/** @param {T.Texture} texture @param {number} limit */
function fitTexture(texture, limit) {
    const source = texture.image;
    if (!source || source.width <= limit) return;
    const canvas = document.createElement('canvas');
    canvas.width = limit;
    canvas.height = Math.round((source.height * limit) / source.width);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    texture.image = canvas;
    texture.needsUpdate = true;
    source.close?.();
}

// Keep livery colours intact. Only give mapped paint a fine satin finish.
// Unmapped detail, cockpit instruments and the light sources retain their authored response.
/** @param {T.Group} model @param {boolean} compact */
function finish(model, compact) {
    const done = new Set();
    model.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        const m = o.material;
        if (!(m instanceof T.MeshStandardMaterial) || done.has(m)) return;
        done.add(m);
        if (compact)
            for (const value of Object.values(m))
                if (value instanceof T.Texture) fitTexture(value, 1536);
        if (m.map) m.map.anisotropy = 4;
        if (/Glass|Hood|glazing/.test(m.name)) {
            m.roughness = 0.12;
            m.metalness = 0.22;
            m.envMapIntensity = 1.38;
        } else if (
            /Steel|Nickel|Titanium|Blade|Burnt|nozzle|Machined/i.test(m.name)
        ) {
            m.roughness = 0.36;
            m.metalness = 0.82;
        } else if (/Tyre|Seal|rubber/i.test(m.name)) {
            m.metalness = 0;
            m.roughness = 0.9;
        } else if (m.map && !m.transparent) {
            m.roughness = 0.42;
            m.metalness = 0.085;
            m.envMapIntensity = 1.18;
        }
    });
}

/** One source per type for both the flight rig and parked copies. A pending
 * request is shared too. Users must detach their copies before releasing.
 * @param {boolean} compact */
export function aircraftLibrary(compact) {
    const loader = new GLTFLoader();
    /** @type {Map<string,{promise:Promise<T.Group>,refs:number}>} */
    const sources = new Map();
    return {
        /** @param {string} name */
        async acquire(name) {
            let entry = sources.get(name);
            if (!entry) {
                const path = compact && name === 'rafale' ? cityPath : asset;
                const promise = loader
                    .loadAsync(path + name + '.glb')
                    .then(({ scene }) => {
                        try {
                            finish(scene, compact);
                            return scene;
                        } catch (error) {
                            disposeModel(scene);
                            throw error;
                        }
                    });
                entry = { promise, refs: 0 };
                sources.set(name, entry);
            }
            const held = entry;
            held.refs++;
            let live = true;
            try {
                const model = await held.promise;
                return {
                    model,
                    release() {
                        if (!live) return;
                        live = false;
                        if (--held.refs === 0) {
                            sources.delete(name);
                            disposeModel(model);
                        }
                    }
                };
            } catch (err) {
                if (sources.get(name) === held) sources.delete(name);
                throw err;
            }
        }
    };
}
/** @typedef {ReturnType<typeof aircraftLibrary>} AircraftLibrary */

/** @param {T.Scene} scene @param {[string,T.Object3D[]][]} fleet */
export async function loadFleet(
    scene,
    fleet,
    compact = false,
    library = aircraftLibrary(compact)
) {
    const stats = (scene.userData.models =
        /** @type {Record<string,number[]>} */ ({}));
    /** @type {(() => void)[]} */
    const leases = [];
    await Promise.all(
        fleet.map(async ([name, roots]) => {
            try {
                const { model, release } = await library.acquire(name);
                /** @type {(() => void)[]} */
                const detach = [];
                try {
                    stats[name] = roots.map((root) => {
                        const rig =
                            name === 'rafale'
                                ? rigRafale(root, model.clone())
                                : bindAirframe(root, model.clone(), name);
                        detach.push(rig.detach);
                        return rig.count;
                    });
                } finally {
                    if (!detach.length) release();
                    else
                        leases.push(() => {
                            for (const remove of detach) remove();
                            release();
                        });
                }
            } catch (error) {
                console.warn('Retaining original ' + name, error);
            }
        })
    );
    return () => {
        for (const release of leases) release();
        leases.length = 0;
    };
}

/** Only the launch model blocks startup. Parked and display users share
 * the library but hold separate leases driven by projected size.
 * @param {T.Scene} scene @param {string} id @param {T.Object3D} root @param {AircraftLibrary} library */
export async function loadLaunchModel(scene, id, root, library) {
    const { model } = aircraftCapabilities(id);
    scene.userData.releaseLaunchModel = await loadFleet(
        scene,
        [[model, [root]]],
        false,
        library
    );
}
/** @param {T.Scene} scene */
export async function lightHangar(scene, compact = false) {
    try {
        const sky = await new T.TextureLoader().loadAsync(
            compact ? cityPath + 'day.png' : asset + 'day.webp'
        );
        if (compact) fitTexture(sky, 1024);
        sky.colorSpace = T.SRGBColorSpace;
        sky.mapping = T.EquirectangularReflectionMapping;
        scene.environment = sky;
    } catch (error) {
        console.warn('Environment unavailable', error);
    }
}
