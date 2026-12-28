import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createExhibitAirliner } from '../aircraft/exhibitAirliners.js';
import {
    museumLauncher,
    museumCanadair,
    boardingStair
} from '../aircraft/museumExhibits.js';
import { createShowC17, createShowFighter } from '../aircraft/showVisitors.js';
import { parkingOrigin } from '../aircraft/parkingOrigin.js';
import { visitorLane } from './showApron.js';
import { clipToTerrain, createRenderedHeight } from './groundDetail.js';

// Museum centres and nose bearings clockwise from north. Registered aircraft
// follow their OSM outlines; the Canadair uses the cached IGN orthophoto epoch.
const museum = /** @type {const} */ ([
    { type: 'jumbo', x: 8005.1, z: -8653.8, bearing: 164, radius: 36 },
    { type: 'super', x: 7990.0, z: -8767.8, bearing: 203, radius: 41 },
    { type: 'ariane1', x: 7978, z: -8589, bearing: 0, radius: 4 },
    { type: 'ariane5', x: 7978, z: -8632, bearing: 118, radius: 6 },
    { type: 'mercure', x: 8035.8, z: -8715, bearing: 96, radius: 18 },
    { type: 'canadair', x: 7984, z: -8721, bearing: 111, radius: 15 }
]);
const visitors = /** @type {const} */ ([
    { type: 'f35', x: 8041, z: -8910, bearing: 157, radius: 10 },
    { type: 'f15', x: 8070, z: -8902, bearing: 154, radius: 12 },
    { type: 'c17', x: 8056, z: -8956, bearing: 335, radius: 34 },
    { type: 'falcon', x: 8114, z: -8919, bearing: 195, radius: 17 }
]);
/** @param {(typeof museum)[number]['type'] | (typeof visitors)[number]['type']} type */
function exhibitModel(type) {
    switch (type) {
        case 'ariane1':
        case 'ariane5':
            return museumLauncher(type === 'ariane5');
        case 'canadair':
            return museumCanadair();
        case 'f35':
        case 'f15':
            return createShowFighter(type);
        case 'c17':
            return createShowC17();
        default:
            return createExhibitAirliner(type);
    }
}
/** The tarmac is missing from the regional apron layer. Trace its perimeter
 * from the cached ortho and drape its bays on the same triangles as the ground.
 * @param {import('./geography.js').Geography} world @param {(x:number,z:number)=>number} height @param {number[][]} corners @param {string} name @param {number} offset @param {THREE.Vector3} origin */
