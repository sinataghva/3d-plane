import { regions } from '../scenery/regions.js';

/**
 * @typedef {{image:string, caption:string, detail:string, centered?:boolean}} LoadingSlide
 * @typedef {{label:string, brief:string, taxi:string}} Guide
 * @typedef {import('../aircraft/roster.js').Assignment & {
 *   id:string, name:string, title?:string, order?:number, scenario?:'provence',
 *   music?:'al-dhafra', guide?:Guide, loadingSlides?:LoadingSlide[],
 *   image?:string, preview?:string, portraitPreview?:string, badge?:string,
 *   playLabel?:string, description?:string, traits?:string[]
 * }} Flight
 * @typedef {ReturnType<typeof resolveMission>} Mission
 */

// Only metadata crosses the picker boundary. Flights on the same chart
// share one region object, including its version and delivery settings.
/** @param {Flight & {region:string}} flight */
export function resolveMission(flight) {
    const region = regions.find((r) => r.id === flight.region);
    if (!region) throw Error('Unknown mission region ' + flight.region);
    return {
        ...flight,
        region,
        title: flight.title ?? region.title,
        airfield: region.airfield,
        map: region.id + '/' + region.sources.map,
        elevation: region.id + '/' + region.sources.elevation
    };
}

/** @type {(Flight & {region:string})[]} */
const definitions = JSON.parse(import.meta.env.VITE_MISSION_CATALOG || '[]');
export const missions = definitions.map(resolveMission);
const byId = new Map(missions.map((mission) => [mission.id, mission]));

/** @param {string|null} id */
export function findMission(id) {
    return id ? byId.get(id) : undefined;
}

/** Visual tools and automation use the first flight when no ID is supplied.
 * @param {string|null} id */
export function missionFor(id) {
    return findMission(id) ?? missions[0];
}
