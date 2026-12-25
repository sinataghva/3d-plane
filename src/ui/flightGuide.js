import { aircraftCapabilities } from '../aircraft/capabilities.js';
import { minimumJumpHeight } from '../display/atlasJumpers.js';
import { BOMB_CONFIG } from '../flight/bombs.js';

/** Concise controls for only the selected aircraft.
 * @param {string} aircraft
 * @param {import('../aircraft/roster.js').Roster} roster */
export function updateFlightGuide(aircraft, roster) {
    const { jet, weapon, action, role } = aircraftCapabilities(aircraft);
    const list = document.querySelector('#instructions-panel ul');
    if (!list) return;
    const atlas = action === 'drop';
    const maneuver = action === 'maneuver';
    const command = aircraft === 'alpha-jet' ? 'Éclatement' : 'Maneuver';
    const cycle = [roster.primary, ...roster.companions]
        .map((id) => aircraftCapabilities(id).label)
        .join(' → ');
    const rows = [
        ['W / S', 'Thrust up/down'],
        ['A / D', 'Rudder'],
        ['← / →', 'Bank & turn'],
        ['↓ / ↑', 'Pitch up/down'],
        ...(maneuver ? [['Space', command]] : []),
        ...(atlas
            ? [
                  [
                      'Space',
                      `Drop jumper at ${minimumJumpHeight} m or more above terrain`
                  ]
              ]
            : []),
        ...(weapon === 'none'
            ? []
            : [
                  [
                      'Space',
                      weapon === 'bomb'
                          ? 'Drop one bomb'
                          : weapon === 'smoke'
                            ? 'Toggle blue smoke'
                            : jet
                              ? 'Fire cannon'
                              : 'Fire tracers'
                  ]
              ]),
        ...(jet && role === 'primary'
            ? [
                  ['G', 'Toggle landing gear'],
                  ['Hold W', 'Afterburner at full thrust'],
                  ['Hold S', 'Airbrakes at zero thrust']
              ]
            : []),
        ['V', 'Switch camera view'],
        ['C', 'Open or close photo mode'],
        ...(roster.companions.length
            ? [
                  [
                      'F',
                      roster.transport
                          ? 'Cycle ' + cycle
                          : 'Switch aircraft with the display team'
                  ]
              ]
            : []),
        ...(weapon === 'bomb' && roster.range
            ? [
                  ['X', 'Mixed loadout · change weapon'],
                  ['V', 'Maverick TV · pan with mouse or drag'],
                  ['Space', 'TV · lock, then press again to launch'],
                  ['Right click', 'Cancel lock'],
                  ['Wheel', 'TV · down to zoom in, up to zoom out'],
                  ['Shift', 'Fine pan in TV'],
                  ['Esc', 'Free cursor · click view to recapture'],
                  ['Hold U', 'Follow bomb or missile · mouse to orbit']
              ]
            : []),
        ['P', 'Settings and pause'],
        ['Hold M', 'Full map']
    ];
    list.replaceChildren(
        ...rows.map(([key, action]) => {
            const item = document.createElement('li');
            if (key.startsWith('Hold ')) item.append('Hold ');
            key.replace(/^Hold /, '')
                .split(' / ')
                .forEach((keyName, index) => {
                    if (index) item.append(' / ');
                    const binding = document.createElement('kbd');
                    binding.textContent = keyName;
                    item.append(binding);
                });
            item.append(`: ${action}`);
            return item;
        })
    );
    document.querySelector('.bomb-guide-note')?.remove();
    if (weapon === 'bomb') {
        const note = document.createElement('p');
        note.className = 'bomb-guide-note';
        note.textContent = `${BOMB_CONFIG.reloadSeconds} s per empty weapon type · bomb minimum ${BOMB_CONFIG.minimumReleaseHeight} m`;
        list.after(note);
    }
    const mobile = document.getElementById('mobile-guide');
    if (mobile)
        mobile.textContent = `Mobile: stick to steer · slider for thrust · video-camera button to switch view${atlas ? ' · Drop jumper to release' : ''}${jet && role === 'primary' ? ' · Boost for afterburner' : ''}${maneuver ? ' · ' + command : ''}${weapon === 'bomb' ? ' · Drop bomb to release · tap the mixed weapon count to switch · drag TV to pan · pinch to zoom · Lock, then Launch · hold Follow' : ''}${weapon === 'smoke' ? ' · Smoke to toggle blue trail' : ''}.`;
}
