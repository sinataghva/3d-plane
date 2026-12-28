import { createCanvas } from '@napi-rs/canvas';
import { afterEach, expect, it, vi } from 'vitest';
import {
    createChart,
    drawTrack,
    groupReports,
    pickReport,
    trackName
} from './linkChart.js';
import { markers } from './markers.js';
import { createMapViewport } from '../map/mapViewport.js';

const project = (p) => p;
const report = {
    id: 1,
    x: 50,
    z: 60,
    speed: 1,
    heading: 90,
    local: true,
    age: 0
};
afterEach(() => vi.unstubAllGlobals());

it('selects one ID at a time for tightly grouped reports and separates them on zoom', () => {
    const picture = {
        selected: null,
        tracks: [
            report,
            { ...report, id: 5, x: 53 },
            { ...report, id: 8, x: 95 }
        ]
    };
    const groups = groupReports(picture, project);
    expect(groups.map((g) => g.ids)).toEqual([[1, 5], [8]]);
    expect(pickReport(groups, 55, 60, null, 15)).toBe(1);
    expect(pickReport(groups, 55, 60, 1, 15)).toBe(5);
    expect(pickReport(groups, 55, 60, 5, 15)).toBe(1);
    expect(pickReport(groups, 150, 60, 8, 15)).toBeNull();
    picture.selected = 5;
    expect(groupReports(picture, project)[0].report.id).toBe(5);
    expect(groupReports(picture, (p) => p.map((x) => x * 10))).toHaveLength(3);
    expect(trackName(1)).toBe('S01');
    expect(trackName(102)).toBe('S102');
});

it('shares pan and zoom for picking, reserves labels and leaves free clicks to navigation', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const viewport = createMapViewport(
        600,
        380,
        { minX: -200, minZ: -200, width: 600, depth: 600 },
        132
    );
    const picture = {
        selected: null,
        tracks: [report],
        sensors: [
            { kind: 'fighter', id: 'P1', x: 10, z: 70, range: 160, yaw: 1.75 }
        ],
        sectors: [
            {
                pilot: 'P6',
                points: [
                    [0, 0],
                    [100, 0],
                    [100, 100],
                    [0, 100]
                ]
            }
        ]
    };
    const chart = createChart(picture, () => {});
    expect(chart.showPlace('Dubai', 'city', 1)).toBe(true);
    expect(chart.showPlace('Bandar-e Jask', 'town', 1)).toBe(true);
    expect(chart.showPlace('Ajman', 'city', 1)).toBe(false);
    expect(chart.showPlace('Ajman', 'city', 1.5)).toBe(true);
    expect(chart.showPlace('Bastak', 'town', 2)).toBe(true);
    const ctx = createCanvas(600, 380).getContext('2d');
    viewport.zoomAt(4, 300, 190);
    viewport.pan(10, -20);
    const view = viewport.projection();
    const plot = ([x, z]) => Object.values(view.point(x, z));
    const boxes = [];
    chart.showCoverage(true);
    chart.layout(ctx, plot, view.scale, 600, 380, boxes)();
    expect(boxes.length).toBeGreaterThan(2);
    expect(chart.pick(50, 60)).toBe(false);
    expect(chart.pick(...plot([50, 60]))).toBe(true);
    expect(picture.selected).toBe(1);
    picture.tracks = [];
    chart.layout(ctx, plot, view.scale, 600, 380, [])();
    expect(chart.pick(...plot([50, 60]))).toBe(false);
});

it('points the selected arrow east until the report goes stale, then fades the last known point', () => {
    const ctx = createCanvas(160, 160).getContext('2d');
    const pixel = (x, y) => ctx.getImageData(x, y, 1, 1).data[3];
    for (const age of [0, 5, 10]) {
        ctx.clearRect(0, 0, 160, 160);
        drawTrack(
            ctx,
            { x: 50, y: 60, report: { ...report, age } },
            { selected: 1 }
        );
        expect(pixel(72, 60) > 0).toBe(age === 0);
        expect(pixel(28, 60)).toBe(0);
        expect(pixel(110, 60)).toBe(0);
        expect(pixel(50, 60) > 0).toBe(age < 10);
        expect(ctx.globalAlpha).toBe(1);
    }
});

it('restricts the minimap to visual drones and always retains ground impact pins', () => {
    const ctx = createCanvas(160, 160).getContext('2d');
    const pixel = (x, y) => ctx.getImageData(x, y, 1, 1).data[3];
    const state = { pins: [{ x: 100, z: 100 }], drones: [report], shots: [] };
    const aims = [{ id: 1, radar: true, visual: false }];
    const draw = markers(state, aims, { tracks: [report] });
    draw(ctx, project, 160);
    expect(pixel(50, 60)).toBe(0);
    expect(pixel(100, 100)).toBe(255);
    aims[0].visual = true;
    draw(ctx, project, 160);
    expect(pixel(50, 60)).toBe(255);
    ctx.clearRect(0, 0, 160, 160);
    draw(ctx, project, 0);
    expect(pixel(50, 60)).toBe(0);
    expect(pixel(100, 100)).toBe(255);
});

it('points every Rafale nose along yaw and reserves a P6 call sign even in a crowd', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const ctx = createCanvas(200, 200).getContext('2d');
    const ink = (x, y) => ctx.getImageData(x, y, 1, 1).data[3];
    for (let i = 1; i <= 6; i++) {
        const jet = { kind: 'fighter', id: 'P' + i, x: 100, z: 100, yaw: 0 };
        const picture = { sensors: [jet], sectors: [], tracks: [] };
        const chart = createChart(picture, () => {});
        const text = vi.spyOn(ctx, 'fillText');
        ctx.clearRect(0, 0, 200, 200);
        chart.layout(ctx, project, 1, 200, 200, [[0, 0, 200, 200]])();
        expect(ink(112, 100)).toBeGreaterThan(0);
        expect(ink(100, 88)).toBe(0);
        if (i === 6) expect(text.mock.calls[0][0]).toBe('P6');
        jet.yaw = Math.PI / 2;
        ctx.clearRect(0, 0, 200, 200);
        chart.layout(ctx, project, 1, 200, 200, [])();
        expect(ink(100, 88)).toBeGreaterThan(0);
        expect(ink(112, 100)).toBe(0);
        text.mockRestore();
    }
});
