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
    const base = import.meta.env.BASE_URL + 'data/' + spec.id + '/';
    const { sources, provider } = spec;
    const paris = provider === 'seine';
    const packaged = stream || (!spec.streamed && !!spec.version);
    /** @param {string} name */
    async function read(name) {
        const response = await fetch(base + name);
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
    const [loaded, elevation, fabric, seine, localLife, rural] =
        await Promise.all([
            packaged ? loadCity(url, compact, budget, gpu) : read(sources.map),
            stream && provider === 'overture'
                ? unpack(url + 'elevation').then((r) => r.json())
                : read(sources.elevation),
            !stream && paris ? fabricImage() : null,
            paris ? read('seine.json') : null,
            !packaged && sources.life ? read(sources.life) : null,
            spec.version ? ruralDetail(url, gpu, budget) : undefined
        ]);
    const data = packaged ? loaded.region : loaded;
    const life = packaged
        ? loaded.life
        : { trees: {}, land: {}, uses: {}, ...localLife };
    if (rural) life.trees = rural.cells;
    data.airfield = spec.icao;
    data.airfieldLabel = spec.airfield;
    data.regionalSites = true;
    if (!packaged && !paris) prepareRegion(data, life);
    if (fabric) data.fabric = fabric;
    if (seine) data.centralSeine = seine;
    return {
        life,
        rural,
        world: createGeography(
            data,
            compactElevation(elevation),
            spec.departure
        )
    };
}
