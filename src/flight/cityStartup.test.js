import { afterEach, expect, it, vi } from 'vitest';
import { beginCityStartup } from './cityStartup.js';

function device(userAgent = 'iPhone') {
    const location = {
        href: 'https://example.test/3d-plane/?mission=tehran&build=abc'
    };
    const storage = new Map();
    const reload = () => vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('navigator', { userAgent });
    vi.stubGlobal('location', location);
    vi.stubGlobal('history', {
        /** @param {unknown} _state @param {string} _title @param {string} url */
        replaceState: (_state, _title, url) => {
            location.href = url;
        }
    });
    vi.stubGlobal('sessionStorage', {
        /** @param {string} k */
        getItem: (k) => storage.get(k) ?? null,
        /** @param {string} k @param {string} v */
        setItem: (k, v) => storage.set(k, v),
        /** @param {string} k */
        removeItem: (k) => storage.delete(k)
    });
    reload();
    return { location, storage, reload };
}
afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it('limits interrupted iOS city starts to one compatibility attempt in this tab', () => {
    const { location, reload, storage } = device();
    expect(beginCityStartup('tehran')).toMatchObject({
        compact: true,
        menu: false
    });
    expect(location.href).not.toContain('renderer');
    reload();
    expect(beginCityStartup('tehran').menu).toBe(false);
    expect(location.href).toContain(
        'mission=tehran&build=abc&renderer=webgl&quality=standard'
    );
    reload();
    expect(beginCityStartup('tehran').menu).toBe(true);
    expect(storage.size).toBe(0);
});

it('clears the attempt on a rendered frame or normal navigation', () => {
    const { location, storage } = device();
    beginCityStartup('paris').finish();
    expect(storage.size).toBe(0);
    beginCityStartup('paris');
    window.dispatchEvent(new Event('pagehide'));
    expect(storage.size).toBe(0);
    expect(location.href).not.toContain('renderer');
});

it('ignores a stale attempt or an interruption in another region', () => {
    const { location, reload } = device();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(0);
    beginCityStartup('tehran');
    reload();
    beginCityStartup('paris');
    reload();
    clock.mockReturnValue(180000);
    beginCityStartup('paris');
    expect(location.href).not.toContain('renderer');
});

it('leaves other missions and desktop alone and tolerates blocked storage', () => {
    const { storage } = device();
    expect(beginCityStartup('luxeuil').compact).toBe(false);
    expect(beginCityStartup('saint-cyr').compact).toBe(false);
    expect(storage.size).toBe(0);
    vi.stubGlobal('sessionStorage', undefined);
    expect(beginCityStartup('paris').compact).toBe(true);
    device('Macintosh');
    expect(beginCityStartup('paris').compact).toBe(false);
});

it('does not recover a stale version of the same region', () => {
    const { storage, location } = device();
    storage.set(
        'open-skies.city-start',
        JSON.stringify({
            mission: 'tehran',
            version: 'older-package',
            time: Date.now(),
            retry: true
        })
    );
    expect(beginCityStartup('tehran')).toMatchObject({
        compact: true,
        menu: false
    });
    expect(location.href).not.toContain('renderer');
});
