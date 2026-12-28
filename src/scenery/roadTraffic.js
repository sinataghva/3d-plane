import { setAnchor } from '../rendering/localOrigin.js';
import { roadWidth } from './roadSurface.js';
import structureAccess from '../../data/tehran/structure-access.json';
const restrictedRoads = new Set(structureAccess.excludedWayIds);
import { getRoadStructures, isStructuredBridge } from './roadStructures.js';
import { structureSurfaceReady } from './roadStructureStream.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { offsetLine } from './scenerySurfaces.js';
import { createRenderedHeight } from './groundDetail.js';
import { inFeature } from './geography.js';

/** @type {Record<string,number>} */
export const TRAFFIC_LIMITS = { low: 0, balanced: 20, high: 40 };
export const TEHRAN_TRAFFIC_LIMITS = { low: 0, balanced: 120, high: 240 };
/** @param {import('./geography.js').GeoFeature} road */
export function suitableTrafficRoad(
    road,
    highways = false,
    structures = false
) {
    return (
        road.kind === 'road' &&
        road.line &&
        road.points.length > 1 &&
        [
            'residential',
            'living_street',
            'unclassified',
            'tertiary',
            'secondary',
            'primary',
            ...(highways
                ? [
                      'motorway',
                      'motorway_link',
                      'trunk',
                      'trunk_link',
                      'primary_link',
                      'secondary_link'
                  ]
                : [])
        ].includes(road.class || '') &&
        (structures
            ? (!road.covered || road.covered === 'no') &&
              (!road.tunnel || road.tunnel === 'no' || road.tunnel === 'yes')
            : (!road.tunnel || road.tunnel === 'no') &&
              (!road.bridge || road.bridge === 'no')) &&
        roadWidth(road) >= 4
    );
}
/** @param {number[][]} points */
export function trafficPath(points) {
    const clean = points.filter(
        (p, i) =>
            !i ||
            Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) > 0.1
    );
    const distances = [0];
    for (let i = 1; i < clean.length; i++)
        distances.push(
            distances[i - 1] +
                Math.hypot(
                    clean[i][0] - clean[i - 1][0],
                    clean[i][1] - clean[i - 1][1]
                )
        );
    return { points: clean, distances, length: distances.at(-1) || 0 };
}
/** @param {ReturnType<typeof trafficPath>} path @param {number} distance */
export function sampleTrafficPath(path, distance) {
    const d = Math.max(0, Math.min(path.length, distance));
    let lo = 0,
        hi = path.distances.length - 1;
    while (lo + 1 < hi) {
        const m = (lo + hi) >> 1;
        if (path.distances[m] <= d) lo = m;
        else hi = m;
    }
    const a = path.points[lo],
        b = path.points[Math.min(lo + 1, path.points.length - 1)];
    const t =
        (d - path.distances[lo]) /
        (path.distances[lo + 1] - path.distances[lo] || 1);
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t };
}
function carGeometry() {
    /** @type {THREE.BufferGeometry[]} */
    const parts = [];
    /** @param {[number,number,number]} size @param {[number,number,number]} position @param {number} color */
    const box = (size, position, color) => {
        const original = new THREE.BoxGeometry(...size);
        const g = original.toNonIndexed();
        original.dispose();
        g.translate(...position);
        const c = new THREE.Color(color),
            values = [];
        for (let i = 0; i < g.attributes.position.count; i++)
            values.push(c.r, c.g, c.b);
        g.setAttribute('color', new THREE.Float32BufferAttribute(values, 3));
        parts.push(g);
    };
    box([4, 0.6, 1.65], [0, 0.7, 0], 0xffffff);
    box([2, 0.65, 1.45], [-0.25, 1.3, 0], 0x39545b);
    box([1.7, 0.08, 1.45], [-0.25, 1.66, 0], 0xffffff);
    for (const x of [-1.25, 1.25])
        for (const z of [-0.8, 0.8])
            box([0.55, 0.55, 0.2], [x, 0.3, z], 0x202526);
    for (const z of [-0.54, 0.54]) {
        box([0.065, 0.19, 0.38], [2, 0.82, z], 0xfff9d1);
        box([0.065, 0.21, 0.32], [-2, 0.78, z], 0xd62512);
    }
    box([0.13, 0.6, 1.47], [-0.38, 1.3, 0], 0xffffff);
    const merged = mergeGeometries(parts);
    parts.forEach((g) => g.dispose());
    return merged;
}
/** @typedef {ReturnType<typeof trafficPath>} TrafficPath */
/** @typedef {{path:TrafficPath,start:string,end:string,reverse:number,spacing:number,road:import('./geography.js').GeoFeature}} TrafficEdge */
/** Shared mapped vertices form junctions; geometric crossings alone do not. Each
 * directed edge is shortened slightly to leave room for a continuous lane turn.
 * @param {import('./geography.js').GeoFeature[]} roads
 * @param {boolean} [respectOneWay]
 * @param {{elevation:(road:import('./geography.js').GeoFeature,x:number,z:number)=>number}|null} [structures] */
