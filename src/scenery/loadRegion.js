import { groundLaneIndex } from './groundLanes.js';
import { referenceFrame } from './referenceFrame.js';
import { openTerrainStream } from './terrainStream.js';
import { registerDelivery } from './delivery.js';
import { compactElevation } from './heightPages.js';
import { packPath } from '../regions.js';
import { loadCity, unpack } from './cityStream.js';
import { ruralDetail } from './ruralDetail.js';
import { prepareRegion } from './regionalLife.js';
import { createGeography } from './geography.js';

/** @param {import('../regions.js').Region} spec @param {boolean} stream
 * @param {boolean} compact @param {boolean} gpu @param {import("./sceneryBudget.js").Budget} budget */
export async function loadRegion(spec, stream, compact, gpu, budget) {
    const url = packPath(spec);
    const delivery = spec.delivery && registerDelivery(url, budget);
    try {
        return {
            ...(await load(spec, stream, compact, gpu, budget, url)),
            delivery
        };
    } catch (error) {
        delivery?.dispose();
        throw error;
    }
}
/** @param {import('../regions.js').Region} spec @param {boolean} stream
 * @param {boolean} compact @param {boolean} gpu @param {import("./sceneryBudget.js").Budget} budget @param {string} url */
async function load(spec, stream, compact, gpu, budget, url) {
    const base = import.meta.env.BASE_URL + 'data/' + spec.id + '/';
    const { sources, provider } = spec;
    const paris = provider === 'seine';
    const packaged =
        !!spec.delivery || stream || (!spec.streamed && !!spec.version);
    /** @param {string} name */
    async function read(name) {
        const response = import.meta.env.PROD
            ? await unpack(base + name)
            : await fetch(base + name);
        if (!response.ok)
            throw Error('Unable to load scenery: ' + spec.id + '/' + name);
        return response.json();
    }
    async function fabricImage() {
        const image = new Image();
        image.src = base + 'fabric.png';
        await image.decode();
        return image;
    }
    const [
        loaded,
        elevation,
        fabric,
        seine,
        localLife,
        rural,
        terrain,
        traffic
    ] = await Promise.all([
        packaged ? loadCity(url, compact, budget, gpu) : read(sources.map),
        spec.delivery?.terrain
            ? unpack(url + 'overview').then((r) => r.json())
            : stream && provider === 'overture'
              ? unpack(url + 'elevation').then((r) => r.json())
              : read(sources.elevation),
        !stream && paris ? fabricImage() : null,
        paris ? read('seine.json') : null,
        !packaged && sources.life ? read(sources.life) : null,
        spec.version && spec.delivery?.rural !== false
            ? ruralDetail(url, gpu, budget)
            : undefined,
        spec.delivery?.terrain ? openTerrainStream(url, budget) : undefined,
        spec.id === 'gulf' && packaged
            ? import('../../data/gulf/traffic.json').then(
                  (r) => r.default,
                  () => undefined
              )
            : undefined
    ]);
    const data = packaged ? loaded.region : loaded;
    const life = packaged
        ? loaded.life
        : { trees: {}, land: {}, uses: {}, ...localLife };
    if (traffic && traffic.version === spec.delivery?.version && data.city)
        data.city.laneIndex = groundLaneIndex(traffic.lanes);
    if (rural) life.trees = rural.cells;
    data.airfield = spec.icao;
    data.airfieldLabel = spec.airfield;
    data.regionalSites = true;
    if (!packaged && !paris) prepareRegion(data, life);
    if (fabric) data.fabric = fabric;
    if (seine) data.centralSeine = seine;
    if (terrain) {
        const bounds = terrain.bounds;
        const frame = referenceFrame(data.origin);
        const [south, west, north, east] = data.bounds;
        const a = frame.local(north, west),
            b = frame.local(south, east);
        if (
            terrain.grid.origin.some((n, i) => n !== data.origin[i]) ||
            Math.max(
                Math.abs(a.x - bounds.minX),
                Math.abs(a.z - bounds.minZ),
                Math.abs(b.x - bounds.maxX),
                Math.abs(b.z - bounds.maxZ)
            ) > 0.01
        )
            throw Error('Terrain and scenery grids disagree');
    }
    return {
        life,
        rural,
        world: createGeography(
            data,
            compactElevation(elevation),
            spec.departure,
            terrain
        )
    };
}
