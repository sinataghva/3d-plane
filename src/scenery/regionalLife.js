import { tehranBuildingStyle } from './tehranBuildingStyle.js';

// Valiasr bus platforms tagged public_transport=platform, bus=yes and
// building=yes/roof in the Tehran OSM cache. The map retains only the building.
const valiasrPlatforms = new Set([
    'w1332143707-0',
    'w1332143705-0',
    'w1332143704-0',
    'w1332143701-0',
    'w1258366675-0',
    'w1332143700-0',
    'w1332143691-0',
    'w1114945177-0',
    'w654160965-0',
    'w1240948364-0'
]);

// Merge source attributes before map painting, obstacle indexing and batching.
// Only the untagged eight-metre fallback is eligible for a height estimate.
/** @param {import('./geography.js').GeoData} data
 * @param {{buried:string[],fixed:string[],land:Record<string,string>,uses:Record<string,string>}} life */
export function prepareRegion(data, life) {
    const buried = new Set(life.buried),
        fixed = new Set(life.fixed);
    const arid = data.airfield?.includes('OIII'),
        rural = data.airfield?.includes('LFSX');
    data.features = data.features.filter(
        (f) =>
            !buried.has(f.id) &&
            !(arid && f.kind === 'building' && valiasrPlatforms.has(f.id))
    );
    for (const f of data.features) {
        const key = f.id.split('-')[0];
        if (life.land[key]) f.landUse = life.land[key];
        if (f.kind !== 'building') continue;
        if (life.uses[key]) f.buildingType = life.uses[key];
        if (
            f.height !== 8 ||
            f.aeroway ||
            f.palace ||
            fixed.has(key) ||
            f.layer ||
            !f.points.length
        )
            continue;
        const type =
            (arid ? tehranBuildingStyle(f).type : f.buildingType) || 'yes';
        const [x, z] = f.points[0];
        const area =
            Math.abs(
                f.points
                    .slice(1)
                    .reduce(
                        (a, [u, v], i) =>
                            a + f.points[i][0] * v - f.points[i][1] * u,
                        0
                    )
            ) / 2;
        const seed = (Math.imul(parseInt(key.slice(1)), 2654435761) >>> 8) % 97;
        if (/^(shed|garage|garages|hut|carport)$/.test(type))
            f.height = 3.2 + (seed % 3) * 0.35;
        else if (/^(farm_auxiliary|barn|warehouse|industrial)$/.test(type))
            f.height = 5 + (seed % 5);
        else if (
            /^(yes|detached|semidetached_house|apartments|residential|house|terrace|villa)$/.test(
                type
            )
        ) {
            const urban = arid ? z < 2000 : !rural && x > 2540 && z < 2100;
            const flats =
                type === 'apartments' ||
                (urban && area > 160 && !/house|detached|villa/.test(type));
            f.height =
                area < 36
                    ? 3.5
                    : flats
                      ? 10 + 3 * (seed % (arid ? 5 : 3))
                      : area < 90
                        ? 5 + (seed % 3)
                        : 7 + (seed % 4);
        }
    }
}

const parcels = new Map(
    Object.entries({
        industrial: '#99978c',
        commercial: '#b0a698',
        retail: '#b1aa9c',
        residential: '#a4a28e',
        meadow: '#91a36b',
        grassland: '#889a63',
        orchard: '#728d53',
        allotments: '#8b935b',
        garden: '#779056',
        park: '#728e54',
        pitch: '#739758',
        cemetery: '#7c8a61',
        recreation_ground: '#85a166'
    })
);
/** @param {import('./geography.js').GeoFeature} f @param {boolean} dry @param {string} fallback */
export function parcelColor(f, dry, fallback) {
    if (!f.landUse) return fallback;
    if (dry) {
        if (f.landUse === 'industrial') return '#ac9e8d';
        if (f.landUse === 'residential') return '#beaf96';
        if (f.landUse === 'commercial') return '#b9aa9b';
        if (f.landUse === 'garden') return '#808e58';
        return fallback;
    }
    if (f.landUse === 'meadow' || f.landUse === 'farmland') {
        const seed = Number.parseInt(f.id.slice(1)) % 5;
        return (
            (f.landUse === 'meadow'
                ? ['#88a16a', '#829460', '#a0ac70', '#98a461', '#94a372']
                : ['#b2a570', '#a19867', '#a39970', '#979b61', '#b39e6f'])[
                seed
            ] ?? fallback
        );
    }
    return parcels.get(f.landUse) ?? fallback;
}
