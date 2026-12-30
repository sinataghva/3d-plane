import { findMission } from '../missions/catalog.js';
import { isIosDevice } from './recovery.js';

// An interrupted WebKit process can't call the renderer's device-loss hook.
// Remember only unfinished city starts in this tab, never a graphics preference.
const key = 'open-skies.city-start';
const expiry = 120000;

/** @param {string} mission @param {import('../scenery/regions.js').Region} [region] */
export function beginCityStartup(
    mission,
    region = findMission(mission)?.region
) {
    const compact = !!region?.compact && isIosDevice();
    const version = region?.version;
    const normal = { compact, menu: false, finish() {} };
    if (!compact) return normal;
    const url = new URL(location.href);
    if (url.searchParams.has('visual') || url.searchParams.has('automation'))
        return normal;
    const now = Date.now();
    const finish = () => {
        window.removeEventListener('pagehide', finish);
        try {
            sessionStorage.removeItem(key);
        } catch {
            /* Optional storage. */
        }
    };
    try {
        const previous = JSON.parse(sessionStorage.getItem(key) || 'null');
        const interrupted =
            previous?.mission === mission &&
            (!previous.version || previous.version === version) &&
            now - previous.time < expiry;
        if (interrupted && previous.retry) {
            finish();
            return { ...normal, menu: true };
        }
        if (interrupted) {
            url.searchParams.set('renderer', 'webgl');
            url.searchParams.set('quality', 'standard');
            url.searchParams.set('recovery', 'city');
            history.replaceState(null, '', url.href);
        }
        sessionStorage.setItem(
            key,
            JSON.stringify({
                mission,
                version,
                time: now,
                retry: !!interrupted
            })
        );
        window.addEventListener('pagehide', finish, { once: true });
    } catch {
        /* Private browsing can deny storage. Still use compact assets. */
    }
    return { compact, menu: false, finish };
}
