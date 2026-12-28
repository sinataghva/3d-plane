import { elevationAt } from './heightPages.js';
import { referenceFrame } from './referenceFrame.js';
import { COLLISION, sceneryGrid } from './spatial.js';
import { sportsLayout } from './sports.js';
import { regionalCrossings } from './regionalCrossings.js';
import { siteDistricts } from './siteDistricts.js';
import { sitesFor } from './regionalSites.js';
import { versaillesPlan } from './versaillesGardens.js';
import { invalidesPlan } from './invalides.js';
import { gateContains, parisGatePlans } from './parisGates.js';
import { bridgeBuildingSources } from './parisBridgeLandmarks.js';
import { createTrocadero } from './trocadero.js';
import { BOAT_HEIGHT, boatLevel, isBoat } from './boats.js';
import { createParisQuays } from './parisQuays.js';
import { parisLandmarks, parisContains } from './parisLandmarks.js';
import { stadiumRampGroundHeight } from './stadiumExterior.js';
import {
    stadiumBaseHeight,
    stadiumInside,
    STADIUM_BOUNDARIES
} from './azadiStadium.js';
import { miladBaseHeight } from './miladTower.js';
import { createRenderedHeight } from './groundDetail.js';
import { buildingBase } from './buildingFoundation.js';
import {
    isSurfaceFeature,
    isFlowingWater,
    distanceToLine
} from './surfaceFeatures.js';
import { joinAirportRunways } from './runwayLayout.js';
import {
    tehranLandmarks,
    replacedLandmarkSources,
    landmarkContains,
    tabiatApproachHeight
} from './tehranLandmarks.js';
/** @typedef {{id:string,kind:string,deckRise?:number,landUse?:string,name:string,points:number[][],holes:number[][][],line:boolean,width?:number,height?:number,aeroway?:string,icao?:string,surface?:string,lit?:string,buildingType?:string,roof?:string,roofTint?:number,roofShape?:string,palace?:boolean,ref?:string,class?:string,bridge?:string,tunnel?:string,covered?:string,layer?:string,intermittent?:string,railwayType?:string,waterwayType?:string,waterType?:string,gauge?:number,widthEstimated?:boolean,heightEstimated?:boolean,levels?:number,oneway?:string,junction?:string,lanes?:string}} GeoFeature */
/** @typedef {{crossings?:import('./bridgeApproaches.js').Crossing[],tunnelIds?:string[],supplementalStreets?:string,sports?:import('./sports.js').Venue[],city?:import('./cityStream.js').CityStream,buildingStream?:import('./cityStream.js').CityStream,airfield?:string,airfieldLabel?:string,regionalSites?:boolean,mapLevels?:number[],esplanadeTrees?:number[][],centralSeine?:import('./parisQuays.js').SeineCut,fabric?:HTMLImageElement,landscape?:'arid'|'temperate',origin:number[],bounds:number[],features:GeoFeature[],places:{id:number,name:string,kind:string,point:number[]}[],timestamp:string}} GeoData */
/** @typedef {import('./heightPages.js').Elevation} ElevationData */
/** @typedef {ReturnType<typeof createGeography>} Geography */
/** @type {Geography|null} */
let active = null;
export const getGeography = () => active;
/** @param {Geography|null} world */
export function setGeography(world) {
    active = world;
}
/** @param {number} x @param {number} z */
export function groundLevel(x, z) {
    return (active?.height(x, z) ?? 0) + 0.5;
}
/** @param {number} x @param {number} z @param {number[][]} ring */
export function inRing(x, z, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i],
            b = ring[j];
        if (
            a[1] > z !== b[1] > z &&
            x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]
        )
            inside = !inside;
    }
    return inside;
}
/** @param {number} x @param {number} z @param {GeoFeature} f */
export function inFeature(x, z, f) {
    return inRing(x, z, f.points) && !f.holes.some((h) => inRing(x, z, h));
}
/** @param {number} x @param {number} z @param {number[]} a @param {number[]} b */
export function segmentDistance(x, z, a, b) {
    const dx = b[0] - a[0],
        dz = b[1] - a[1],
        l = dx * dx + dz * dz;
    const t = l
        ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l))
        : 0;
    return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