export function buildTrafficNetwork(
    roads,
    respectOneWay = false,
    structures = null,
    dense = respectOneWay
) {
    /** @param {number[]} p @param {import('./geography.js').GeoFeature} road */
    const key = (p, road) =>
        `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}${structures ? ',' + Math.round(structures.elevation(road, p[0], p[1]) * 2) : ''}`;
    /** @type {Map<string,number>} */
    const uses = new Map();
    for (const road of roads)
        for (const p of road.points)
            uses.set(key(p, road), (uses.get(key(p, road)) || 0) + 1);
    /** @type {TrafficEdge[]} */
    const edges = [];
    /** @type {Map<string,number[]>} */
    const outgoing = new Map();
    for (const road of roads) {
        let from = 0;
        for (let i = 1; i < road.points.length; i++) {
            if (
                i < road.points.length - 1 &&
                (uses.get(key(road.points[i], road)) || 0) < 2
            )
                continue;
            const points = road.points.slice(from, i + 1);
            from = i;
            // Some rural roundabouts have sub-two-metre links between exits.
            const minLength =
                respectOneWay && !dense && road.junction === 'roundabout'
                    ? 0.2
                    : 2;
            if (trafficPath(points).length < minLength) continue;
            const base = edges.length;
            const metadata =
                /** @type {import('./geography.js').GeoFeature & {oneway?:string,junction?:string}} */ (
                    road
                );
            const directions =
                !respectOneWay || metadata.oneway === 'no'
                    ? [1, -1]
                    : metadata.oneway === '-1'
                      ? [-1]
                      : metadata.oneway === 'yes' ||
                          metadata.oneway === '1' ||
                          metadata.junction === 'roundabout' ||
                          road.class === 'motorway'
                        ? [1]
                        : [1, -1];
            for (const direction of directions) {
                const source = direction === 1 ? points : [...points].reverse();
                const lane = trafficPath(
                    offsetLine(source, Math.min(1.5, roadWidth(road) * 0.23))
                );
                const trim = Math.min(3, lane.length * 0.2);
                const a = sampleTrafficPath(lane, trim),
                    b = sampleTrafficPath(lane, lane.length - trim);
                const path = trafficPath([
                    [a.x, a.z],
                    ...lane.points.filter(
                        (_, j) =>
                            lane.distances[j] > trim &&
                            lane.distances[j] < lane.length - trim
                    ),
                    [b.x, b.z]
                ]);
                const start = key(source[0], road),
                    end = key(source[source.length - 1], road);
                if (!outgoing.has(start)) outgoing.set(start, []);
                outgoing.get(start)?.push(edges.length);
                edges.push({
                    road,
                    path,
                    start,
                    end,
                    reverse:
                        directions.length === 1
                            ? -1
                            : base + (direction === 1 ? 1 : 0),
                    spacing:
                        dense && road.name === 'انقلاب اسلامی'
                            ? 18
                            : dense &&
                                ['motorway', 'trunk', 'primary'].includes(
                                    road.class || ''
                                )
                              ? 45
                              : ['primary', 'secondary'].includes(
                                      road.class || ''
                                  )
                                ? 180
                                : 300
                });
            }
        }
    }
    return { edges, outgoing, ruralDirections: respectOneWay && !dense };
}
/** @param {TrafficPath} incoming @param {TrafficPath} outgoing */
function junctionPath(incoming, outgoing, shortLinks = false) {
    const a = sampleTrafficPath(incoming, incoming.length),
        a0 = sampleTrafficPath(incoming, incoming.length - 2);
    const b = sampleTrafficPath(outgoing, 0),
        b1 = sampleTrafficPath(outgoing, 2);
    const reach = Math.max(
        shortLinks ? Math.min(2, incoming.length, outgoing.length) : 2,
        Math.hypot(b.x - a.x, b.z - a.z) * 0.55
    );
    const al = Math.hypot(a.x - a0.x, a.z - a0.z) || 1,
        bl = Math.hypot(b1.x - b.x, b1.z - b.z) || 1;
    const c = {
        x: a.x + ((a.x - a0.x) / al) * reach,
        z: a.z + ((a.z - a0.z) / al) * reach
    };
    const d = {
        x: b.x - ((b1.x - b.x) / bl) * reach,
        z: b.z - ((b1.z - b.z) / bl) * reach
    };
    return trafficPath(
        Array.from({ length: 13 }, (_, i) => {
            const t = i / 12,
                u = 1 - t;
            return [
                u * u * u * a.x +
                    3 * u * u * t * c.x +
                    3 * u * t * t * d.x +
                    t * t * t * b.x,
                u * u * u * a.z +
                    3 * u * u * t * c.z +
                    3 * u * t * t * d.z +
                    t * t * t * b.z
            ];
        })
    );
}
/** @param {number} seed */
function random(seed) {
    let n = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
    n = Math.imul(n ^ (n >>> 16), 0xc2b2ae35);
    return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}
