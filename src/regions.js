/** @typedef {{id:string,aircraft:string,companions?:string[],range?:string,name:string,order?:number,image?:string,preview?:string,portraitPreview?:string,badge?:string,playLabel?:string,description?:string,traits?:string[]}} Flight */
/** @typedef {{id:string,delivery?:{root:string,version:string,terrain?:boolean,rural?:boolean},grid:{bounds:number[],origin:number[],size:number,zoom:number},version:string,title:string,icao:string,airfield:string,provider:string,streamed:boolean,compact:boolean,near?:number,far?:number,landmarks:Record<string,number>,mapped?:Record<string,string>,landmarkBytes:Record<string,number>,sources:{map:string,elevation:string,life?:string,credits:string},departure?:{icao:string,runwayRef:string,reverse?:boolean},flights:Flight[]}} Region */

// Build-time metadata only. Selecting a flight never imports other regions' maps.
/** @type {Region[]} */
export const regions = JSON.parse(import.meta.env.VITE_REGION_CATALOG || '[]');
function mission(/** @type {Region} */ region, /** @type {Flight} */ flight) {
    return {
        ...flight,
        region,
        title: region.title,
        airfield: region.airfield,
        map: region.id + '/' + region.sources.map,
        elevation: region.id + '/' + region.sources.elevation
    };
}
/** @type {Record<string,ReturnType<typeof mission>>} */
export const MISSIONS = Object.fromEntries(
    regions.flatMap((region) =>
        region.flights.map((flight) => [flight.id, mission(region, flight)])
    )
);

/** @param {Region} region */
export function packPath(region) {
    const localRoot = import.meta.env.VITE_SCENERY_ROOT || 'cities';
    if (region.delivery) {
        const { root, version } = region.delivery;
        const path = root === 'cities' ? localRoot : root;
        const prefix =
            path.startsWith('/') || path.startsWith('https://')
                ? path
                : import.meta.env.BASE_URL + path;
        return prefix + '/' + version + '/' + region.id + '/';
    }
    return (
        import.meta.env.BASE_URL +
        localRoot +
        '/' +
        region.version +
        '/' +
        region.id +
        '/'
    );
}
