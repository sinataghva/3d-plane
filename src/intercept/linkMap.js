import { paintKey } from './airIcons.js';
import './linkMap.css';
import { miniLayers, overviewLayers } from '../map/geographicMap.js';
import { createMiniChart } from './miniChart.js';
import { createChart, trackName } from './linkChart.js';

/** @param {import('../flight/physics.js').PlaneState} plane
 * @param {import('./types').Tactical} picture */
export function createLinkMap(plane, picture) {
    const map = document.getElementById('world-map');
    const canvas = document.getElementById('world-map-canvas');
    const panel = document.createElement('aside');
    panel.id = 'link-map';
    panel.setAttribute('aria-label', 'L16 shared tracks');
    panel.innerHTML = `
        <div class="link-head"><strong>L16 <span id="link-count"></span></strong><span id="link-zone"></span></div>
        <div class="link-selector">
          <button type="button" id="link-prev" aria-label="Previous track">‹</button>
          <button type="button" id="link-clear" title="Clear selection" aria-label="Clear selected track"><strong id="link-track"></strong><span id="link-state"></span></button>
          <button type="button" id="link-next" aria-label="Next track">›</button>
        </div>
        <dl class="link-data">
          <div><dt>Heading</dt><dd id="link-heading"></dd></div>
          <div><dt>Speed</dt><dd id="link-speed"></dd></div>
          <div><dt>Range</dt><dd id="link-range"></dd></div>
          <div><dt>Sector</dt><dd id="link-owner"></dd></div>
        </dl>
        <p id="link-sources"></p>
        <button type="button" id="link-coverage" aria-pressed="false">Radar coverage</button>
        <div class="link-legend">
          <span>◆ Local</span><span>◇ Shared</span><span>◇ Engaged</span><span>◇ Last seen</span>
          <span><canvas data-sensor="P6"></canvas>P6 · You</span>
          <span><canvas data-sensor="P1"></canvas>Rafale</span>
          <span><canvas data-sensor="A1"></canvas>AWACS</span>
          <span><canvas data-sensor="G1"></canvas>Ground</span>
        </div>
        <p class="link-help">Tap a diamond to inspect its reports. Tap again to cycle a group. Tap open ground to set a destination.</p>`;
    paintKey(panel);
    /** @param {string} name */
    const el = (name) =>
        /** @type {HTMLElement} */ (panel.querySelector('#link-' + name));
    /** @param {string} name @param {string} value */
    function set(name, value) {
        const e = el(name);
        if (e.textContent !== value) e.textContent = value;
    }
    const prev = /** @type {HTMLButtonElement} */ (el('prev'));
    const next = /** @type {HTMLButtonElement} */ (el('next'));
    const coverage = el('coverage');
    const clear = /** @type {HTMLButtonElement} */ (el('clear'));
    const chart = createChart(picture, refresh);
    function refresh() {
        const tracks = picture.tracks;
        const own = picture.sectors.find((s) => s.pilot === 'P6');
        const t = tracks.find((t) => t.id === picture.selected);
        prev.disabled = next.disabled = !tracks.length;
        clear.disabled = !t;
        set('zone', 'P6 · ' + (own?.zone ?? '—'));
        set('count', tracks.filter((t) => !t.age).length + ' live');
        set(
            'track',
            t ? trackName(t.id) : tracks.length ? 'Select track' : 'Scanning'
        );
        set(
            'state',
            !t
                ? tracks.length
                    ? 'Tap a diamond'
                    : 'No reports'
                : t.age
                  ? 'Lost · ' + Math.floor(t.age) + ' s'
                  : t.engaged
                    ? 'Engaged'
                    : t.visual
                      ? 'Visual'
                      : t.local
                        ? 'Local radar'
                        : 'Shared'
        );
        set(
            'heading',
            t ? String(Math.round(t.heading) % 360).padStart(3, '0') + '°' : '—'
        );
        set('speed', t ? Math.round(t.speed * 3.6) + ' km/h' : '—');
        set('owner', t ? t.zone + ' · ' + t.owner : '—');
        const p = plane.position;
        set(
            'range',
            t
                ? (Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z) / 1000).toFixed(
                      1
                  ) + ' km'
                : '—'
        );
        const sources = t?.sources.join(' · ');
        set(
            'sources',
            t?.age
                ? 'Last known report'
                : sources
                  ? 'Via ' + sources
                  : t?.visual
                    ? 'Visual contact'
                    : 'Sources —'
        );
    }
    function redraw() {
        canvas?.dispatchEvent(new Event('flight-map-redraw'));
    }
    /** @param {number} by */
    function cycle(by) {
        const tracks = picture.tracks;
        const i = tracks.findIndex((t) => t.id === picture.selected);
        const first = by > 0 ? 0 : tracks.length - 1;
        picture.selected =
            tracks[i < 0 ? first : (i + by + tracks.length) % tracks.length]
                ?.id ?? null;
        redraw();
    }
    clear.onclick = () => {
        picture.selected = null;
        redraw();
    };
    prev.onclick = () => cycle(-1);
    next.onclick = () => cycle(1);
    function setCoverage(enabled = false) {
        coverage.setAttribute('aria-pressed', String(enabled));
        chart.showCoverage(enabled);
    }
    coverage.onclick = () => {
        setCoverage(coverage.getAttribute('aria-pressed') !== 'true');
        redraw();
    };
    const mini = createMiniChart(picture);
    miniLayers.set(plane, mini);
    overviewLayers.set(plane, chart);
    map?.classList.add('has-link');
    canvas?.after(panel);
    return {
        reset() {
            mini.reset();
            setCoverage();
            refresh();
        },
        dispose() {
            miniLayers.delete(plane);
            overviewLayers.delete(plane);
            map?.classList.remove('has-link');
            panel.remove();
        }
    };
}
