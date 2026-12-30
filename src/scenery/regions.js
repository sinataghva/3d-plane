/** @typedef {{id:string,delivery?:{root:string,version:string,terrain?:boolean,rural?:boolean},grid:{bounds:number[],origin:number[],size:number,zoom:number},version:string,title:string,icao:string,airfield:string,provider:string,streamed:boolean,compact:boolean,near?:number,far?:number,landmarks:Record<string,number>,mapped?:Record<string,string>,landmarkBytes:Record<string,number>,sources:{map:string,elevation:string,life?:string,credits:string},departure?:{icao:string,runwayRef:string,reverse?:boolean}}} Region */

// Build-time metadata only. Selecting a flight never imports other regions' maps.
/** @type {Region[]} */
export const regions = JSON.parse(import.meta.env.VITE_REGION_CATALOG || '[]');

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