/** @typedef {{id:number,position:THREE.Vector3,removed:boolean,available:boolean}} TrafficContact */
/** @typedef {{contact?:TrafficContact,id:number,edge:number,path:TrafficPath,distance:number,speed:number,color:number,turn:number,joining:boolean,previousEdge?:number}} TrafficCar */
/** @param {TrafficCar} car @param {ReturnType<typeof buildTrafficNetwork>} network @param {number} delta */
export function advanceTrafficCar(car, network, delta) {
    car.distance += car.speed * delta;
    while (car.distance > car.path.length) {
        car.distance -= car.path.length;
        if (car.joining) {
            car.path = network.edges[car.edge].path;
            car.joining = false;
        } else {
            const edge = network.edges[car.edge];
            const choices = (network.outgoing.get(edge.end) || []).filter(
                (i) => i !== edge.reverse
            );
            const next = choices.length
                ? choices[
                      Math.floor(
                          random(car.id + ++car.turn * 7919) * choices.length
                      )
                  ]
                : edge.reverse;
            // End of a one-way extract: retire, never drive the wrong way back.
            if (next < 0 || !network.edges[next]) {
                car.distance = Infinity;
                return;
            }
            const onward = network.edges[next];
            car.path = junctionPath(
                edge.path,
                onward.path,
                network.ruralDirections &&
                    (edge.road.junction === 'roundabout' ||
                        onward.road.junction === 'roundabout')
            );
            car.previousEdge = car.edge;
            car.edge = next;
            car.joining = true;
        }
    }
}
/** @param {Parameters<typeof getRoadStructures>[0]} world */
export function regionalTrafficNetwork(world) {
    const rural = Boolean(world.data.airfield?.includes('LFSX'));
    const tehran = Boolean(world.data.airfield?.includes('OIII'));
    const structures =
        tehran ||
        rural ||
        world.data.crossings?.length ||
        world.data.tunnelIds?.length
            ? getRoadStructures(world)
            : null;
    const boundaries = world.data.features.filter((f) => f.kind === 'airfield');
    const roads = world.data.city
        ? []
        : world.data.features.filter(
              (f) =>
                  suitableTrafficRoad(
                      f,
                      tehran,
                      tehran ||
                          isStructuredBridge(f) ||
                          !!structures?.approaches.has(f.id) ||
                          !!world.data.tunnelIds?.includes(f.id)
                  ) &&
                  (!tehran || !restrictedRoads.has(f.id.split('-')[0])) &&
                  !boundaries.some((b) =>
                      inFeature(f.points[0][0], f.points[0][1], b)
                  )
          );
    const network = buildTrafficNetwork(
        roads,
        tehran || rural || !!structures,
        tehran || world.data.tunnelIds?.length ? structures : null,
        tehran
    );
    return { rural, tehran, structures, network };
}
/** Persistent local traffic, with geographic sampling and an invisible retention
 * band. Crossing a spatial cell never replaces cars that are already present.
 * @param {import('./geography.js').Geography} world */
