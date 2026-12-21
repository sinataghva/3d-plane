import { landmarkBase } from './landmarkAssets.js';
import {
    createTabiatGeometry,
    tabiatContains,
    tabiatSection
} from './tabiatBridge.js';
import { sitesFor } from './regionalSites.js';
import { STADIUM_YAW } from './stadiumFrame.js';
import { createStadiumLandscape } from './stadiumLandscape.js';
import { createStadiumApproaches } from './stadiumExterior.js';
import { createStadiumDecorations } from './stadiumDecorations.js';
import {
    createAzadiStadiumGeometry,
    stadiumContains,
    STADIUM_SOURCES
} from './azadiStadium.js';
import {
    createMiladTowerGeometry,
    miladContains,
    miladBaseHeight,
    MILAD_REPLACED_SOURCES
} from './miladTower.js';
import { azadiContains, createAzadiTowerGeometry } from './azadiTower.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createUniversitySetting } from './universitySetting.js';
import { createAzadiSquare } from './azadiSquare.js';

// Positions: retained OSM footprints where present; supplemental monument
// coordinates and architectural references are documented in data/tehran/README.md.
export const TEHRAN_LANDMARKS = [
    {
        id: 'azadi',
        name: 'Azadi Tower',
        lat: 35.69974,
        lon: 51.33803,
        height: 45,
        width: 24,
        depth: 63
    },
    {
        id: 'milad',
        name: 'Milad Tower',
        lat: 35.74484,
        lon: 51.3753,
        height: 435,
        width: 24,
        depth: 24
    },
    {
        id: 'golestan',
        name: 'Golestan Palace',
        source: 'w312398800-0',
        lat: 35.68044,
        lon: 51.42062,
        height: 15,
        width: 130,
        depth: 27
    },
    {
        id: 'tabiat',
        name: 'Tabiat Bridge',
        source: 'r6695059-0',
        lat: 35.7542,
        lon: 51.4205,
        height: 42,
        width: 280,
        depth: 94
    },
    {
        id: 'saadabad',
        name: 'Saadabad · White Palace',
        source: 'w375114161-0',
        lat: 35.81354,
        lon: 51.42413,
        height: 16,
        width: 53,
        depth: 55
    },
    {
        id: 'niavaran',
        name: 'Niavaran Palace',
        source: 'w330356348-0',
        lat: 35.81173,
        lon: 51.47322,
        height: 14,
        width: 65,
        depth: 82
    },
    {
        id: 'university',
        name: 'Tehran University Gate',
        lat: 35.7012,
        lon: 51.3958,
        height: 11.5,
        width: 36,
        depth: 8
    },
    {
        id: 'stadium',
        name: 'Azadi Stadium',
        source: 'r1640944-0',
        lat: 35.72454,
        lon: 51.27552,
        height: 40,
        width: 241,
        depth: 275
    }
];

/** @type {WeakMap<object, (typeof TEHRAN_LANDMARKS[number] & {x:number,z:number})[]>} */
const placements = new WeakMap();
/** @param {import('./geography.js').GeoData} data */
export function tehranLandmarks(data) {
    if (!data.airfield?.includes('OIII')) return [];
    const cached = placements.get(data);
    if (cached) return cached;
    const result = TEHRAN_LANDMARKS.map((landmark) => {
        const feature = data.features.find((f) => f.id === landmark.source);
        const points = feature?.points.slice(0, -1);
        const x = points
            ? (Math.min(...points.map((p) => p[0])) +
                  Math.max(...points.map((p) => p[0]))) /
              2
            : (landmark.lon - data.origin[1]) *
              111320 *
              Math.cos((data.origin[0] * Math.PI) / 180);
        const z = points
            ? (Math.min(...points.map((p) => p[1])) +
                  Math.max(...points.map((p) => p[1]))) /
              2
            : (data.origin[0] - landmark.lat) * 111320;
        return { ...landmark, x, z };
    });
    placements.set(data, result);
    return result;
}

/** @param {import('./geography.js').GeoData} data */
export function replacedLandmarkSources(data) {
    const landmarks = tehranLandmarks(data);
    return new Set([
        ...(landmarks.some((l) => l.id === 'stadium') ? STADIUM_SOURCES : []),
        ...landmarks.flatMap((l) => (l.source ? [l.source] : [])),
        ...(landmarks.some((l) => l.id === 'milad')
            ? MILAD_REPLACED_SOURCES
            : [])
    ]);
}