function displayPavement(world, height, corners, name, offset, origin) {
    const tris = THREE.ShapeUtils.triangulateShape(
        corners.map(([x, z]) => new THREE.Vector2(x, z)),
        []
    );
    const v = [],
        uv = [],
        colors = [];
    for (const tri of tris) {
        const poly = clipToTerrain(
            tri.map((i) => corners[i]),
            world
        );
        for (const [x, z] of poly) {
            v.push(
                x - origin.x,
                height(x, z) + offset - origin.y,
                z - origin.z
            );
            // Keep the paving pattern aligned across both aprons.
            uv.push((x * 0.87 - z * 0.49) / 14, (x * 0.49 + z * 0.87) / 14);
            colors.push(0.49, 0.49, 0.45);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const c = canvas.getContext('2d');
    if (!c) throw new Error('Canvas 2D context unavailable');
    c.fillStyle = '#edede8';
    c.fillRect(0, 0, 256, 256);
    for (const [x, y, t] of [
        [0, 0, '#e1e2dd'],
        [128, 0, '#e9e9e4'],
        [0, 128, '#e4e6e2']
    ]) {
        c.fillStyle = String(t);
        c.fillRect(Number(x), Number(y), 128, 128);
    }
    c.strokeStyle = '#c2c5c1';
    c.lineWidth = 1.3;
    for (const t of [0, 128]) {
        c.beginPath();
        c.moveTo(t, 0);
        c.lineTo(t, 256);
        c.moveTo(0, t);
        c.lineTo(256, t);
        c.stroke();
    }
    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const m = new THREE.Mesh(
        g,
        new THREE.MeshLambertMaterial({
            map,
            side: THREE.DoubleSide,
            vertexColors: true,
            polygonOffset: true,
            polygonOffsetFactor: -1
        })
    );
    m.position.copy(origin);
    m.name = name;
    m.receiveShadow = true;
    return m;
}
// A subtle contact patch keeps tires legible on graphics presets with shadows off.
function contactMaterial() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    const ink = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
    ink.addColorStop(0, 'rgba(39,44,47,.34)');
    ink.addColorStop(0.58, 'rgba(39,44,47,.17)');
    ink.addColorStop(1, 'rgba(39,44,47,0)');
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
    });
}
/** @param {import('./geography.js').Geography} world */
export function createBourgetExhibits(world) {
    const group = new THREE.Group(),
        height = createRenderedHeight(world);
    group.name = 'Le Bourget · museum and exhibition apron';
    const exhibits = [...museum, ...visitors];
    const origin = parkingOrigin(exhibits, height);
    const museumCorners = [
        [7930, -8545],
        [7894, -8580],
        [7840, -8617],
        [7946, -8847],
        [7968.6, -8893.5],
        [8111.9, -8814.8],
        [8082, -8758],
        [8045, -8705],
        [8030, -8674],
        [8050, -8656],
        [8020, -8604],
        [7990, -8568]
    ];
    group.add(
        displayPavement(
            world,
            height,
            museumCorners,
            'Museum display tarmac',
            0.18,
            origin
        )
    );
    const apron = world.data.features.find((f) => f.id === 'w219449394-0');
    if (apron)
        group.add(
            displayPavement(
                world,
                height,
                apron.points.slice(0, -1),
                'Salon visiting aircraft apron',
                0.24,
                origin
            )
        );
    /** @type {{model: THREE.Object3D, detail: THREE.Object3D, range: number}[]} */
    const fineDetails = [];
    const spots = [],
        contactPatches = [];
    for (const p of exhibits) {
        const isMuseum = museum.some((entry) => entry.type === p.type);
        const model = exhibitModel(p.type);
        const yaw = Math.PI - (p.bearing * Math.PI) / 180;
        model.rotation.y = yaw;
        model.position.set(
            p.x,
            height(p.x, p.z) + (isMuseum ? 0.21 : 0.27),
            p.z
        );
        group.add(model);
        const patchGeometry = new THREE.PlaneGeometry(
            p.radius * 0.98,
            p.radius * 1.86,
            3,
            6
        )
            .rotateX(-Math.PI / 2)
            .rotateY(yaw);
        const vertices = patchGeometry.getAttribute('position');
        for (let i = 0; i < vertices.count; i++)
            vertices.setY(
                i,
                height(p.x + vertices.getX(i), p.z + vertices.getZ(i)) -
                    height(p.x, p.z) +
                    0.018
            );
        contactPatches.push(
            patchGeometry.translate(
                model.position.x - origin.x,
                model.position.y - origin.y,
                model.position.z - origin.z
            )
        );
        if (p.type === 'jumbo') {
            const stair = boardingStair(5.1);
            stair.rotation.y = Math.PI / 2;
            stair.position.set(-3.65, 0, 20);
            model.add(stair);
        }
        if (p.type === 'falcon') {
            const stair = boardingStair(1.63);
            stair.rotation.y = Math.PI / 2;
            stair.position.set(-1.45, 0, 6.6);
            model.add(stair);
        }
        if (p.type === 'c17') {
            const lane = visitorLane();
            lane.position.set(-2, 0, -24);
            model.add(lane);
        }
        // The exterior remains visible across the airfield. At these distances
        // small lettering, the queue and stairs are only a few screen pixels.
        for (const detail of model.children) {
            const range =
                detail.name === 'Passenger boarding stair'
                    ? 850
                    : detail.name === 'Apron visitor queue'
                      ? 340
                      : 480;
            fineDetails.push({ model, detail, range });
        }
        spots.push({
            x: p.x,
            z: p.z,
            yaw,
            radius: p.radius,
            apron: isMuseum ? 'museum' : 'w219449394-0'
        });
    }
    const shadows = new THREE.Mesh(
        mergeGeometries(contactPatches),
        contactMaterial()
    );
    for (const patch of contactPatches) patch.dispose();
    shadows.position.copy(origin);
    group.add(shadows);
    return {
        group,
        spots,
        /** @param {THREE.Vector3} position */
        update(position) {
            group.visible =
                Math.hypot(position.x - 8050, position.z + 8770) < 12000;
            if (!group.visible) return;
            for (const { model, detail, range } of fineDetails)
                detail.visible =
                    model.position.distanceToSquared(position) < range * range;
        }
    };
}
