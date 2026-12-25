import { DISPLAY_SLOTS, sampleDisplay } from './goldenCrownFlight.js';
import { PATROUILLE_COUNT, samplePatrouille } from './patrouilleFlight.js';

// Each display has one authored choreography and camera framing. Its host
// runway supplies the origin, orientation and terrain clearance.
const crown = {
    id: 'golden-crown',
    title: 'Golden Crown',
    crest: 'textures/golden-crown/team-crest.svg',
    aircraftCount: DISPLAY_SLOTS.length,
    sampleDisplay,
    offsetZ: 1300,
    chaseReference: [-52, 0],
    chaseDistance: 100,
    chaseHeight: 8,
    cockpitPosition: [5.4, 2.5]
};
const patrouille = {
    id: 'alpha-jet',
    title: 'Patrouille de France',
    crest: 'textures/paris/patrouille.png',
    aircraftCount: PATROUILLE_COUNT,
    sampleDisplay: samplePatrouille,
    offsetZ: 0,
    chaseReference: [-48, -2],
    chaseDistance: 149,
    chaseHeight: 36,
    cockpitPosition: [2.36, 2.14]
};

/** @param {boolean} isPatrouille */
export const formationTeam = (isPatrouille) =>
    isPatrouille ? patrouille : crown;