/** Simplified collision envelopes preserve the large arch and bridge openings.
 * @param {string} id @param {number} x @param {number} y @param {number} z */
export function landmarkContains(id, x, y, z) {
    if (id === 'tabiat') return tabiatContains(x, y, z);
    if (id === 'milad') return miladContains(x, y, z);
    if (id === 'stadium') return stadiumContains(x, y, z);
    const spec = TEHRAN_LANDMARKS.find((l) => l.id === id);
    if (!spec || y < 0 || y > spec.height) return false;
    if (id === 'azadi') return azadiContains(x, y, z);
    if (id === 'university') {
        if (Math.abs(z) > 2.6) return false;
        for (const spine of [-9.3, 9.3]) {
            for (const direction of [-1, 1]) {
                const anchor = spine + direction * 0.65;
                const v = (z + 2.4) / 4.8;
                if (
                    Math.abs(x - anchor) < 0.42 &&
                    y < universityPageHeight(0, v)
                )
                    return true;
                const u = ((x - anchor) * direction) / 7.6;
                if (
                    u >= 0 &&
                    u <= 1 &&
                    Math.abs(y - universityPageHeight(u, (z + 2.4) / 4.8)) < 0.4
                )
                    return true;
                if (
                    Math.abs(x - anchor - direction * 7.6) < 0.35 &&
                    z < -2.05 &&
                    y < 3.2
                )
                    return true;
            }
        }
        return false;
    }
    return Math.abs(x) < spec.width / 2 && Math.abs(z) < spec.depth / 2;
}

/** Opposing front/rear arches make a saddle-shaped concrete page.
 * @param {number} u @param {number} v */
function universityPageHeight(u, v) {
    // Quarter-ellipse: vertical tangent into a substantial pier, level at the lip.
    const rise = Math.sqrt(Math.max(0, 1 - (1 - u) ** 2));
    const rearRise = Math.sqrt(Math.max(0, 1 - u ** 2));
    return (
        (3.2 + 8.1 * rearRise) * (1 - v) +
        (4.5 + 5.3 * rise) * v +
        0.8 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v)
    );
}

const westLanding = tabiatSection(-140),
    eastLanding = tabiatSection(140);

/** Stylized planted bridge approaches, shared by drawing and collision.
 * @param {number} x @param {number} z @param {number} base @param {number} ground */
export function tabiatApproachHeight(x, z, base, ground) {
    const a = Math.abs(x);
    if (a < 125 || a > 300 || Math.abs(z) > 77) return ground;
    const smooth = (/** @type {number} */ t) => {
        t = Math.max(0, Math.min(1, t));
        return t * t * (3 - 2 * t);
    };
    const landing = x < 0 ? westLanding : eastLanding;
    const lateral = Math.abs(z - landing.z);
    const blend =
        smooth((a - 125) / 15) *
        (1 - smooth((a - 140) / 160)) *
        (1 -
            smooth(
                (lateral - landing.w - 1) /
                    (76 - Math.abs(landing.z) - landing.w)
            ));
    return ground + Math.max(0, base + 34.75 - ground) * blend;
}

/** Original stylized meshes; all small parts are baked into one draw per landmark.
 * @param {string} id */
