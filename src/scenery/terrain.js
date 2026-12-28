import { VIEW_FAR } from '../rendering/visibility.js';
import { createDistantTerrain } from './distantTerrain.js';
import { localBatch } from './localBatch.js';
import { createTerrainTiles } from './terrainTiles.js';
import { bindGroundPages } from './groundPages.js';
import { facadeStyle } from './facadeFamily.js';
import { DISTRICT } from './spatial.js';
import { unpackBuilding } from './compactBuilding.js';
import { sportsMeshes } from './sports.js';
import {
    regionalBuildingStyle,
    planRidge,
    appendRidge
} from './regionalRoofs.js';
import {
    appendMansard,
    createParisRoofDetails,
    parisMansardCandidate,
    planMansard
} from './parisMansard.js';
import {
    addParisBuildingDetail,
    parisBuildingStyle,
    parisRoofCoordinates
} from './parisMaterials.js';
import { appendBoat, isBoat } from './boats.js';
import { addParisQuays } from './parisQuays.js';
import { createParisLocalBuildings } from './parisLocalBuildings.js';
import { createParisLandmarks } from './parisLandmarks.js';
import { createParisBuildingStream } from './parisBuildingStream.js';
import { detailRegion } from '../map/detailMap.js';
import { cutStadiumTerrain, cutTerrain } from './stadiumTerrain.js';
import { STADIUM_BOUNDARIES } from './azadiStadium.js';
import { buildingBase } from './buildingFoundation.js';
import { dryBuildingStyle } from './tehranBuildingStyle.js';
import { woodlandSchedule, vegetationClearance } from './vegetationLayout.js';
import {
    CLOSE_BUILDING_RANGES,
    addCloseBuildingDetail,
    roofBoundaryEdges,
    roofBoundaryData,
    unlitFacadeSeed
} from './closeBuildingDetail.js';
import {
    addBuildingWindowShader,
    buildingLightSeed
} from './buildingLights.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
    createGeographicCanvas,
    createReliefCanvas
} from '../map/cartography.js';
import {
    pavedAirfieldSurface,
    pavedAirfieldDefault
} from './surfaceFeatures.js';
import { inFeature } from './geography.js';
import { airfieldBuilding, appendAirfieldBuilding } from './airfieldScenery.js';
import {
    isMehrabad,
    MEHRABAD_MILITARY_APRONS,
    nearMilitaryApron
} from './mehrabad.js';
import { instanceStaticScenery } from '../rendering/instancing.js';
import {
    addRegionDistanceFade,
    REGIONAL_BUILDING_RANGES
} from './regionDetail.js';
import { roofFittings } from './roofFittings.js';
import { parisTrees } from './parisTrees.js';
import { terrainVisibility } from './terrainVisibility.js';
import { districtStream } from './districtStream.js';
import { treeDetail } from './treeDetail.js';
import { createTehranLandmarks } from './tehranLandmarks.js';

/** @param {import('./geography.js').Geography} world @param {Record<string,number[]|Uint32Array>} [treeCells]
 * @param {boolean} [compact] @param {boolean} [defer]
 * @param {Awaited<ReturnType<typeof import('./ruralDetail.js').ruralDetail>>} [rural]
 * @param {Record<string,string>} [mapped]
 * @param {ReturnType<typeof import('../rendering/flightNodes.js').installFlightNodes>} [shadows]
 * @param {boolean} [gpu] @param {import('./sceneryBudget.js').Budget} [budget] */
