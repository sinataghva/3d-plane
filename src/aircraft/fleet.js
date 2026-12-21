import { cityPath } from '../scenery/cityStream.js';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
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
    for (const p of moving) p.clear();
    for (const child of [...root.children])
        if (![parts.gear, parts.flame, ...moving].includes(child))
            root.remove(child);
    root.add(model, parts.rudder);
    // GLB uses the same +X-forward coordinates as the gear and plume sockets.
    const skins =
        /** @type {T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]} */ ([]);
    model.traverse((o) => {
        if (o instanceof T.Mesh) skins.push(o);
    });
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
            const [fixed, flap] = splitSurface(o.geometry, h, fin ? -0.54 : 0);
            o.geometry = fixed;
            const panel = new T.Mesh(flap, o.material);
            panel.position.sub(h.position);
            panel.castShadow = panel.receiveShadow = true;
            h.add(panel);
        } else if (
            /^(Canopy|Bow|Helmet|Pilot|Sun_visor|Oxygen|Headset|Headrest|Harness|Upper_arm|Seat|Tub|HUD|Sill|Cockpit|Coaming)/.test(
                o.name
            )
        )
            parts.canopy.add(o);
    }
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
    return panels.length;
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

/** @param {T.Scene} scene @param {[string,T.Object3D[]][]} fleet */
export async function loadFleet(scene, fleet, compact = false) {
    const loader = new GLTFLoader();
    const stats = (scene.userData.models =
        /** @type {Record<string,number[]>} */ ({}));
    await Promise.all(
        fleet.map(async ([name, roots]) => {
            try {
                const { scene: model } = await loader.loadAsync(
                    (compact && name === 'rafale' ? cityPath : asset) +
                        name +
                        '.glb'
                );
                if (compact)
                    model.traverse((mesh) => {
                        if (!(mesh instanceof T.Mesh)) return;
                        for (const value of Object.values(mesh.material))
                            if (value instanceof T.Texture)
                                fitTexture(value, 1536);
                    });
                stats[name] = roots.map((root) => {
                    if (name === 'rafale') {
                        rigRafale(root, model);
                        return model.children.length;
                    }
                    return bindAirframe(root, model.clone(), name);
                });
            } catch (error) {
                console.warn('Retaining original ' + name, error);
            }
        })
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
