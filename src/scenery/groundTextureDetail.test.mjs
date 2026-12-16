import { test, expect, vi } from 'vitest';
import * as THREE from 'three';
import {
    createGroundTextureDetail,
    groundTextureStrength,
    closeGroundStrength,
    GROUND_TEXTURE_BYTES
} from './groundTextureDetail.js';
import { paintFeature, detailRegion } from '../map/detailMap.js';

test('ground detail is smoothly altitude gated and Low opts out', () => {
    expect(groundTextureStrength(0, 'high')).toBe(1);
    expect(groundTextureStrength(550, 'balanced')).toBe(1);
    expect(groundTextureStrength(750, 'high')).toBeCloseTo(0.5);
    expect(groundTextureStrength(950, 'high')).toBe(0);
    expect(groundTextureStrength(0, 'low')).toBe(0);
    expect(closeGroundStrength(250, 'high')).toBe(1);
    expect(closeGroundStrength(375, 'balanced')).toBeCloseTo(0.5);
    expect(closeGroundStrength(500, 'high')).toBe(0);
    expect(closeGroundStrength(0, 'low')).toBe(0);
});

test('ground style never paints buildings or labels and respects paved/grass airfield surfaces', () => {
    const ctx = {
        beginPath: vi.fn(),
        moveTo() {},
        lineTo() {},
        stroke() {},
        setLineDash() {}
    };
    const feature = {
        kind: 'building',
        points: [
            [0, 0],
            [100, 100]
        ],
        holes: [],
        line: true
    };
    const tehran = detailRegion({ data: { airfield: 'OIII' } });
    paintFeature(ctx, feature, 1, 0, 0, tehran);
    expect(ctx.beginPath).not.toHaveBeenCalled();
    paintFeature(ctx, { ...feature, kind: 'taxiway' }, 1, 0, 0, tehran);
    expect(ctx.strokeStyle).toBe('#647078');
    paintFeature(
        ctx,
        { ...feature, kind: 'taxiway', surface: 'grass' },
        1,
        0,
        0,
        tehran
    );
    expect(ctx.strokeStyle).toBe('#a2ac79');
});