export function landmarkGeometry(id) {
    if (id === 'azadi') return createAzadiTowerGeometry();
    if (id === 'milad') return createMiladTowerGeometry();
    if (id === 'stadium') return createAzadiStadiumGeometry();
    /** @type {THREE.BufferGeometry[]} */ const parts = [];
    if (id === 'tabiat') return createTabiatGeometry();
    /** @param {THREE.BufferGeometry} geometry @param {number} color @param {number[]} [position] */
    const add = (geometry, color, position = [0, 0, 0]) => {
        const g = geometry.index ? geometry.toNonIndexed() : geometry;
        if (g !== geometry) geometry.dispose();
        g.translate(.../** @type {[number,number,number]} */ (position));
        const c = new THREE.Color(color),
            colors = [];
        for (let i = 0; i < g.attributes.position.count; i++)
            colors.push(c.r, c.g, c.b);
        g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        g.deleteAttribute('uv');
        parts.push(g);
    };
    /** @param {number[]} size @param {number[]} position @param {number} color */
    const box = (size, position, color) =>
        add(
            new THREE.BoxGeometry(
                .../** @type {[number,number,number]} */ (size)
            ),
            color,
            position
        );
    const stone = 0xeee7d4,
        joint = 0xaca998,
        glass = 0x35575e,
        tile = 0x348b93;
    if (id === 'university') {
        // Two open books, each with independently mirrored thin concrete pages.
        // Warping across depth avoids the solid extruded pointed-arch silhouette.
        for (const spine of [-9.3, 9.3]) {
            for (const direction of [-1, 1]) {
                const anchor = spine + direction * 0.65;
                const page = new THREE.BoxGeometry(1, 0.36, 1, 40, 1, 24);
                const p = page.attributes.position;
                for (let i = 0; i < p.count; i++) {
                    const u = 1 - Math.cos(((p.getX(i) + 0.5) * Math.PI) / 2),
                        v = p.getZ(i) + 0.5;
                    p.setXYZ(
                        i,
                        anchor + direction * 7.6 * u,
                        universityPageHeight(u, v) + p.getY(i),
                        -2.4 + 4.8 * v
                    );
                }
                // Reflection reverses the triangle winding, not just normals.
                if (direction < 0 && page.index) {
                    const index = page.index;
                    for (let i = 0; i < index.count; i += 3) {
                        const a = index.getX(i);
                        index.setX(i, index.getX(i + 2));
                        index.setX(i + 2, a);
                    }
                }
                page.computeVertexNormals();
                add(page, stone);
                box(
                    [0.65, 3.2, 0.65],
                    [anchor + direction * 7.6, 1.6, -2.4],
                    stone
                );
                const pier = new THREE.BoxGeometry(0.8, 1, 4.8, 1, 1, 24);
                const pp = pier.attributes.position;
                for (let i = 0; i < pp.count; i++)
                    pp.setY(
                        i,
                        (pp.getY(i) + 0.5) *
                            universityPageHeight(0, (pp.getZ(i) + 2.4) / 4.8)
                    );
                pier.computeVertexNormals();
                add(pier, stone, [anchor, 0, 0]);
            }
            box([2.26, 1.44, 2.4], [spine, 0.41, 2.01], joint);
            box([2.36, 0.86, 2.55], [spine, 1.08, 2.14], stone);
            for (const direction of [-1, 1]) {
                const x = spine + direction * 0.65;
                for (let j = 0; j < 6; j++) {
                    const a = (Math.PI * j) / 12;
                    box(
                        [0.8, 0.22, 0.32],
                        [
                            x,
                            1.45 + 0.73 * (1 - Math.cos(a)),
                            3.16 - 0.76 * Math.sin(a)
                        ],
                        stone
                    );
                }
            }
        }
        box([38, 1.42, 10], [0, -0.47, 0], 0xb4b1a3);
        box([38.2, 0.17, 1.1], [0, 0.015, 5.42], joint);
        box([38.5, 0.15, 0.83], [0, -0.14, 6.3], joint);
        // Keep the curved canopy level and fit only the lower piers and
        // apron to the crossfall of the street.
        for (const part of parts) {
            const pos = part.attributes.position;
            for (let i = 0; i < pos.count; i++) {
                const y = pos.getY(i);
                pos.setY(
                    i,
                    y -
                        0.035 *
                            pos.getX(i) *
                            (1 - THREE.MathUtils.smoothstep(y, 2.4, 6))
                );
            }
        }
    } else {
        const spec = TEHRAN_LANDMARKS.find((l) => l.id === id);
        if (!spec) throw new Error(`Unknown landmark: ${id}`);
        const { width: w, depth: d, height: h } = spec;
        box([w, h, d], [0, h / 2, 0], id === 'golestan' ? 0xcba66b : stone);
        box([w + 2, 1, d + 2], [0, h, 0], 0xb6ac98);
        for (const side of [-1, 1])
            for (let x = -w / 2 + 3; x < w / 2; x += 4) {
                for (let y = 4; y < h - 1; y += 5)
                    box([1.8, 3, 0.2], [x, y, side * (d / 2 + 0.12)], glass);
                if (id === 'golestan')
                    box(
                        [2.7, 1.2, 0.25],
                        [x, h - 2, side * (d / 2 + 0.15)],
                        tile
                    );
            }
        for (let x = -10; x <= 10; x += 4)
            add(new THREE.CylinderGeometry(0.55, 0.7, h - 1, 8), stone, [
                x,
                h / 2,
                d / 2 + 3
            ]);
        box([26, 1.5, 8], [0, h, d / 2 + 1], stone);
    }
    const geometry = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    geometry.computeBoundingSphere();
    return geometry;
}

