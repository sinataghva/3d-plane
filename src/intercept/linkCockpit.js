import { missionDisplays } from '../aircraft/cockpitDisplays.js';
import { createSight } from './glass.js';
import { drawScope } from './scope.js';
import { drawSensor } from './airIcons.js';
import { drawTrack, groupReports, trackName } from './linkChart.js';

/** @typedef {CanvasRenderingContext2D} Pen */
/** @typedef {import('./types').Tactical} Picture */
/** @typedef {import('../flight/physics.js').PlaneState} Flight */
const mint = '#9affdf',
    gold = '#ffda80',
    grey = '#bac5cd',
    ink = '#04191f';

// The centre screen has a fixed north-up scale. Q only crops the left display.
const radius = 74,
    scale = radius / 160000;

/** @param {Pen} c @param {Flight} plane @param {Picture} picture */
function link(c, plane, picture) {
    // All coordinates are relative to the pilot. Draw only the same reports
    // available on M, even when the real drone position is known to the game.
    const { x, z } = plane.position;
    c.scale(200 / 240, 1);
    c.fillStyle = ink;
    c.fillRect(-120, -100, 240, 200);
    c.save();
    c.beginPath();
    c.rect(-120, -radius, 240, 2 * radius);
    c.clip();
    c.fillStyle = '#0c3041';
    c.fillRect(-120, -radius, 240, 2 * radius);
    const sector = picture.sectors.find((s) => s.pilot === 'P6');
    if (sector) {
        c.beginPath();
        for (const [u, v] of sector.points)
            c.lineTo((u - x) * scale, (v - z) * scale);
        c.closePath();
        c.fillStyle = '#ffdc8418';
        c.strokeStyle = '#ffdc8499';
        c.lineWidth = 1.5;
        c.fill();
        c.stroke();
    }
    c.strokeStyle = '#488b94';
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(-120, 0);
    c.lineTo(120, 0);
    c.moveTo(0, -radius);
    c.lineTo(0, radius);
    for (const r of [radius / 2, radius]) {
        c.moveTo(r, 0);
        c.arc(0, 0, r, 0, 2 * Math.PI);
    }
    c.stroke();

    c.lineJoin = 'round';
    for (const sensor of picture.sensors)
        if (sensor.id !== 'P6')
            drawSensor(
                c,
                sensor,
                (sensor.x - x) * scale,
                (sensor.z - z) * scale,
                0.7
            );
    // Keep the selected contact on top of grouped returns at this small size.
    /** @param {number[]} point */
    const project = ([u, v]) => [(u - x) * scale, (v - z) * scale];
    const groups = groupReports(picture, project);
    const chosen = groups.find((g) => g.report.id === picture.selected);
    for (const g of groups) if (g !== chosen) drawTrack(c, g, picture);
    if (chosen) {
        const extent = Math.max(
            Math.abs(chosen.x) / 120,
            Math.abs(chosen.y) / radius
        );
        if (extent <= 1) drawTrack(c, chosen, picture);
        else if (!chosen.report.age) {
            // A live selection beyond the fixed scale gets a bearing chevron,
            // never a diamond implying a false range at the edge.
            c.save();
            c.translate(chosen.x / extent, chosen.y / extent);
            c.rotate(Math.atan2(chosen.y, chosen.x));
            c.beginPath();
            c.moveTo(-12, -6);
            c.lineTo(-3, 0);
            c.lineTo(-12, 6);
            c.lineWidth = 4;
            c.strokeStyle = gold;
            c.stroke();
            c.restore();
        }
    }

    drawSensor(
        c,
        { id: 'P6', kind: 'fighter', yaw: plane.yawAngle },
        0,
        0,
        0.7
    );
    c.restore();

    const selected = chosen?.report;
    const live = picture.tracks.reduce((n, t) => n + Number(!t.age), 0);
    let status = live + (live === 1 ? ' TRACK' : ' TRACKS');
    if (selected) {
        const id = trackName(selected.id);
        if (selected.age) {
            status = id + ' LOST ' + Math.floor(selected.age) + 's';
        } else {
            const heading = String(Math.round(selected.heading) % 360).padStart(
                3,
                '0'
            );
            status =
                id +
                ' ' +
                heading +
                '° ' +
                Math.round(selected.speed * 3.6) +
                ' KM/H';
        }
    }
    c.textBaseline = 'middle';
    c.fillStyle = mint;
    c.font = 'bold 19px monospace';
    c.textAlign = 'left';
    c.fillText('L16  N↑', -114, -86);
    c.textAlign = 'right';
    c.fillText('160 KM', 114, -86);
    c.fillStyle = selected?.age ? grey : selected ? gold : mint;
    c.textAlign = 'center';
    c.fillText(status, 0, 88, 228);
}

/** @param {Flight} plane @param {Picture} picture
 * @param {import('three').PerspectiveCamera} camera @param {()=>void} cycle */
export function createLinkCockpit(plane, picture, camera, cycle) {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    missionDisplays.set(plane, {
        sight: createSight(picture, camera, motion),
        tap(tile) {
            if (tile !== 'NAV') return false;
            cycle();
            return true;
        },
        navigation(c, kind) {
            if (kind === 'MAP') return link(c, plane, picture);

            c.fillStyle = ink;
            c.fillRect(-100, -100, 200, 200);
            c.translate(-100, -100);
            c.scale(200 / 148, 200 / 123);
            drawScope(
                c,
                148,
                123,
                picture.aims,
                picture.state,
                picture.range,
                !motion.matches
            );
        }
    });
    return () => missionDisplays.delete(plane);
}