test('bounded terrain atlas reuses tiles, evicts across travel, falls back at altitude, and releases on reset/Low/dispose', () => {
    const canvases = [];
    const ctx = new Proxy({}, { get: () => () => {} });
    let clock = 0;
    vi.stubGlobal('performance', { now: () => (clock += 0.05) });
    vi.stubGlobal('document', {
        createElement: () => {
            const c = { width: 0, height: 0, getContext: () => ctx };
            canvases.push(c);
            return c;
        }
    });
    const world = {
        minX: 0,
        minZ: 0,
        width: 16000,
        depth: 12000,
        data: { airfield: 'OIII', features: [] },
        dem: { size: 2, values: [0, 0, 0, 0] },
        height: () => 0
    };
    try {
        const material = new THREE.MeshLambertMaterial();
        const detail = createGroundTextureDetail(world, material);
        detail.update({ x: 4000, y: 100, z: 4000 }, 'high', -1);
        expect(detail.stats().groundTextureStrength).toBe(0);
        const shader = {
            uniforms: {},
            vertexShader: '#include <begin_vertex>',
            fragmentShader: '#include <map_fragment>'
        };
        material.onBeforeCompile(shader, {});
        expect(shader.fragmentShader).toContain('fineGroundAtlas');
        expect(shader.fragmentShader).toContain('seam');
        expect(
            shader.fragmentShader.indexOf('texture2D(closeGroundAtlas')
        ).toBeGreaterThan(
            shader.fragmentShader.indexOf('texture2D(fineGroundAtlas')
        );
        for (const [x, z] of [
            [4000, 4000],
            [7000, 5000],
            [12000, 8000],
            [4000, 4000]
        ]) {
            for (let n = 0; n < 100; n++) {
                const uploads = detail.stats().groundTextureUploads;
                detail.update({ x, y: 100, z }, 'high', 0.1);
                expect(
                    detail.stats().groundTextureUploads - uploads
                ).toBeLessThanOrEqual(1);
            }
            expect(detail.stats().groundTexturePending).toBe(0);
            expect(detail.stats().groundTextureTiles).toBe(9);
            expect(detail.stats().groundCloseTiles).toBe(1);
            expect(shader.uniforms.fineGroundFlight.value.w).toBe(3000);
            expect(shader.uniforms.closeGroundFlight.value.w).toBe(1180);
            expect(detail.stats().groundTextureBytes).toBe(
                2 * (GROUND_TEXTURE_BYTES + 4)
            );
            expect(canvases.filter((c) => c.width > 0)).toHaveLength(6);
            const count = detail.stats().groundTextureGenerated;
            detail.update({ x, y: 100, z }, 'high', 0.1);
            expect(detail.stats().groundTextureGenerated).toBe(count);
        }
        const settledUploads = detail.stats().groundTextureUploads;
        detail.invalidate([[14000, 10000, 14500, 10500]]);
        for (let n = 0; n < 30; n++)
            detail.update({ x: 4000, y: 100, z: 4000 }, 'high', 0.1);
        expect(detail.stats().groundTextureUploads).toBe(settledUploads);
        detail.invalidate([[4100, 4100, 4110, 4110]]);
        for (let n = 0; n < 30; n++)
            detail.update({ x: 4000, y: 100, z: 4000 }, 'high', 0.1);
        // One intersecting intermediate tile and one close rectangle.
        expect(detail.stats().groundTextureUploads - settledUploads).toBe(2);
        for (let n = 0; n < 30; n++)
            detail.update({ x: 4000, y: 525, z: 4000 }, 'high', 0.1);
        expect(detail.stats().groundCloseStrength).toBeLessThan(0.001);
        expect(detail.stats().groundTextureStrength).toBeGreaterThan(0.99);
        expect(detail.stats().groundClosePending).toBe(0);
        for (let n = 0; n < 30; n++)
            detail.update({ x: 4000, y: 1200, z: 4000 }, 'high', 0.1);
        expect(detail.stats().groundTextureStrength).toBeLessThan(0.001);
        expect(detail.stats().groundTexturePending).toBe(0);
        detail.reset();
        expect(detail.stats().groundTextureBytes).toBe(0);
        expect(canvases.every((c) => !c.width && !c.height)).toBe(true);
        vi.stubGlobal('performance', { now: () => (clock += 5) });
        detail.update({ x: 4000, y: 100, z: 4000 }, 'high', 0.1);
        expect(detail.stats().groundTextureBytes).toBe(0);
        expect(detail.stats().groundTexturePending).toBeGreaterThan(0);
        detail.update({ x: 4000, y: 100, z: 4000 }, 'low', 0.1);
        expect(detail.stats().groundTexturePending).toBe(0);
        expect(detail.stats().groundCloseStrength).toBe(0);
        vi.stubGlobal('performance', { now: () => (clock += 0.05) });
        for (let n = 0; n < 50; n++)
            detail.update({ x: 4000, y: 100, z: 4000 }, 'balanced', 0.1);
        expect(detail.stats().groundTextureTiles).toBe(9);
        expect(shader.uniforms.fineGroundFlight.value.w).toBe(2400);
        expect(shader.uniforms.closeGroundFlight.value.w).toBe(800);
        detail.update({ x: 4000, y: 100, z: 4000 }, 'low', 0.1);
        expect(detail.stats().groundTextureBytes).toBe(0);
        expect(detail.stats().groundCloseTiles).toBe(0);
        detail.dispose();
        detail.update({ x: 4000, y: 100, z: 4000 }, 'high', 0.1);
        expect(detail.stats().groundTextureTiles).toBe(0);
        const luxeuilMaterial = new THREE.MeshLambertMaterial();
        const luxeuil = createGroundTextureDetail(
            {
                ...world,
                width: 25428,
                data: { ...world.data, airfield: 'LFSX' }
            },
            luxeuilMaterial
        );
        const luxeuilShader = {
            uniforms: {},
            vertexShader: '',
            fragmentShader: '#include <map_fragment>'
        };
        luxeuilMaterial.onBeforeCompile(luxeuilShader, {});
        for (const [preset, inner, outer, close] of [
            ['high', 1250, 1500, 1180],
            ['balanced', 900, 1200, 800]
        ]) {
            for (let i = 0; i < 100; i++)
                luxeuil.update({ x: 4000, y: 100, z: 4000 }, preset, 0.1);
            expect(luxeuil.stats()).toMatchObject({
                groundTextureResolution: 8192,
                groundCloseResolution: 16384,
                groundTextureTiles: 9,
                groundTexturePending: 0,
                groundCloseTiles: 1
            });
            const u = luxeuilShader.uniforms;
            expect(u.fineGroundInner.value).toBe(inner);
            expect(u.fineGroundFlight.value.w).toBe(outer);
            expect(u.closeGroundFlight.value.w).toBe(close);
            expect(inner).toBeGreaterThan(close);
        }
        luxeuil.update({ x: 4000, y: 100, z: 4000 }, 'low', 0.1);
        expect(luxeuil.stats().groundTextureBytes).toBe(0);
        luxeuil.dispose();
        for (const airfield of ['LFPZ', '']) {
            const other = new THREE.MeshLambertMaterial();
            const original = other.onBeforeCompile;
            const noDetail = createGroundTextureDetail(
                { ...world, data: { ...world.data, airfield } },
                other
            );
            noDetail.update({ x: 4000, y: 100, z: 4000 }, 'high', 0.1);
            if (airfield === 'LFPZ') {
                // Saint-Cyr varies the base texture without loading an atlas.
                const shader = { ...THREE.ShaderLib.lambert, uniforms: {} };
                other.onBeforeCompile(shader, {});
                expect(shader.vertexShader).toContain('vFineGroundXZ =');
                expect(shader.fragmentShader).toContain(
                    'smoothstep(350.0,1700.0'
                );
                expect(shader.fragmentShader).not.toContain('fineGroundAtlas');
            } else expect(other.onBeforeCompile).toBe(original);
            expect(noDetail.stats().groundTextureResolution).toBe(0);
            expect(noDetail.stats().groundTextureBytes).toBe(0);
        }
    } finally {
        vi.unstubAllGlobals();
    }
});