/** @param {import('./geography.js').Geography} world */
export function createTehranLandmarks(world, defer = false) {
    const group = new THREE.Group();
    group.name = 'Tehran landmarks';
    for (const landmark of tehranLandmarks(world.data)) {
        if (sitesFor(world.data).some((s) => s.id === landmark.id)) continue;
        const mesh = new THREE.Mesh(
            landmarkBase(landmark.id, defer, () =>
                landmarkGeometry(landmark.id)
            ),
            new THREE.MeshLambertMaterial({
                vertexColors: true,
                side: THREE.DoubleSide,
                // Back-face shadow casting avoids self-shadow acne on the broad
                // stadium surfaces while retaining their received shadows.
                shadowSide: landmark.id === 'stadium' ? THREE.BackSide : null
            })
        );
        mesh.name = landmark.name;
        mesh.userData.landmark = landmark.id;
        mesh.position.set(
            landmark.x,
            landmark.id === 'stadium' && world.stadium
                ? world.stadium.base
                : landmark.id === 'milad'
                  ? miladBaseHeight(world.height, landmark.x, landmark.z)
                  : world.height(landmark.x, landmark.z) + 0.1,
            landmark.z
        );
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
        if (landmark.id === 'stadium') {
            mesh.rotation.y = STADIUM_YAW;
            mesh.add(
                createStadiumDecorations(),
                createStadiumApproaches(world),
                createStadiumLandscape()
            );
        }
        if (landmark.id === 'azadi') group.add(createAzadiSquare(world));
        if (landmark.id === 'university')
            group.add(createUniversitySetting(world, landmark));
        if (landmark.id === 'tabiat') {
            // Both ends land on planted banks with paths descending to the parks.
            for (const side of [-1, 1]) {
                const bank = new THREE.PlaneGeometry(175, 154, 105, 88);
                const landing = side < 0 ? westLanding : eastLanding;
                bank.rotateX(-Math.PI / 2);
                const grass = new THREE.Color(0x66834b),
                    tint = new THREE.Color();
                const p = bank.attributes.position,
                    colors = [];
                for (let i = 0; i < p.count; i++) {
                    const x = side * (212.5 + p.getX(i)),
                        z = p.getZ(i);
                    const ground = world.height(landmark.x + x, landmark.z + z);
                    const y = tabiatApproachHeight(
                        x,
                        z,
                        mesh.position.y,
                        ground
                    );
                    p.setXYZ(i, landmark.x + x, y + 0.12, landmark.z + z);
                    const along = Math.max(0, Math.abs(x) - 139);
                    const offset = landing.z;
                    const bend =
                        offset +
                        (world.data.regionalSites
                            ? 14 *
                              Math.sin(along * 0.029) *
                              Math.min(1, along / 46)
                            : 0);
                    const across = Math.abs(z - bend);
                    const width =
                        4.5 + (landing.w - 4.5) * Math.max(0, 1 - along / 45);
                    const fork =
                        world.data.regionalSites && along > 42
                            ? Math.abs(across - (along - 42) * 0.49) - 3.3
                            : Infinity;
                    const path = Math.max(
                        139 - Math.abs(x),
                        Math.min(across - width, fork)
                    );
                    const c = tint
                        .setHex(0xc6b18d)
                        .lerp(
                            grass,
                            THREE.MathUtils.smoothstep(path, -1.2, 1.2)
                        );
                    const edge = Math.min(
                        Math.abs(x) - 125,
                        300 - Math.abs(x),
                        77 - Math.abs(z)
                    );
                    colors.push(
                        c.r,
                        c.g,
                        c.b,
                        Math.min(1, Math.max(0, edge / 16))
                    );
                }
                bank.setAttribute(
                    'color',
                    new THREE.Float32BufferAttribute(colors, 4)
                );
                // Mirroring X reverses winding. Restore upward-facing triangles
                // before computing normals so lighting and shadow bias agree.
                if (side < 0 && bank.index) {
                    const index = bank.index;
                    for (let i = 0; i < index.count; i += 3) {
                        const b = index.getX(i + 1);
                        index.setX(i + 1, index.getX(i + 2));
                        index.setX(i + 2, b);
                    }
                }
                bank.computeVertexNormals();
                const approach = new THREE.Mesh(
                    bank,
                    new THREE.MeshLambertMaterial({
                        vertexColors: true,
                        transparent: true,
                        depthWrite: false,
                        side: THREE.DoubleSide
                    })
                );
                approach.name = `Tabiat planted park approach ${side}`;
                approach.receiveShadow = true;
                group.add(approach);
            }
        }
    }
    return group;
}