/** @param {GeoData} data @param {GeoFeature[]} runways
 * @param {{icao:string,runwayRef?:string,reverse?:boolean}} [departure] */
function departureStrip(data, runways, departure) {
    const airport = departure
        ? data.features.find(
              (f) => f.icao === departure.icao && f.kind === 'airfield'
          )
        : undefined;
    const candidates = departure
        ? runways.filter(
              (f) =>
                  (!departure.runwayRef || f.ref === departure.runwayRef) &&
                  airport &&
                  f.points.some((p) => inFeature(p[0], p[1], airport))
          )
        : runways;
    if (!candidates.length)
        throw new Error(`Missing departure runway: ${departure?.runwayRef}`);
    const runway = candidates.reduce((a, b) => {
        const length = (/** @type {GeoFeature} */ f) =>
            Math.hypot(
                f.points[f.points.length - 1][0] - f.points[0][0],
                f.points[f.points.length - 1][1] - f.points[0][1]
            );
        return length(a) > length(b) ? a : b;
    });
    const ends = [
        runway.points[0],
        runway.points[runway.points.length - 1]
    ].sort((a, b) => a[0] - b[0]);
    if (departure?.reverse) ends.reverse();
    const a = ends[0],
        b = ends[1],
        length = Math.hypot(b[0] - a[0], b[1] - a[1]);

    return { airport, runway, a, b, length };
}

/** @param {Geography} world @param {import('../regions.js').Region} local */
export function selectDeparture(world, local) {
    const { a, b, length, runway } = departureStrip(
        world.data,
        world.runways,
        local.departure ?? { icao: local.icao }
    );
    const x = a[0] + ((b[0] - a[0]) * 60) / length,
        z = a[1] + ((b[1] - a[1]) * 60) / length;
    world.runway = runway;
    Object.assign(world.spawn, {
        x,
        z,
        y: world.height(x, z) + 0.5,
        yaw: Math.atan2(a[1] - b[1], b[0] - a[0])
    });
}

/** @param {GeoData} data @param {ElevationData} dem
 * @param {{icao:string,runwayRef:string,reverse?:boolean}} [departure]
 * @param {import('./terrainStream.js').TerrainStream} [elevationStream] */
