import { focalPixels } from './projectedDetail.js';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const sizes = new Map(
    Object.entries({
        azadi: 60,
        stadium: 300,
        milad: 435,
        tabiat: 270,
        eiffel: 330,
        triomphe: 50,
        sacre: 85,
        notre: 128,
        pyramid: 36
    })
);

/** @param {T.Scene} scene @param {T.PerspectiveCamera} camera
 * @param {HTMLCanvasElement} canvas @param {boolean} range
 * @param {[string,T.Object3D[]][]} fleet */
export async function loadScenery(scene, camera, canvas, range, fleet) {
    const loader = new GLTFLoader();
    const resources = new Set();
    /** @param {string} key */
    async function read(key) {
        try {
            const { scene: asset } = await loader.loadAsync(
                import.meta.env.BASE_URL + 'scenery/' + key + '.glb'
            );
            asset.traverse((o) => {
                if (!(o instanceof T.Mesh)) return;
                resources.add(o.geometry);
                resources.add(o.material);
                o.castShadow = o.receiveShadow = true;
                o.material.side = T.DoubleSide;
                o.material.shadowSide = T.BackSide;
            });
            return asset;
        } catch (error) {
            console.warn('Using procedural scenery for ' + key, error);
            return null;
        }
    }
    const props = (scene.userData.rangeAssets = Object.create(null));
    const tasks = range
        ? ['shed', 'rubble', 'armor', 'wreck'].map(async (key) => {
              props[key] = await read(key);
          })
        : [];
    /** @type {((pixels:number)=>void)[]} */
    const changes = [];
    const position = new T.Vector3(),
        eye = new T.Vector3();
    /** @param {T.Object3D} root @param {number} size @param {number} threshold @param {(far:boolean)=>void} swap */
    function watch(root, size, threshold, swap) {
        let far = false;
        changes.push((pixels) => {
            const d = root.getWorldPosition(position).distanceTo(eye);
            if (size * pixels < d * threshold * (far ? 1.24 : 1) !== far) {
                far = !far;
                swap(far);
            }
        });
    }
    scene.traverse((mesh) => {
        const key = mesh.userData.landmark,
            size = sizes.get(key);
        if (!size || !(mesh instanceof T.Mesh)) return;
        tasks.push(
            (async () => {
                const [hi, lo] = await Promise.all([
                    read(key),
                    read(key + '-far')
                ]);
                const near = hi?.getObjectByName('base'),
                    far = lo?.getObjectByName('base');
                if (!(near instanceof T.Mesh && far instanceof T.Mesh)) return;
                mesh.geometry.dispose();
                mesh.geometry = near.geometry;
                mesh.material = near.material;
                watch(mesh, size, 86, (distant) => {
                    mesh.geometry = distant ? far.geometry : near.geometry;
                });
            })()
        );
    });
    for (const [key, roots] of fleet.slice(1)) {
        tasks.push(
            (async () => {
                const fallback = await read(key + '-far');
                if (!fallback) return;
                for (const root of roots) {
                    const low = fallback.clone();
                    if (key === 'atlas') low.rotation.y = -Math.PI / 2;
                    low.visible = false;
                    root.add(low);
                    const panels = /** @type {T.Mesh[]} */ ([]);
                    root.traverse((o) => {
                        if (o instanceof T.Mesh && o.userData.airframe === key)
                            panels.push(o);
                    });
                    if (!panels.length) continue;
                    watch(root, key === 'atlas' ? 42 : 14, 52, (far) => {
                        low.visible = far;
                        for (const mesh of panels) mesh.visible = !far;
                    });
                }
            })()
        );
    }
    await Promise.all(tasks);
    scene.userData.prepareDetails = () => {
        camera.getWorldPosition(eye);
        const pixels = focalPixels(camera, canvas);
        for (const update of changes) update(pixels);
    };
    scene.userData.releaseDetails = () => {
        for (const r of resources) r.dispose();
    };
}