export function createTerrain(
    world,
    treeCells,
    compact = false,
    defer = false,
    rural = undefined,
    gpu = false,
    budget,
    mapped,
    shadows
) {
    const group = new THREE.Group();
    group.name =
        world.data.airfieldLabel ||
        world.data.airfield ||
        'Saint-Cyr – Versailles';
    const groundRelief =
        (!gpu || !world.data.city) && detailRegion(world)
            ? createReliefCanvas(world)
            : undefined;
    const city = world.data.buildingStream ?? world.data.city;
    const surface =
        world.data.city?.surface ??
        createGeographicCanvas(
            world,
            compact ? 3072 : 4096,
            false,
            groundRelief
        );
    const texture = new THREE.CanvasTexture(surface);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    bindGroundPages(texture);
    const centerX = (world.minX + world.maxX) / 2;
    const centerZ = (world.minZ + world.maxZ) / 2;
    const stream = world.elevationStream;
    const quaysGroup = new THREE.Group();
    // Compact authored charts have hand-cut rivers, gardens and stadiums.
    // The rolling mesh path never allocates a chart-wide PlaneGeometry.
    function compactSurface() {
        const ground = new THREE.PlaneGeometry(
            world.width,
            world.depth,
            world.terrainSegments ?? 256,
            world.terrainSegments ?? 256
        );
        ground.rotateX(-Math.PI / 2);
        const positions = ground.getAttribute('position');
        for (let i = 0; i < positions.count; i++)
            positions.setY(
                i,
                world.terrainHeight(
                    positions.getX(i) + centerX,
                    positions.getZ(i) + centerZ
                )
            );

        addParisQuays(ground, world, quaysGroup, centerX, centerZ);
        ground.computeVertexNormals();
        let surfaceGeometry = cutStadiumTerrain(
            ground,
            world.stadium
                ? { x: world.stadium.x - centerX, z: world.stadium.z - centerZ }
                : null
        );
        for (const garden of [
            world.trocadero,
            world.invalides,
            world.versailles
        ])
            if (garden)
                surfaceGeometry = cutTerrain(
                    surfaceGeometry,
                    garden.mask.map(([x, z]) => [x - centerX, z - centerZ])
                );

        return { surfaceGeometry, positions };
    }
    const sheet = stream ? undefined : compactSurface();
    const surfaceGeometry =
        sheet?.surfaceGeometry ?? new THREE.BufferGeometry();
    const terrain = new THREE.Mesh(
        surfaceGeometry,
        new THREE.MeshLambertMaterial({ map: texture })
    );
    if (sheet) terrain.position.set(centerX, 0, centerZ);
    terrain.receiveShadow = true;
    if (gpu && rural?.material)
        terrain.material.userData.rural = rural.material;
    const fallback =
        treeCells && !gpu ? parisTrees(world, treeCells, rural) : null;
    const woodland =
        treeCells && gpu
            ? treeDetail(world, treeCells, rural, compact, budget)
            : null;
    const reliefGrid =
        stream && world.data.city?.overview
            ? createDistantTerrain(
                  world,
                  terrain.material,
                  world.data.city.overview
              )
            : undefined;
    const rolling = stream
        ? createTerrainTiles(world, terrain.material, {
              budget,
              mobile: compact,
              bake: reliefGrid?.bake,
              page: stream.page,
              covered: stream.covered,
              parent: stream.parent
          })
        : undefined;
    if (rolling) group.userData.terrainTiles = rolling;
    let lastView = 0;
    const selectTerrain =
        !rolling && gpu
            ? terrainVisibility(
                  terrain.geometry,
                  world.terrainSegments ?? 256,
                  terrain.position
              )
            : null;
    const frustum = new THREE.Frustum(),
        vp = new THREE.Matrix4();
    /** @param {THREE.PerspectiveCamera} camera @param {number} pixels */
    group.userData.updateView = (
        camera,
        pixels,
        dual = false,
        focus = camera.position,
        keepPilot = false
    ) => {
        if (rolling && stream) {
            const pilot = keepPilot ? focus : undefined;
            stream.view(camera.position.x, camera.position.z, pilot);
            const now = performance.now();
            rolling.update(
                camera,
                pixels,
                focus,
                Math.min(0.1, (now - lastView) / 1000),
                pilot
            );
            reliefGrid?.update(camera.position, rolling.visible);
            lastView = now;
        }
        camera.updateMatrixWorld(true);
        frustum.setFromProjectionMatrix(
            vp.multiplyMatrices(
                camera.projectionMatrix,
                camera.matrixWorldInverse
            ),
            camera.coordinateSystem
        );
        selectTerrain?.(dual ? null : frustum);
        woodland?.update(camera.position, pixels, frustum);
    };
    group.userData.disposeDetail = () => {
        rolling?.dispose();
        reliefGrid?.dispose();
        rural?.close();
        woodland?.dispose();
        woodland?.group.children.forEach((m) => {
            if (m instanceof THREE.InstancedMesh) m.dispose();
        });
    };
    if (groundRelief) terrain.userData.groundRelief = groundRelief;
    if (rolling) {
        terrain.visible = false;
        // Keep the material handle at child 0 for ground and road shaders.
    }
    group.add(terrain);
    if (rolling) group.add(rolling.group);
    if (reliefGrid) group.add(reliefGrid.mesh);
    if (fallback) group.add(fallback.group);
    if (woodland) group.add(woodland.group);
    if (quaysGroup.children.length) group.add(quaysGroup);
    if (!rolling) {
        // A muted continuation permits unrestricted flight beyond the detailed area.
        // Cut out the detailed region AND its 3 km transition shoulders. A solid
        // plane at -35 m otherwise covers terrain below the departure elevation.
        const rx = world.width / 2 + VIEW_FAR,
            rz = world.depth / 2 + VIEW_FAR;
        const outerShape = new THREE.Shape([
            new THREE.Vector2(-rx, -rz),
            new THREE.Vector2(rx, -rz),
            new THREE.Vector2(rx, rz),
            new THREE.Vector2(-rx, rz)
        ]);
        outerShape.closePath();
        const hx = world.width / 2 + 3000,
            hz = world.depth / 2 + 3000;
        const opening = new THREE.Path([
            new THREE.Vector2(-hx, -hz),
            new THREE.Vector2(hx, -hz),
            new THREE.Vector2(hx, hz),
            new THREE.Vector2(-hx, hz)
        ]);
        opening.closePath();
        outerShape.holes.push(opening);
        const outer = new THREE.Mesh(
            new THREE.ShapeGeometry(outerShape),
            new THREE.MeshLambertMaterial({
                color: world.data.landscape === 'arid' ? 0xa9987a : 0x798861
            })
        );
        outer.name = 'Distant plain outside mapped terrain';
        outer.rotation.x = -Math.PI / 2;
        outer.position.set(centerX, -35, centerZ);
        group.add(outer);
        // Join the detailed tile to the distant plain using the same collision height.
        for (const [cx, cz, w, d] of [
            [world.minX - 1500, centerZ, 3000, world.depth + 6000],
            [world.maxX + 1500, centerZ, 3000, world.depth + 6000],
            [centerX, world.minZ - 1500, world.width, 3000],
            [centerX, world.maxZ + 1500, world.width, 3000]
        ]) {
            const apron = new THREE.PlaneGeometry(w, d, 64, 64);
            apron.rotateX(-Math.PI / 2);
            const points = apron.getAttribute('position');
            for (let i = 0; i < points.count; i++)
                points.setY(
                    i,
                    world.height(points.getX(i) + cx, points.getZ(i) + cz)
                );
            apron.computeVertexNormals();
            const edge = new THREE.Mesh(apron, outer.material);
            edge.position.set(cx, 0, cz);
            group.add(edge);
        }
    }
    /** @typedef {{positions:number[],colors:number[],windows:number[],quads:number[], parts:number[],fronts:import('./parisMansard.js').Front[]}} BuildingBatch */
    const emptyBatch = () => ({
        positions: [],
        colors: [],
        windows: [],
        quads: [],
        parts: [],
        fronts: []
    });
    /** @typedef {import('./geography.js').GeoFeature[]} Features */
    /** @type {Map<string,Features>} */
    const chunks = new Map();
    const boundaries = world.data.features.filter((f) => f.kind === 'airfield');
    // A long runway can place the far shelters well outside the ordinary
    // startup radius. Keep the entire departure field ready for takeoff.
    const departureFields = boundaries.filter((f) =>
        inFeature(world.spawn.x, world.spawn.z, f)
    );
    const bounds = boundaries.map((f) => {
        const xs = f.points.map((p) => p[0]),
            zs = f.points.map((p) => p[1]);
        return {
            f,
            left: Math.min(...xs),
            right: Math.max(...xs),
            north: Math.min(...zs),
            south: Math.max(...zs)
        };
    });
    const luxeuil = Boolean(world.data.airfield?.includes('LFSX'));
    const paris =
        !!world.data.centralSeine ||
        Boolean(world.data.airfield?.includes('LFPB'));
    const mehrabad = isMehrabad(world.data);
    const closeBuildings = world.data.landscape === 'arid' || mehrabad;
    const regional = !paris && !closeBuildings;

    const militaryAprons = mehrabad
        ? world.data.features.filter((f) =>
              MEHRABAD_MILITARY_APRONS.includes(f.id)
          )
        : [];

    const streamedDistricts = !paris && (!!city || (compact && closeBuildings));
    let detailedBuildings = 0;
    const landmarkSources = world.replacedLandmarks;

    const fittings = !paris && treeCells ? roofFittings(closeBuildings) : null;
    if (fittings) group.add(fittings.group);
    const roofDetails = paris ? createParisRoofDetails() : null;
    if (roofDetails) group.add(roofDetails.group);
    /** @param {import('./geography.js').GeoFeature} f @param {BuildingBatch} chunk */
    function appendBuilding(f, chunk) {
        if (isBoat(f, world.quays)) {
            appendBoat(f, chunk, world.quays?.water ?? world.height);
            return;
        }
        const ring = f.points.slice(0, -1);
        const x = ring.reduce((s, p) => s + p[0], 0) / ring.length;
        const z = ring.reduce((s, p) => s + p[1], 0) / ring.length;
        if (airfieldBuilding(f, boundaries)) {
            appendAirfieldBuilding(
                f,
                world,
                chunk,
                luxeuil || nearMilitaryApron(f, militaryAprons)
            );
            while (chunk.windows.length < chunk.positions.length)
                chunk.windows.push(0);
            detailedBuildings++;
            return;
        }
        const stadiumBoundary =
            world.stadium && STADIUM_BOUNDARIES.includes(f.id);
        const style =
            !stadiumBoundary && closeBuildings && !f.palace
                ? dryBuildingStyle(f, mehrabad)
                : null;
        const lightSeed =
            stadiumBoundary ||
            f.palace ||
            bounds.some(
                (b) =>
                    x >= b.left &&
                    x <= b.right &&
                    z >= b.north &&
                    z <= b.south &&
                    inFeature(x, z, b.f)
            )
                ? 0
                : buildingLightSeed(f.id, style?.type || f.buildingType);
        const contour = ring.map((p) => new THREE.Vector2(p[0], p[1]));
        const holes = f.holes.map((h) =>
            h.slice(0, -1).map((p) => new THREE.Vector2(p[0], p[1]))
        );
        const triangles = THREE.ShapeUtils.triangulateShape(contour, holes);
        const all = [...ring, ...f.holes.flatMap((h) => h.slice(0, -1))];
        const roofEdges =
            closeBuildings && !f.palace
                ? roofBoundaryEdges([
                      ring,
                      ...f.holes.map((h) => h.slice(0, -1))
                  ])
                : null;
        const area =
            Math.abs(
                ring.reduce((sum, p, i) => {
                    const q = ring[(i + 1) % ring.length];
                    return sum + p[0] * q[1] - q[0] * p[1];
                }, 0)
            ) / 2;
        const parisStyle =
            paris && !f.palace ? parisBuildingStyle(f, x, z, area) : null;
        const local =
            regional && !f.palace
                ? regionalBuildingStyle(f, x, z, area, !world.versailles)
                : null;
        const finish = parisStyle ?? local;
        const ridge = local?.pitch
            ? planRidge(ring, local.pitch, f.height || 8)
            : null;
        const mansard =
            local?.mansard ||
            (parisStyle?.pitched && parisMansardCandidate(f, x, z, area))
                ? planMansard(
                      all,
                      [ring.length, ...holes.map((h) => h.length)],
                      triangles
                  )
                : null;
        const roofUV =
            finish && !mansard && !ridge
                ? parisRoofCoordinates(
                      all,
                      ring.length,
                      parisStyle?.pitched ?? false
                  )
                : null;
        const facadeSeed =
            lightSeed ||
            (finish?.windows ||
            (!stadiumBoundary &&
                closeBuildings &&
                !f.palace &&
                area < 1500 &&
                ![
                    'industrial',
                    'warehouse',
                    'hangar',
                    'shed',
                    'garage',
                    'garages'
                ].includes(style?.type || f.buildingType || ''))
                ? unlitFacadeSeed(f.id)
                : 0);
        const windowSeed =
            gpu && !f.palace && !stadiumBoundary && !f.aeroway
                ? facadeStyle(
                      f.id,
                      style?.type || f.buildingType || '',
                      f.height || 8,
                      area,
                      facadeSeed
                  )
                : facadeSeed;
        const base = buildingBase(f, world),
            top = base + (f.height || 8) - (mansard?.rise ?? ridge?.rise ?? 0);
        // Fittings belong to the finished mesh. An interrupted or evicted
        // district must never leave an orphaned rooftop in the spatial index.
        if (!mansard && fittings && !mapped?.[f.id])
            fittings.register(
                chunk.parts,
                f,
                x,
                z,
                top,
                area,
                ridge?.rise ?? 0
            );
        const wall = new THREE.Color(
            f.palace ? 0xe8d1a1 : (finish?.wall ?? style?.wall ?? 0xc6bc9f)
        );
        const roof = new THREE.Color(
            f.palace
                ? 0x696e79
                : style
                  ? style.roof
                  : finish
                    ? finish.roof
                    : f.id.charCodeAt(2) % 3 === 0
                      ? 0x8f6652
                      : 0x777d79
        );
        if (finish) {
            wall.multiplyScalar(finish.district);
            roof.multiplyScalar(finish.district);
        }
        /** @param {number[]} a @param {number[]} b @param {number[]} c @param {THREE.Color} color @param {number[]} [windows] */
        const tri = (a, b, c, color, windows = [0, 0, 0, 0, 0, 0, 0, 0, 0]) => {
            chunk.positions.push(...a, ...b, ...c);
            chunk.windows.push(...windows);
            // Ambient light reaches street level less readily than the eaves.
            for (let k = 0; k < 3; k++) {
                const shade =
                    (finish || style) &&
                    color === wall &&
                    (k === 0 ? a : k === 1 ? b : c)[1] < top
                        ? parisStyle
                            ? 0.39
                            : style
                              ? 0.6
                              : 0.48
                        : 1;
                chunk.colors.push(
                    color.r * shade,
                    color.g * shade,
                    color.b * shade
                );
            }
        };
        if (ridge) appendRidge(ridge, top, roof, wall, tri);
        else if (mansard)
            appendMansard(
                mansard,
                all,
                ring.length,
                triangles,
                top,
                roof,
                tri,
                chunk.fronts
            );
        else
            for (const t of triangles) {
                const pts = t.map((i) => [all[i][0], top, all[i][1]]);
                tri(
                    pts[2],
                    pts[1],
                    pts[0],
                    roof,
                    roofUV
                        ? [...roofUV[t[2]], ...roofUV[t[1]], ...roofUV[t[0]]]
                        : roofEdges
                          ? roofBoundaryData(all, t, roofEdges)
                          : undefined
                );
            }
        for (const r of [ring, ...f.holes.map((h) => h.slice(0, -1))])
            for (let i = 0; i < r.length; i++) {
                const a = r[i],
                    b = r[(i + 1) % r.length];
                const bottom =
                    Math.min(
                        base,
                        world.height(a[0], a[1]),
                        world.height(b[0], b[1])
                    ) - 1;
                const lengthForWindows = Math.hypot(b[0] - a[0], b[1] - a[1]);
                const seed =
                    lengthForWindows >= 4 && top - base >= 3 ? windowSeed : 0;
                const uvBottom = bottom - base,
                    uvTop = Math.max(1, Math.floor((top - base) / 3.2)) * 3.2;
                tri(
                    [a[0], bottom, a[1]],
                    [b[0], bottom, b[1]],
                    [b[0], top, b[1]],
                    wall,
                    [
                        0,
                        uvBottom,
                        seed,
                        lengthForWindows,
                        uvBottom,
                        seed,
                        lengthForWindows,
                        uvTop,
                        seed
                    ]
                );
                if (streamedDistricts && !f.palace) {
                    // Two triangles on a wall share color, normal and UVs at
                    // both diagonal endpoints. Keep only the fourth vertex.
                    chunk.quads.push(chunk.positions.length / 3 - 3);
                    chunk.positions.push(a[0], top, a[1]);
                    chunk.colors.push(wall.r, wall.g, wall.b);
                    chunk.windows.push(0, uvTop, seed);
                } else
                    tri(
                        [a[0], bottom, a[1]],
                        [b[0], top, b[1]],
                        [a[0], top, a[1]],
                        wall,
                        [
                            0,
                            uvBottom,
                            seed,
                            lengthForWindows,
                            uvTop,
                            seed,
                            0,
                            uvTop,
                            seed
                        ]
                    );
                if (f.palace) {
                    const dx = b[0] - a[0],
                        dz = b[1] - a[1],
                        length = Math.hypot(dx, dz);
                    if (length < 1) continue;
                    const nx = (-dz / length) * 0.08,
                        nz = (dx / length) * 0.08;
                    const gold = new THREE.Color(0xc5a45c),
                        glass = new THREE.Color(0x3b535d);
                    const quad = (
                        /** @type {number} */ u,
                        /** @type {number} */ v,
                        /** @type {number} */ y,
                        /** @type {number} */ h,
                        /** @type {THREE.Color} */ color
                    ) => {
                        const p = [a[0] + dx * u + nx, y, a[1] + dz * u + nz],
                            q = [a[0] + dx * v + nx, y, a[1] + dz * v + nz];
                        tri(p, q, [q[0], y + h, q[2]], color);
                        tri(p, [q[0], y + h, q[2]], [p[0], y + h, p[2]], color);
                    };
                    quad(0, 1, top - 0.65, 0.65, gold);
                    for (let t = 3; t < length - 2; t += 5)
                        for (let floor = 0; floor < 3; floor++)
                            quad(
                                (t - 0.85) / length,
                                (t + 0.85) / length,
                                base + 1.5 + floor * 3,
                                1.9,
                                glass
                            );
                }
            }
    }
    const material = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide
    });
    addBuildingWindowShader(material);
    if (paris || regional) {
        if (city || paris || luxeuil) addRegionDistanceFade(material);
        addParisBuildingDetail(material);
    }
    if (closeBuildings) {
        addRegionDistanceFade(material);
        addCloseBuildingDetail(material);
    }
    const landmarks = world.parisSites.length
        ? createParisLandmarks(world, defer)
        : createTehranLandmarks(world, defer);
    group.add(landmarks);
    if (world.playingFields) group.add(sportsMeshes(world.playingFields));
    /** @param {BuildingBatch} c @param {number} [x] @param {number} [z] @param {number} [y] */
    function buildingMesh(c, x, z, y) {
        const local = localBatch(c.positions, x, z, y);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
            'position',
            new THREE.BufferAttribute(local.position, 3)
        );
        geometry.setAttribute(
            'color',
            new THREE.Float32BufferAttribute(c.colors, 3)
        );
        geometry.setAttribute(
            'buildingWindow',
            new THREE.Float32BufferAttribute(c.windows, 3)
        );
        if (c.quads.length) {
            const count = c.positions.length / 3;
            const indices =
                count > 65535
                    ? new Uint32Array(count + 2 * c.quads.length)
                    : new Uint16Array(count + 2 * c.quads.length);
            let j = 0,
                q = 0;
            for (let i = 0; i < count; ) {
                if (i === c.quads[q]) {
                    indices[j++] = i;
                    indices[j++] = i + 1;
                    indices[j++] = i + 2;
                    indices[j++] = i;
                    indices[j++] = i + 2;
                    indices[j++] = i + 3;
                    q++;
                    i += 4;
                } else indices[j++] = i++;
            }
            geometry.setIndex(new THREE.BufferAttribute(indices, 1));
        }
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        roofDetails?.register(geometry, c.fronts, local);
        fittings?.attach(geometry, c.parts);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.position.set(local.x, local.y, local.z);
        mesh.name = 'Buildings · spatial batch';
        return mesh;
    }
    /** @type {Map<string,import('./geography.js').GeoFeature[]>} */
    const tiles = new Map();
    /** @type {Map<string,Features>} */
    const distant = new Map();
    const skylineCells = new Set();
    for (const f of world.data.features) {
        if (
            f.kind !== 'building' ||
            landmarkSources.has(f.id) ||
            f.points.length < 4
        )
            continue;
        const ring = f.points.slice(0, -1);
        const x = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
        const z = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
        if (mapped && Object.hasOwn(mapped, f.id)) {
            // Keep the original footprint and collision. Only replace this
            // building's mesh, in local metres around its foundation.
            const batch = emptyBatch();
            appendBuilding(f, batch);
            batch.fronts.length = 0;
            const mesh = buildingMesh(batch, x, z, buildingBase(f, world));
            mesh.userData.landmark = mapped[f.id];
            landmarks.add(mesh);
            continue;
        }
        const tile = Math.floor(x / DISTRICT) + ',' + Math.floor(z / DISTRICT);
        // Keep skyline footprints ready for turns, but allocate their
        // vertex buffers only within the existing regional fade range.
        if (
            city &&
            Math.hypot(x - world.spawn.x, z - world.spawn.z) > 2000 &&
            !airfieldBuilding(f, departureFields)
        ) {
            const list = distant.get(tile) ?? [];
            list.push(f);
            distant.set(tile, list);
            continue;
        }
        const skyline = Math.floor(x / 360) + ',' + Math.floor(z / 360);
        if (
            !city &&
            (paris || streamedDistricts) &&
            !f.palace &&
            !f.aeroway &&
            (f.height || 0) < 52 &&
            skylineCells.has(skyline) &&
            (!streamedDistricts ||
                (Math.hypot(x - world.spawn.x, z - world.spawn.z) > 2000 &&
                    !airfieldBuilding(f, boundaries)))
        ) {
            const list = tiles.get(tile);
            if (list) list.push(f);
            else tiles.set(tile, [f]);
        } else {
            if (paris || streamedDistricts) skylineCells.add(skyline);
            // The sparse Paris skyline keeps only a few buildings in each
            // streaming cell. Batch those permanent meshes in larger blocks.
            // Tehran has more permanent buildings, so use smaller blocks
            // there to retain tight frustum and shadow culling.
            const blockSize = paris ? 1500 : closeBuildings ? 1000 : 500;
            const block =
                Math.floor(x / blockSize) + ',' + Math.floor(z / blockSize);
            const features = chunks.get(block) || [];
            chunks.set(block, features);
            features.push(f);
        }
    }
    // Keep references until each block is ready to pack. Never hold a city's
    // unpacked JS vertex arrays alongside the finished GPU attributes.
    for (const features of chunks.values()) {
        const batch = emptyBatch();
        for (const f of features) appendBuilding(f, batch);
        group.add(buildingMesh(batch));
    }
    if (paris || streamedDistricts) {
        const streamedMaterial = () => {
            const m = new THREE.MeshLambertMaterial({
                vertexColors: true,
                side: THREE.DoubleSide
            });
            addBuildingWindowShader(m, material.userData.townNightIntensity);
            addRegionDistanceFade(m, true);
            if (closeBuildings) addCloseBuildingDetail(m);
            else addParisBuildingDetail(m);
            return m;
        };
        const regionalSkin = streamedMaterial();
        // A single dense tile can exceed the frame budget on its own.
        // Yield between buildings and publish only complete batches.
        /** @param {THREE.MeshLambertMaterial} skin */
        function builder(skin) {
            /** @type {WeakMap<Features,{batch:BuildingBatch,next:number}>} */
            const jobs = new WeakMap();
            return (
                /** @type {Features} */ features,
                /** @type {number} */ deadline
            ) => {
                let job = jobs.get(features);
                if (!job) {
                    job = { batch: emptyBatch(), next: 0 };
                    jobs.set(features, job);
                }
                const { batch } = job;
                while (job.next < features.length) {
                    appendBuilding(unpackBuilding(features[job.next++]), batch);
                    if (job.next % 8 === 0 && performance.now() >= deadline)
                        return;
                }
                jobs.delete(features);
                const mesh = buildingMesh(batch);
                mesh.material = skin;
                if (skin === material) return mesh;
                const born = new Float32Array(
                    mesh.geometry.attributes.position.count
                ).fill(performance.now() / 1000);
                mesh.geometry.setAttribute(
                    'buildingBorn',
                    new THREE.BufferAttribute(born, 1)
                );
                if (!streamedDistricts) shadows?.register(mesh, features);
                return mesh;
            };
        }
        const districts =
            streamedDistricts && city && gpu
                ? districtStream(
                      tiles,
                      builder(regionalSkin),
                      regionalSkin,
                      world,
                      group,
                      shadows
                  )
                : null;
        if (districts) group.userData.disposeDistricts = districts.dispose;
        const stream =
            districts ??
            createParisBuildingStream(tiles, builder(regionalSkin));
        const horizon = city
            ? createParisBuildingStream(distant, builder(material))
            : null;
        if (horizon) {
            horizon.group.name = 'Regional skyline';
            group.add(horizon.group);
        }
        // Sparse skyline anchors use the same material and range as permanent
        // airport silhouettes, with separate ownership from ordinary districts.
        /** @type {Map<string,Features>} */
        const anchors = new Map();
        const anchorStream = city
            ? createParisBuildingStream(anchors, builder(material))
            : null;
        if (anchorStream) {
            anchorStream.group.name = 'Regional skyline pages';
            group.add(anchorStream.group);
            city?.register(
                'a',
                (/** @type {import('./cityStream.js').Blocks} */ blocks) => {
                    for (const [key, features] of Object.entries(blocks))
                        anchors.set(key, features);
                    anchorStream.invalidate();
                    return () => {
                        for (const key of Object.keys(blocks))
                            anchors.delete(key);
                        anchorStream.invalidate();
                    };
                }
            );
        }
        city?.register(
            'b',
            (/** @type {import('./cityStream.js').Blocks} */ blocks) => {
                for (const [key, features] of Object.entries(blocks))
                    tiles.set(key, features);
                stream.invalidate();
                return () => {
                    for (const key of Object.keys(blocks)) tiles.delete(key);
                    stream.invalidate();
                };
            }
        );
        const loadArea = (
            /** @type {import('./cityStream.js').Position} */ position,
            /** @type {string} */ quality,
            /** @type {number} */ range
        ) => {
            city?.update(
                position,
                range,
                quality !== 'low',
                group.userData.streamVelocity,
                group.userData.pilotPosition,
                group.userData.followPreview
            );
            if (horizon) {
                const tier =
                    quality === 'low'
                        ? 'low'
                        : quality === 'balanced'
                          ? 'balanced'
                          : 'high';
                // The distant batches share the resident building material.
                const reach = REGIONAL_BUILDING_RANGES[tier];
                material.userData.regionDetailRange.value = reach;
                horizon.update(position, quality, reach);
                anchorStream?.update(position, quality, reach);
            }
            stream.update(position, quality, range);
        };
        if (streamedDistricts) {
            stream.group.name = 'Regional neighbourhoods';
            group.add(stream.group);
            /** @param {{x:number,y:number,z:number}} position @param {string} quality */
            group.userData.updateNeighbourhoods = (
                position,
                quality,
                now = performance.now() / 1000
            ) => {
                const tier =
                    quality === 'low'
                        ? 'low'
                        : quality === 'balanced'
                          ? 'balanced'
                          : 'high';
                const range = REGIONAL_BUILDING_RANGES[tier];
                regionalSkin.userData.regionDetailRange.value = range;
                if (regionalSkin.userData.closeBuildingRange)
                    regionalSkin.userData.closeBuildingRange.value =
                        CLOSE_BUILDING_RANGES[tier].map(
                            (n) => n * (group.userData.detailScale ?? 1)
                        );
                regionalSkin.userData.buildingClock.value = now;
                loadArea(position, quality, range);
                if (
                    shadows &&
                    position.y - world.height(position.x, position.z) < 360
                )
                    shadows.contacts.update(position, now, stream.group);
            };
        } else {
            if (!sheet)
                throw Error(
                    'Local Paris geometry requires its authored terrain'
                );
            const localSkin = streamedMaterial();
            const local = createParisLocalBuildings(
                world,
                landmarkSources,
                builder(localSkin),
                Float32Array.from(
                    { length: (world.terrainSegments + 1) ** 2 },
                    (_, i) => sheet.positions.getY(i)
                ),
                localSkin
            );
            group.add(stream.group, local.group);
            group.userData.disposeDistricts = local.dispose;

            /** @param {{x:number,y:number,z:number}} position @param {string} quality */
            group.userData.updateNeighbourhoods = (
                position,
                quality,
                now = performance.now() / 1000
            ) => {
                regionalSkin.userData.buildingClock.value =
                    localSkin.userData.buildingClock.value = now;
                const detail =
                    CLOSE_BUILDING_RANGES[
                        quality === 'low'
                            ? 'low'
                            : quality === 'balanced'
                              ? 'balanced'
                              : 'high'
                    ];
                regionalSkin.userData.closeBuildingRange.value =
                    localSkin.userData.closeBuildingRange.value = detail.map(
                        (n) => n * (group.userData.detailScale ?? 1)
                    );
                const pixels = group.userData.focalPixels ?? 704;
                const range =
                    (quality === 'low'
                        ? 720
                        : quality === 'high'
                          ? 1250
                          : 1000) *
                    Math.min(1.45, Math.max(1, Math.sqrt(pixels / 920)));
                localSkin.userData.regionDetailRange.value = range;
                regionalSkin.userData.regionDetailRange.value =
                    quality === 'low' ? 2000 : quality === 'high' ? 4300 : 3100;
                loadArea(
                    position,
                    quality,
                    regionalSkin.userData.regionDetailRange.value
                );
                local.update(position, range, pixels);
                if (
                    shadows &&
                    position.y - world.height(position.x, position.z) < 360
                )
                    shadows.contacts.update(
                        position,
                        now,
                        stream.group,
                        local.group
                    );
                roofDetails?.update(position, quality, now);
                landmarks.userData.updateArchitecture(position, quality);
                world.quays?.bridges.update(position, quality);
            };
            stream.update(world.spawn, 'balanced');
        }
    } else if (world.parisSites.length) {
        group.userData.updateNeighbourhoods =
            landmarks.userData.updateArchitecture;
    }
    if (!paris && treeCells) {
        const previous = group.userData.updateNeighbourhoods;
        /** @param {{x:number,y:number,z:number}} position @param {string} quality */
        group.userData.updateNeighbourhoods = (
            position,
            quality,
            now = performance.now() / 1000
        ) => {
            previous?.(position, quality, now);

            fittings?.update(position, quality);
        };
    }
    group.add(world.districts.group, world.crossings.group);
    const updateArea = group.userData.updateNeighbourhoods;
    /** @param {{x:number,y:number,z:number}} position @param {string} quality @param {number} now */
    group.userData.updateNeighbourhoods = (position, quality, now) => {
        updateArea?.(position, quality, now);
        fallback?.update(position, quality, group.userData.detailScale);
        world.districts.update(position, quality);
    };
    // Reproducible woodland; one combined canopy/trunk geometry, batched by 750 m cell.
    let seed = 116;
    const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    const tehranVegetation = mehrabad;
    // Spend the hidden trunk caps on rounded crowns in the two woodland regions.
    const canopy = regional
        ? new THREE.SphereGeometry(0.4, 7, 4)
        : tehranVegetation || paris
          ? new THREE.SphereGeometry(0.4, 6, 4)
          : new THREE.ConeGeometry(0.4, 0.8, 6);
    if (tehranVegetation || paris || regional)
        canopy.scale(1, luxeuil ? 1.1 : 0.85, 0.9);
    // Break up the perfect sphere without opening a seam at longitude zero.
    const crown = canopy.attributes.position;
    for (let i = 0; i < crown.count; i++) {
        const x = crown.getX(i),
            z = crown.getZ(i),
            y = crown.getY(i);
        const scale =
            1 + 0.09 * Math.sin(x * 23 + y * 15) * Math.cos(z * 18 - x * 9);
        crown.setXYZ(i, x * scale, y * scale, z * scale);
    }
    canopy.computeVertexNormals();
    canopy.translate(0, 0.6, 0);
    const trunk = new THREE.CylinderGeometry(0.025, 0.035, 0.6, 5, 1, regional);
    trunk.translate(0, 0.3, 0);
    for (const [
        geometry,
        hex
    ] of /** @type {[THREE.BufferGeometry,number][]} */ ([
        [canopy, luxeuil ? 0x485a3e : regional ? 0x55623f : 0x3d653c],
        [trunk, 0x6c5640]
    ])) {
        const color = new THREE.Color(hex);
        const colors = new Float32Array(
            geometry.getAttribute('position').count * 3
        );
        for (let i = 0; i < colors.length; i += 3) {
            const shade =
                regional && geometry === canopy
                    ? 0.55 +
                      geometry.getAttribute('position').getY(i / 3) * 0.64
                    : 1;
            colors.set([color.r * shade, color.g * shade, color.b * shade], i);
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    const treeGeometry = mergeGeometries([canopy, trunk]);
    if (!treeGeometry) throw new Error('Tree geometry unavailable');
    canopy.dispose();
    trunk.dispose();
    const treeMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
    /** @type {THREE.Mesh[]} */
    const trees = [];
    /** @param {number} x @param {number} z */
    function plantTree(x, z) {
        const y = world.height(x, z);
        // Sample at the roots. A metre above ground misses shallow water.
        const obstacle = world.obstacle(x, z, y + 0.5);
        if (obstacle === 'building') return;
        // Keep subsequent seeded trees in place when a wet site is skipped.
        const h = (tehranVegetation ? 7 : 8) + random() * 10;
        const sx = tehranVegetation ? 0.8 + random() * 0.4 : 1;
        const sz = tehranVegetation ? 0.8 + random() * 0.4 : 1;
        const yaw = tehranVegetation ? random() * Math.PI * 2 : 0;
        if (obstacle === 'water' || world.versailles?.local(x, z)) return;
        const tree = new THREE.Mesh(treeGeometry, treeMaterial);
        tree.position.set(x, y, z);
        tree.scale.set(h * sx, h, h * sz);
        tree.rotation.y = regional ? (x + z) % (2 * Math.PI) : yaw;
        group.add(tree);
        trees.push(tree);
    }
    if (!treeCells && (tehranVegetation || luxeuil || world.data.landscape)) {
        const cells = woodlandSchedule(world);
        const clear = vegetationClearance(
            world.data.features,
            !tehranVegetation
        );
        // Spread each polygon's area-weighted candidate budget across all passes.
        // Stable phases give small polygons a chance before the global cap too.
        for (let pass = 0; pass < 900 && trees.length < 9000; pass++)
            for (const features of cells)
                for (const {
                    f,
                    minX,
                    maxX,
                    minZ,
                    maxZ,
                    count,
                    phase
                } of features) {
                    if (
                        (pass * count + phase) % 900 < 900 - count ||
                        trees.length >= 9000
                    )
                        continue;
                    const x = minX + random() * (maxX - minX),
                        z = minZ + random() * (maxZ - minZ);
                    if (
                        !inFeature(x, z, f) ||
                        !clear(x, z) ||
                        world.onRunway(x, z)
                    )
                        continue;
                    plantTree(x, z);
                }
    } else if (!treeCells) {
        for (const f of world.data.features.filter(
            (f) => f.kind === 'forest'
        )) {
            const xs = f.points.map((p) => p[0]),
                zs = f.points.map((p) => p[1]);
            const minX = Math.max(world.minX, Math.min(...xs)),
                maxX = Math.min(world.maxX, Math.max(...xs)),
                minZ = Math.max(world.minZ, Math.min(...zs)),
                maxZ = Math.min(world.maxZ, Math.max(...zs));
            const count = Math.min(
                900,
                Math.floor(((maxX - minX) * (maxZ - minZ)) / 1400)
            );
            for (let i = 0; i < count && trees.length < 9000; i++) {
                const x = minX + random() * (maxX - minX),
                    z = minZ + random() * (maxZ - minZ);
                if (!inFeature(x, z, f) || world.onRunway(x, z)) continue;
                plantTree(x, z);
            }
        }
    }
    for (const [x, z] of world.data.esplanadeTrees || []) {
        const tree = new THREE.Mesh(treeGeometry, treeMaterial);
        tree.position.set(x, world.height(x, z), z);
        const h = 7 + random() * 3;
        tree.scale.set(h * 0.76, h, h * 0.76);
        trees.push(tree);
        group.add(tree);
    }
    instanceStaticScenery(group, trees, 750);
    // White threshold boards make the grass runway readable at low altitude.
    const boardGeometry = new THREE.BoxGeometry(2, 0.25, 2),
        boardMaterial = new THREE.MeshBasicMaterial({ color: 0xfff7df });
    const boards = [];
    for (const runway of world.runways) {
        if (pavedAirfieldSurface(runway, pavedAirfieldDefault(world.data)))
            continue;
        const a = runway.points[0],
            b = runway.points[runway.points.length - 1],
            dx = b[0] - a[0],
            dz = b[1] - a[1],
            length = Math.hypot(dx, dz),
            w = (runway.width || 50) / 2;
        for (let t = 0; t <= length; t += 80)
            for (const side of [-1, 1]) {
                const x = a[0] + (dx * t) / length - (dz / length) * w * side,
                    z = a[1] + (dz * t) / length + (dx / length) * w * side;
                const marker = new THREE.Mesh(boardGeometry, boardMaterial);
                marker.position.set(x, world.height(x, z) + 0.2, z);
                group.add(marker);
                boards.push(marker);
            }
    }
    instanceStaticScenery(group, boards, 500);
    // Only fixtures on explicitly mapped landing-light rows; no dynamic point lights.
    const lightGeometry = new THREE.BoxGeometry(0.6, 0.45, 0.6);
    const lightMaterial = new THREE.MeshBasicMaterial({ color: 0xffe7b0 });
    const lights = [];
    for (const f of world.data.features.filter(
        (f) => f.kind === 'airfieldLight'
    )) {
        for (let i = 1; i < f.points.length; i++) {
            const a = f.points[i - 1],
                b = f.points[i],
                length = Math.hypot(b[0] - a[0], b[1] - a[1]);
            const count = Math.max(1, Math.ceil(length / 6));
            for (let j = 0; j <= count; j++) {
                const x = a[0] + ((b[0] - a[0]) * j) / count,
                    z = a[1] + ((b[1] - a[1]) * j) / count;
                const light = new THREE.Mesh(lightGeometry, lightMaterial);
                light.position.set(x, world.height(x, z) + 0.35, z);
                group.add(light);
                lights.push(light);
            }
        }
    }
    if (lights.length) instanceStaticScenery(group, lights, 500);
    else {
        lightGeometry.dispose();
        lightMaterial.dispose();
    }
    if (!boards.length) {
        boardGeometry.dispose();
        boardMaterial.dispose();
    }
    group.userData.summary = {
        detailedAirfieldBuildings: detailedBuildings,
        mappedAirfieldLights: lights.length,
        buildings:
            city?.counts.buildings ??
            world.data.features.filter((f) => f.kind === 'building').length,
        trees: trees.length,
        treeCandidates:
            rural?.manifest.count ??
            city?.counts.trees ??
            (treeCells
                ? Object.values(treeCells).reduce((n, c) => n + c.length, 0)
                : 0),
        buildingBatches: chunks.size
    };
    return group;
}