export function createRoadTraffic(world) {
    const height = createRenderedHeight(world);
    const { rural, tehran, structures, network } =
        regionalTrafficNetwork(world);
    const capacity = tehran ? 320 : 80;

    /** @type {Map<string, {edge:number,distance:number,x:number,z:number,seed:number}[]>} */
    const cells = new Map();
    /** @param {TrafficEdge} edge @param {number} index @param {Set<string>} touched */
    function indexEdge(edge, index, touched) {
        const spacing = edge.spacing * (rural ? 1.6 : 1);
        // A short OSM segment no longer gets the same minimum population as a long road.
        for (
            let d = random(index + 1) * spacing;
            d < edge.path.length;
            d += spacing
        ) {
            const p = sampleTrafficPath(edge.path, d),
                key = `${Math.floor(p.x / 400)},${Math.floor(p.z / 400)}`;
            touched.add(key);
            if (!cells.has(key)) cells.set(key, []);
            cells.get(key)?.push({
                edge: index,
                distance: d,
                ...p,
                seed: index * 103 + Math.floor(d)
            });
        }
    }
    /** @param {Set<string>} touched */
    function sortCells(touched) {
        for (const key of touched)
            cells
                .get(key)
                ?.sort(
                    (a, b) =>
                        Number(network.edges[b.edge].spacing === 18) -
                            Number(network.edges[a.edge].spacing === 18) ||
                        random(a.seed) - random(b.seed)
                );
    }
    const initialCells = new Set();
    network.edges.forEach((edge, id) => indexEdge(edge, id, initialCells));
    sortCells(initialCells);
    const geometry = carGeometry(),
        material = new THREE.MeshLambertMaterial({
            vertexColors: true,
            alphaHash: true
        });
    const fades = new THREE.InstancedBufferAttribute(
        new Float32Array(capacity),
        1
    );
    geometry.setAttribute('trafficFade', fades);
    material.onBeforeCompile = (shader) => {
        shader.vertexShader =
            'attribute float trafficFade; varying float vTrafficFade;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nvTrafficFade = trafficFade;'
            );
        shader.fragmentShader =
            'varying float vTrafficFade;\n' +
            shader.fragmentShader.replace(
                '#include <alphahash_fragment>',
                'diffuseColor.a *= vTrafficFade;\n#include <alphahash_fragment>'
            );
    };
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.name = 'Moving civilian road traffic';
    mesh.frustumCulled = false;
    mesh.count = 0;
    const palette = [
        0xe6e3d8, 0x9bafb3, 0xa34739, 0x405e7f, 0x89927b, 0x555963
    ].map((c) => new THREE.Color(c));
    const dummy = new THREE.Object3D();
    const first = new THREE.Vector3();
    /** @type {TrafficCar[]} */
    let cars = [];
    // Instance indices change as the camera moves. Keep a stable reference
    // to the vehicle itself for the Phantom TV view.
    /** @type {TrafficContact[]} */ const visibleCars = [];
    let nextId = 1,
        initialized = false,
        count = 0,
        candidates = 0;
    let lastX = Infinity,
        lastZ = Infinity,
        lastLimit = 0;
    let scanElapsed = 0;
    /** @type {number|null} */
    let override = null;
    const frustum = new THREE.Frustum(),
        viewProjection = new THREE.Matrix4(),
        sphere = new THREE.Sphere(new THREE.Vector3(), 4);
    // Paths and outgoing turns use stable global indices. A long edge may
    // belong to several adjacent packs, but is sampled only once.
    const references = new Map();
    /** @type {Map<number,NonNullable<import('./sceneryBudget.js').Lease>>} */
    const laneLeases = new Map();
    const permanent = new Map(
        world.data.city
            ? world.data.features
                  .filter((f) => f.kind === 'road')
                  .map((road) => [road.id, road])
            : []
    );
    const city = world.data.city,
        laneIndex = city?.laneIndex;
    /** @param {number} id @param {TrafficEdge} edge @param {Set<string>} touched */
    function addLane(id, edge, touched) {
        network.edges[id] = edge;
        if (!network.outgoing.has(edge.start))
            network.outgoing.set(edge.start, []);
        const exits = network.outgoing.get(edge.start);
        exits?.push(id);
        exits?.sort((a, b) => a - b);
        indexEdge(edge, id, touched);
    }
    /** @param {number[]} ids */
    function dropLanes(ids) {
        let changed = false;
        for (const id of ids) {
            const remaining = references.get(id) - 1;
            if (remaining) {
                references.set(id, remaining);
                continue;
            }
            changed = true;
            references.delete(id);
            laneLeases.get(id)?.release();
            laneLeases.delete(id);
            const { start } = network.edges[id];
            const others = network.outgoing.get(start)?.filter((n) => n !== id);
            if (others?.length) network.outgoing.set(start, others);
            else network.outgoing.delete(start);
            delete network.edges[id];
        }
        if (!changed) return;
        for (const [key, bucket] of cells) {
            let active = 0;
            for (const point of bucket)
                if (references.has(point.edge)) bucket[active++] = point;
            if (!active) cells.delete(key);
            else bucket.length = active;
        }
        cars = cars.filter(
            (car) =>
                references.has(car.edge) &&
                (!car.joining || references.has(car.previousEdge))
        );
    }
    if (laneIndex && city) {
        // The same mapped road can occur in several overlapping paint pages.
        // Reuse its original direction and offset it once, in local metres.
        city.register(
            'r',
            (/** @type {import('./geography.js').GeoFeature[]} */ features) => {
                if (override === 0) return () => {};
                /** @type {number[]} */
                const ids = [];
                const touched = new Set();
                for (const road of features) {
                    if (
                        road.kind !== 'road' ||
                        roadWidth(road) < 10 ||
                        !suitableTrafficRoad(road, true)
                    )
                        continue;
                    const tag = laneIndex(road.id);
                    if (!tag) continue;
                    const { first, oneway } = tag;
                    const count = oneway === 'no' ? 2 : 1;
                    if (!references.has(first)) {
                        const local = buildTrafficNetwork(
                            [{ ...road, oneway }],
                            true
                        );
                        if (local.edges.length !== count) continue;
                        const spacing = road.class === 'motorway' ? 76 : 106;
                        // Charge paths, retained coordinates and seed buckets
                        // only once even when several ground pages own a road.
                        const bytes = local.edges.reduce(
                            (n, { path }) =>
                                n +
                                1536 +
                                path.points.length * 224 +
                                Math.ceil(path.length / spacing) * 160,
                            0
                        );
                        const lease = city.budget?.reserve(bytes);
                        if (city.budget && !lease) continue;
                        if (lease) {
                            lease.ready();
                            laneLeases.set(first, lease);
                        }
                        for (let i = 0; i < count; i++) {
                            const edge = local.edges[i];
                            if (edge.reverse !== -1) edge.reverse += first;
                            edge.spacing = spacing;
                            addLane(first + i, edge, touched);
                        }
                    }
                    for (let i = 0; i < count; i++) {
                        ids.push(first + i);
                        references.set(
                            first + i,
                            (references.get(first + i) || 0) + 1
                        );
                    }
                }
                sortCells(touched);
                if (touched.size) initialized = false;
                return () => dropLanes(ids);
            }
        );
    } else
        city?.register(
            't',
            (/** @type {import('./cityStream.js').Lanes} */ pack) => {
                const touched = new Set();
                /** @type {number[]} */
                const ids = [];
                for (const [
                    id,
                    roadId,
                    start,
                    end,
                    reverse,
                    spacing,
                    points,
                    roundabout
                ] of pack.edges) {
                    ids.push(id);
                    references.set(id, (references.get(id) || 0) + 1);
                    if (network.edges[id]) continue;
                    const road = permanent.get(roadId) ?? {
                        id: roadId,
                        kind: 'road',
                        name: '',
                        line: true,
                        points,
                        ...(roundabout && { junction: 'roundabout' }),
                        holes: []
                    };
                    addLane(
                        id,
                        {
                            road,
                            start,
                            end,
                            reverse,
                            spacing,
                            path: trafficPath(points)
                        },
                        touched
                    );
                }
                sortCells(touched);
                if (!cars.length) initialized = false;
                return () => dropLanes(ids);
            }
        );
    return {
        mesh,
        get paths() {
            return network.edges.filter(Boolean).map((e) => e.path);
        },
        visibleCars,
        // The preview uses the same unrounded pose as contacts and culling.
        firstVisible() {
            return count ? first.clone() : null;
        },
        preview() {
            const bucket = cells.values().next().value;
            return bucket?.[0] || null;
        },
        reset() {
            visibleCars.length = 0;
            mesh.count = count = 0;
            cars = [];
            nextId = 1;
            initialized = false;
            lastX = Infinity;
            lastZ = Infinity;
        },
        /** Dev benchmark only. @param {number|null} value */
        setLimit(value) {
            override =
                value === null ? null : Math.max(0, Math.min(capacity, value));
        },
        /** Read-only identities and positions for continuity regression checks. */
        snapshot() {
            return cars.map((car) => {
                const p = sampleTrafficPath(car.path, car.distance),
                    edge = network.edges[car.edge];
                return {
                    id: car.id,
                    ...p,
                    roadId: edge.road.id,
                    joining: car.joining,
                    underground: Boolean(
                        structures &&
                        edge.road.tunnel === 'yes' &&
                        (!car.joining ||
                            network.edges[car.previousEdge ?? car.edge].road
                                .tunnel === 'yes')
                    ),
                    roadY: structures
                        ? structures.elevation(edge.road, p.x, p.z)
                        : height(p.x, p.z)
                };
            });
        },
        /** @param {import('three').Vector3|{x:number,y:number,z:number}} position @param {string} quality @param {number} delta @param {THREE.Camera} [camera] */
        update(position, quality, delta, camera) {
            if ((tehran || laneIndex) && camera) {
                camera.updateMatrixWorld();
                frustum.setFromProjectionMatrix(
                    viewProjection.multiplyMatrices(
                        camera.projectionMatrix,
                        camera.matrixWorldInverse
                    )
                );
            }
            const limit =
                override ??
                Math.round(
                    ((tehran
                        ? /** @type {Record<string,number>} */ (
                              TEHRAN_TRAFFIC_LIMITS
                          )
                        : TRAFFIC_LIMITS)[quality] || 0) * (rural ? 0.5 : 1)
                );
            visibleCars.length = 0;
            for (const car of cars)
                if (car.contact) car.contact.available = false;
            mesh.visible = limit > 0;
            if (!limit) {
                cars = [];
                initialized = false;
                mesh.count = count = 0;
                lastLimit = 0;
                return;
            }
            for (const car of cars)
                if (Number.isFinite(car.distance))
                    advanceTrafficCar(car, network, Math.max(0, delta));
            const distanceTo = (/** @type {{x:number,z:number}} */ p) =>
                Math.hypot(p.x - position.x, p.z - position.z);
            cars = cars.filter(
                (car) =>
                    !car.contact?.removed &&
                    Number.isFinite(car.distance) &&
                    distanceTo(sampleTrafficPath(car.path, car.distance)) < 1800
            );
            if (world.data.city && !cars.length) {
                initialized = false;
                // Seed the initial population across the whole visible area,
                // even if individual lanes arrive in a different order.
                if (!world.data.city.trafficReady()) {
                    mesh.count = count = 0;
                    return;
                }
            }
            if (cars.length > limit) {
                cars.sort(
                    (a, b) =>
                        distanceTo(sampleTrafficPath(a.path, a.distance)) -
                        distanceTo(sampleTrafficPath(b.path, b.distance))
                );
                cars.length = limit;
            }
            scanElapsed += Math.max(0, delta);
            if (
                !initialized ||
                (scanElapsed >= 2 && cars.length < limit) ||
                limit !== lastLimit ||
                Math.hypot(position.x - lastX, position.z - lastZ) > 100
            ) {
                const initial = !initialized;
                scanElapsed = 0;
                const cx = Math.floor(position.x / 400),
                    cz = Math.floor(position.z / 400);
                const buckets = [];
                for (let x = cx - 5; x <= cx + 5; x++)
                    for (let z = cz - 5; z <= cz + 5; z++) {
                        const bucket = (cells.get(`${x},${z}`) || []).filter(
                            (p) => {
                                const d = distanceTo(p);
                                return d < 1700 && (initial || d > 1500);
                            }
                        );
                        if (bucket.length) buckets.push(bucket);
                    }
                // Interleave geographic cells: no single road or dense block consumes the budget.
                buckets.sort((a, b) => distanceTo(a[0]) - distanceTo(b[0]));
                candidates = buckets.reduce((n, b) => n + b.length, 0);
                const occupied = cars.map((car) =>
                    sampleTrafficPath(car.path, car.distance)
                );
                const preferred = tehran
                    ? buckets
                          .flat()
                          .filter((p) => network.edges[p.edge].spacing === 18)
                          .sort((a, b) => distanceTo(a) - distanceTo(b))
                          .slice(0, Math.floor(limit * 0.4))
                    : [];
                // The first decoded page can be behind the camera and fill
                // the entire pool. Let newly arrived forward lanes take only
                // off-screen slots, preserving cars the pilot can already see.
                /** @type {number[]} */
                const hidden = [];
                if (laneIndex && initial && camera) {
                    /** @param {{x:number,z:number}} p */
                    const inView = (p) => {
                        sphere.center.set(p.x, height(p.x, p.z) + 1, p.z);
                        return frustum.intersectsSphere(sphere);
                    };
                    occupied.forEach((p, index) => {
                        if (!inView(p)) hidden.push(index);
                    });
                    if (hidden.length || cars.length < limit) {
                        const forward = buckets.flat().filter(inView);
                        // Give the motorway under the flight path a head
                        // start while keeping nearby arterials competitive.
                        const score = (
                            /** @type {typeof forward[number]} */ p
                        ) =>
                            distanceTo(p) -
                            (network.edges[p.edge].road.class === 'motorway'
                                ? 350
                                : 0);
                        forward.sort((a, b) => score(a) - score(b));
                        preferred.push(...forward.slice(0, limit));
                    }
                }
                // Reserve a bounded share for the busy avenue, then retain the
                // normal interleaved coverage. Occupancy rejects duplicate seeds.
                const order = [...preferred];
                for (let pass = 0; buckets.some((b) => b.length > pass); pass++)
                    for (const bucket of buckets)
                        if (bucket[pass]) order.push(bucket[pass]);
                for (const [rank, p] of order.entries()) {
                    if (
                        cars.length >= limit &&
                        (!hidden.length || rank >= preferred.length)
                    )
                        break;
                    if (
                        occupied.some(
                            (q) =>
                                Math.hypot(p.x - q.x, p.z - q.z) <
                                (tehran
                                    ? 14
                                    : laneIndex
                                      ? 26
                                      : rural
                                        ? 100
                                        : 65)
                        )
                    )
                        continue;
                    const edge = network.edges[p.edge];
                    if (cars.length >= limit) {
                        const slot = hidden.pop();
                        if (slot === undefined) break;
                        cars.splice(slot, 1);
                        occupied.splice(slot, 1);
                    }
                    cars.push({
                        id: nextId++,
                        edge: p.edge,
                        path: edge.path,
                        distance: p.distance,
                        speed: laneIndex
                            ? (edge.road.class === 'motorway' ? 23 : 15) +
                              random(p.seed) * 5
                            : 7 + random(p.seed) * 5,
                        color: tehran
                            ? Math.floor(random(p.seed + 29) * 6)
                            : p.seed % 6,
                        turn: 0,
                        joining: false
                    });
                    occupied.push(p);
                }
                initialized = true;
                lastX = position.x;
                lastZ = position.z;
                lastLimit = limit;
            }
            setAnchor(mesh.position, position);
            count = 0;
            for (const car of cars) {
                const p = sampleTrafficPath(car.path, car.distance),
                    distance = distanceTo(p);
                if (distance >= 1500) continue;
                const q = sampleTrafficPath(
                    car.path,
                    Math.min(car.path.length, car.distance + 0.5)
                );
                const back =
                    Math.hypot(q.x - p.x, q.z - p.z) < 0.001
                        ? sampleTrafficPath(car.path, car.distance - 0.5)
                        : p;
                const edge = network.edges[car.edge];
                if (
                    structures &&
                    isStructuredBridge(edge.road) &&
                    !structureSurfaceReady(edge.road, p.x, p.z)
                )
                    continue;
                if (
                    structures &&
                    edge.road.tunnel === 'yes' &&
                    (!car.joining ||
                        network.edges[car.previousEdge ?? car.edge].road
                            .tunnel === 'yes')
                )
                    continue;
                const roadHeight = (
                    /** @type {{x:number,z:number}} */ point
                ) => {
                    if (!structures) return height(point.x, point.z);
                    if (!car.joining)
                        return structures.elevation(
                            edge.road,
                            point.x,
                            point.z
                        );
                    const previous =
                        network.edges[car.previousEdge ?? car.edge];
                    const a = sampleTrafficPath(
                            previous.path,
                            previous.path.length
                        ),
                        b = sampleTrafficPath(edge.path, 0);
                    return THREE.MathUtils.lerp(
                        structures.elevation(previous.road, a.x, a.z),
                        structures.elevation(edge.road, b.x, b.z),
                        Math.min(1, car.distance / car.path.length)
                    );
                };
                const clearance = tehran
                    ? 0.14
                    : isStructuredBridge(edge.road)
                      ? 0.1
                      : 0.08;
                const y = roadHeight(p) + clearance,
                    y2 = roadHeight(q) + clearance;
                const range = laneIndex
                    ? Math.hypot(distance, position.y - y)
                    : distance;
                if (
                    laneIndex &&
                    (range >= 1500 || world.elevationStream?.sea(p.x, p.z))
                )
                    continue;
                if (tehran) {
                    const contact = (car.contact ??= {
                        id: car.id,
                        position: new THREE.Vector3(),
                        removed: false,
                        available: false
                    });
                    contact.position.set(p.x, y + 0.9, p.z);
                    contact.available = true;
                }
                if ((tehran || laneIndex) && camera) {
                    sphere.center.set(p.x, y + 1, p.z);
                    if (!frustum.intersectsSphere(sphere)) continue;
                }
                if (car.contact) visibleCars.push(car.contact);
                if (count === 0) first.set(p.x, y, p.z);
                dummy.position.set(p.x, y, p.z).sub(mesh.position);
                dummy.rotation.set(
                    0,
                    -Math.atan2(q.z - back.z, q.x - back.x),
                    Math.atan2(y2 - y, 0.5),
                    'YXZ'
                );
                const van =
                    (rural ||
                        tehran ||
                        world.data.airfield?.includes('LFPZ')) &&
                    car.id % (rural ? 8 : 13) === 0;
                const compact = car.id % 4 === 2;
                dummy.scale.set(
                    van ? 1.17 : compact ? 0.83 : 1,
                    van ? 1.38 : compact ? 0.91 : 1,
                    van ? 1.06 : compact ? 0.92 : 1
                );
                dummy.updateMatrix();
                mesh.setMatrixAt(count, dummy.matrix);
                mesh.setColorAt(count, palette[car.color]);
                let fade = Math.max(0, Math.min(1, (1500 - range) / 300));
                if (
                    laneIndex &&
                    !car.joining &&
                    !network.outgoing.has(edge.end)
                )
                    fade *= Math.min(1, (car.path.length - car.distance) / 35);
                fades.setX(count, fade);
                count++;
            }
            mesh.count = count;
            mesh.instanceMatrix.needsUpdate = true;
            fades.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        },
        stats() {
            return {
                trafficCars: count,
                trafficActive: cars.length,
                trafficCandidates: candidates,
                ...(laneIndex && { trafficLanes: references.size })
            };
        },
        dispose() {
            for (const lease of laneLeases.values()) lease.release();
            laneLeases.clear();
            geometry.dispose();
            material.dispose();
        }
    };
}