export function createGeography(data, dem, departure, elevationStream) {
    // Local presentation correction from the helicopter-facility reference.
    // Preserve the cached OSM runway tag and its elevation/strip footprint.
    if (data.airfield?.includes('OIII'))
        data = {
            ...data,
            features: data.features.map((f) =>
                f.id === 'w175770956-0'
                    ? {
                          ...f,
                          aeroway: 'helipad',
                          name: 'Helicopter landing site'
                      }
                    : STADIUM_BOUNDARIES.includes(f.id)
                      ? { ...f, height: 2.8 }
                      : f
            )
        };
    if (departure) data = joinAirportRunways(data, departure.icao);
    const { minX, minZ, maxX, maxZ, width, depth, terrainSegments } =
        elevationStream?.bounds ?? sceneryGrid(data, dem.size);
    const terrainRows = elevationStream?.bounds.terrainRows ?? terrainSegments;
    /** @param {number} x @param {number} z */
    const sample = (x, z) => {
        const u = Math.max(
            0,
            Math.min(dem.size - 1.001, ((x - minX) / width) * (dem.size - 1))
        );
        const v = Math.max(
            0,
            Math.min(dem.size - 1.001, ((z - minZ) / depth) * (dem.size - 1))
        );
        const i = Math.floor(u),
            j = Math.floor(v),
            a = u - i,
            b = v - j,
            k = j * dem.size + i;
        return (
            (elevationAt(dem, k) * (1 - a) + elevationAt(dem, k + 1) * a) *
                (1 - b) +
            (elevationAt(dem, k + dem.size) * (1 - a) +
                elevationAt(dem, k + dem.size + 1) * a) *
                b
        );
    };
    const runways = data.features.filter((f) => f.kind === 'runway' && f.line);
    if (!runways.length) throw new Error('World data has no mapped runway');
    const { airport, runway, a, b, length } = departureStrip(
        data,
        runways,
        departure
    );
    const baseElevation =
        elevationStream?.grid.datum ??
        sample((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    // Other Tehran-region airports retain their own elevation instead of being
    // pulled to Mehrabad's altitude. French worlds retain their existing profile.
    const runwayLevels = new Map(
        runways.map((r) => {
            const p = r.points[0],
                q = r.points[r.points.length - 1];
            return [
                r,
                !departure ||
                (airport &&
                    r.points.some((p) => inFeature(p[0], p[1], airport)))
                    ? 0
                    : sample((p[0] + q[0]) / 2, (p[1] + q[1]) / 2) -
                      baseElevation
            ];
        })
    );
    const spawn = {
        x: a[0] + ((b[0] - a[0]) * 60) / length,
        z: a[1] + ((b[1] - a[1]) * 60) / length,
        y: 0.5,
        yaw: Math.atan2(-(b[1] - a[1]), b[0] - a[0])
    };
    /** @type {Map<string,GeoFeature[]>} */
    const cells = new Map();
    const parisSites = parisLandmarks(data);
    const sites = sitesFor(data);
    const landmarks = parisSites.length
        ? parisSites
        : tehranLandmarks(data).filter(
              (l) => !sites.some((s) => s.id === l.id)
          );
    const replacedLandmarks = replacedLandmarkSources(data);
    for (const site of sites)
        for (const id of site.ids) replacedLandmarks.add(id);
    for (const [span] of data.centralSeine?.spans ?? [])
        for (const id of bridgeBuildingSources(span)) replacedLandmarks.add(id);
    for (const l of parisSites) {
        if (l.source) replacedLandmarks.add(l.source);
        for (const id of l.annexes || []) replacedLandmarks.add(id);
    }
    for (const f of data.features.filter(
        (f) =>
            ['building', 'water', 'waterway'].includes(f.kind) &&
            !replacedLandmarks.has(f.id) &&
            isSurfaceFeature(f)
    )) {
        const xs = f.points.map((p) => p[0]),
            zs = f.points.map((p) => p[1]);
        for (
            let ix = Math.floor((Math.min(...xs) - (f.width || 0)) / COLLISION);
            ix <= Math.floor((Math.max(...xs) + (f.width || 0)) / COLLISION);
            ix++
        )
            for (
                let iz = Math.floor(
                    (Math.min(...zs) - (f.width || 0)) / COLLISION
                );
                iz <=
                Math.floor((Math.max(...zs) + (f.width || 0)) / COLLISION);
                iz++
            ) {
                const key = `${ix},${iz}`;
                const list = cells.get(key) || [];
                list.push(f);
                cells.set(key, list);
            }
    }
    const waterLevels = new Map(
        data.features
            .filter(
                (f) =>
                    f.kind === 'water' &&
                    isSurfaceFeature(f) &&
                    !isFlowingWater(f)
            )
            .map((f) => {
                const samples = f.points
                    .map((p) => sample(p[0], p[1]) - baseElevation)
                    .sort((a, b) => a - b);
                return [f, samples[Math.floor(samples.length / 2)]];
            })
    );
    // A water polygon can cross a triangle whose three terrain samples are
    // all on land. Bring the shore vertices to the same level as the interior,
    // tapering back into the DEM over one further cell. Preserve the island
    // mask for both the material and water contact.
    const spacing = Math.hypot(width / terrainSegments, depth / terrainRows);
    /** @type {{f:GeoFeature,level:number,left:number,right:number,north:number,south:number}[]} */
    const shores = [];
    if (data.regionalSites && !data.airfield?.includes('LFPB'))
        for (const [f, level] of waterLevels) {
            if (
                ![
                    'w121376028-0',
                    'r8128152-0',
                    'r6167088-0',
                    'w4263379-0'
                ].includes(f.id)
            )
                continue;
            const xs = f.points.map((p) => p[0]),
                zs = f.points.map((p) => p[1]);
            shores.push({
                f,
                level,
                left: Math.min(...xs) - 2 * spacing,
                right: Math.max(...xs) + 2 * spacing,
                north: Math.min(...zs) - 2 * spacing,
                south: Math.max(...zs) + 2 * spacing
            });
        }
    // A runway must flatten every terrain-grid vertex whose triangle can touch
    // its paved footprint, not just the exact collision centerline. Otherwise
    // the coarse rendered mesh bridges over the flat physics surface.
    const luxeuil = Boolean(data.airfield?.includes('LFSX'));
    const flattenGrid = Boolean(departure) || luxeuil;
    const runwayShoulder = flattenGrid ? spacing + 2 : 20;
    /** @param {number} x @param {number} z */
    const sourceHeight = (x, z) => {
        let h = sample(x, z) - baseElevation;
        const beyond = Math.max(minX - x, x - maxX, minZ - z, z - maxZ, 0);
        if (beyond > 0) {
            const blend = Math.min(1, beyond / 3000);
            return h + (-35 - h) * blend * blend * (3 - 2 * blend);
        }
        for (const lake of shores) {
            if (
                x < lake.left ||
                x > lake.right ||
                z < lake.north ||
                z > lake.south
            )
                continue;
            const distance = distanceToLine(x, z, lake.f.points);
            if (distance >= 2 * spacing) continue;
            const t = Math.max(0, distance / spacing - 1);
            h = lake.level + (h - lake.level) * t * t * (3 - 2 * t);
        }
        let nearest = { distance: Infinity, level: 0, blend: 1 };
        for (const r of runways) {
            const d = segmentDistance(
                x,
                z,
                r.points[0],
                r.points[r.points.length - 1]
            );
            const blend = Math.max(
                0,
                Math.min(
                    1,
                    (d - (r.width || 50) / 2 - runwayShoulder) /
                        (flattenGrid ? 200 : 100)
                )
            );
            const level = runwayLevels.get(r) ?? 0;
            if (departure) {
                const distance = d - (r.width || 50) / 2;
                if (distance < nearest.distance)
                    nearest = { distance, level, blend };
                continue;
            }
            h = level + (h - level) * blend * blend * (3 - 2 * blend);
        }
        if (departure)
            h =
                nearest.level +
                (h - nearest.level) *
                    nearest.blend ** 2 *
                    (3 - 2 * nearest.blend);
        for (const f of cells.get(
            `${Math.floor(x / COLLISION)},${Math.floor(z / COLLISION)}`
        ) || []) {
            if (waterLevels.has(f) && inFeature(x, z, f))
                return waterLevels.get(f) ?? h;
        }
        return h;
    };
    // Jet ground contact follows the visible triangles even across the
    // transition from the level runway to the surrounding taxiways.
    const terrainHeight =
        elevationStream?.height ??
        (luxeuil ||
        departure ||
        data.features.some((f) => f.kind === 'airfield' && f.icao === 'OIII')
            ? createRenderedHeight({
                  terrainSegments,
                  width,
                  depth,
                  minX,
                  minZ,
                  height: sourceHeight
              })
            : sourceHeight);
    /** @param {number} x @param {number} z */
    const groundHeight = (x, z) =>
        x < minX || x > maxX || z < minZ || z > maxZ
            ? sourceHeight(x, z)
            : terrainHeight(x, z);
    const quays = createParisQuays(data, baseElevation, groundHeight);
    const palace = parisSites.find((l) => l.id === 'versailles');
    const versailles = palace ? versaillesPlan(palace, groundHeight) : null;
    const chaillot = parisSites.find((l) => l.id === 'chaillot');
    const trocadero = chaillot
        ? createTrocadero(chaillot, groundHeight(chaillot.x, chaillot.z))
        : null;
    const stadiumLandmark = landmarks.find((l) => l.id === 'stadium');
    const stadium = stadiumLandmark
        ? {
              x: stadiumLandmark.x,
              z: stadiumLandmark.z,
              base: stadiumBaseHeight(
                  groundHeight,
                  stadiumLandmark.x,
                  stadiumLandmark.z
              )
          }
        : null;
    /** The recessed pitch supplies the base contact datum. Stadium tiers and
     * banks have their own obstacle envelope; the terrain renderer cuts out
     * the bowl while preserving the surrounding terrain triangles.
     * @param {number} x @param {number} z */
    const surfaceHeight = (x, z) =>
        trocadero?.height(x, z) ??
        (stadium && stadiumInside(x - stadium.x, z - stadium.z)
            ? stadium.base
            : stadium
              ? stadiumRampGroundHeight(
                    x - stadium.x,
                    z - stadium.z,
                    groundHeight(x, z),
                    stadium.base
                )
              : quays
                ? quays.height(x, z)
                : groundHeight(x, z));
    const parisGates = parisGatePlans(parisSites, surfaceHeight);
    const northGate = parisGates.find((gate) => gate.id === 'invalides');
    const invalides = northGate
        ? invalidesPlan(northGate, surfaceHeight)
        : null;
    const playingFields = data.sports?.length
        ? sportsLayout(data.sports, surfaceHeight)
        : null;
    /** @param {number} x @param {number} z */
    const height = (x, z) =>
        playingFields?.field(x, z) ??
        versailles?.height(x, z) ??
        invalides?.height(x, z) ??
        surfaceHeight(x, z);
    const crossings = regionalCrossings(data, height);
    const districts = siteDistricts(sites, data.features, height);
    // A rotated palace wing can extend well beyond the old 160 m search box.
    const landmarkBounds = landmarks.map((l) => ({
        ...l,
        radius: parisSites.length
            ? Math.max(160, Math.hypot(l.width, l.depth) / 2)
            : 160
    }));
    const landmarkBases = new Map(
        landmarks.map((l) => [
            l.id,
            l.id === 'milad'
                ? miladBaseHeight(height, l.x, l.z)
                : height(l.x, l.z)
        ])
    );
    spawn.y = height(spawn.x, spawn.z) + 0.5;
    /** @param {number} x @param {number} z */
    const onRunway = (x, z) =>
        runways.some(
            (r) =>
                segmentDistance(
                    x,
                    z,
                    r.points[0],
                    r.points[r.points.length - 1]
                ) <=
                (r.width || 50) / 2
        );
    /** @param {number} x @param {number} z @param {number} y @param {number} [clearance] */
    const obstacle = (x, z, y, clearance = 1) => {
        if (playingFields?.obstacle(x, z, y - clearance)) return 'building';
        if (crossings.contains(x, z, y) || districts.contains(x, z, y))
            return 'building';
        if (versailles?.water(x, z, y)) return 'water';
        if (invalides?.obstacle(x, z, y)) return 'building';
        for (const gate of parisGates)
            if (gateContains(gate, x, y, z)) return 'building';
        for (const l of landmarkBounds) {
            if (
                l.id === 'tabiat' &&
                Math.abs(x - l.x) < 300 &&
                Math.abs(z - l.z) < 77
            ) {
                const ground = height(x, z);
                const bank = tabiatApproachHeight(
                    x - l.x,
                    z - l.z,
                    height(l.x, l.z) + 0.1,
                    ground
                );
                if (bank > ground + 0.2 && y <= bank + 0.12) return 'building';
            }
            if (
                Math.abs(x - l.x) <= l.radius &&
                Math.abs(z - l.z) <= l.radius &&
                (parisSites.length ? parisContains : landmarkContains)(
                    l.id,
                    x - l.x,
                    y - (landmarkBases.get(l.id) ?? 0),
                    z - l.z
                )
            )
                return 'building';
        }
        if (x < minX || x > maxX || z < minZ || z > maxZ) return '';
        if (quays?.bridges.contains(x, z, y, clearance)) return 'building';
        if (
            elevationStream?.grid.shore &&
            y <= height(x, z) + 0.7 &&
            elevationStream.sea(x, z)
        )
            return 'water';
        // Paris source footprints precede water polygons at the quays.
        if (
            parisSites.length &&
            (data.buildingStream ?? data.city)?.collision(x, z, y - clearance)
        )
            return 'building';
        for (const f of cells.get(
            `${Math.floor(x / COLLISION)},${Math.floor(z / COLLISION)}`
        ) || []) {
            if (f.kind === 'waterway') {
                if (
                    f.line &&
                    distanceToLine(x, z, f.points) <=
                        ((f.width || 2) *
                            (f.intermittent === 'yes' ? 0.6 : 1)) /
                            2 &&
                    y <= height(x, z) + 0.7 &&
                    (!f.bridge || f.bridge === 'no')
                )
                    return 'water';
                continue;
            }
            if (!inFeature(x, z, f)) continue;
            if (
                f.kind === 'water' &&
                !versailles?.local(x, z) &&
                y <= height(x, z) + 0.7
            )
                return 'water';
            if (f.kind === 'building') {
                if (isBoat(f, quays)) {
                    if (
                        y <
                        boatLevel(f.points, quays?.water ?? height) +
                            BOAT_HEIGHT +
                            clearance
                    )
                        return 'building';
                    continue;
                }
                if (
                    y <
                    buildingBase(f, foundationGround) +
                        (f.height || 8) +
                        clearance
                )
                    return 'building';
            }
        }
        if (
            (data.buildingStream ?? data.city)?.safety?.supplemental(
                x,
                z,
                y - clearance
            )
        )
            return 'building';
        if (
            !parisSites.length &&
            (data.buildingStream ?? data.city)?.collision(x, z, y - clearance)
        )
            return 'building';
        return '';
    };
    const foundationGround = {
        terrainRows,
        terrainSegments,
        width,
        depth,
        minX,
        minZ,
        height
    };
    return {
        data,
        dem,
        elevationStream,
        overviewHeight: sample,
        coarseTerrainHeight: elevationStream?.coarseTerrainHeight,
        terrainRows,
        terrainSegments,
        width,
        depth,
        minX,
        maxX,
        minZ,
        maxZ,
        quays,
        replacedLandmarks,
        districts,
        crossings,
        parisSites,
        parisGates,
        baseElevation,
        frame: referenceFrame(data.origin, baseElevation),
        /** Register collision geometry for the lifetime of the visible local batch.
         * @param {GeoFeature[]} features */
        addLocalBuildings(features) {
            /** @type {[GeoFeature[],GeoFeature,string][]} */ const entries =
                [];
            for (const f of features) {
                const xs = f.points.map((p) => p[0]),
                    zs = f.points.map((p) => p[1]);
                for (
                    let x = Math.floor(Math.min(...xs) / COLLISION);
                    x <= Math.floor(Math.max(...xs) / COLLISION);
                    x++
                )
                    for (
                        let z = Math.floor(Math.min(...zs) / COLLISION);
                        z <= Math.floor(Math.max(...zs) / COLLISION);
                        z++
                    ) {
                        const key = x + ',' + z,
                            list = cells.get(key) || [];
                        if (!cells.has(key)) cells.set(key, list);
                        list.push(f);
                        entries.push([list, f, key]);
                    }
            }
            return () => {
                for (const [list, f, key] of entries) {
                    const i = list.indexOf(f);
                    if (i >= 0) list.splice(i, 1);
                    if (!list.length && cells.get(key) === list)
                        cells.delete(key);
                }
            };
        },
        spawn,
        runways,
        runway,
        height,
        terrainHeight: groundHeight,
        trocadero,
        invalides,
        versailles,
        stadium,
        playingFields,
        onRunway,
        obstacle,
        sample
    };
}
