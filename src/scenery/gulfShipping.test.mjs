import { describe, expect, it } from 'vitest';
import {
    createShipping,
    shippingRoutes,
    updateShipping
} from './gulfShipping.js';

describe('Gulf civilian shipping', () => {
    it('adds traffic without moving or replacing any existing ship', () => {
        const all = createShipping(144);
        expect(createShipping(0)).toEqual([]);
        for (const count of [48, 96, 144]) {
            const ships = createShipping(count);
            expect(ships).toEqual(all.slice(0, count));
            expect(new Set(ships.map((s) => s.id)).size).toBe(count);
            for (const anchored of [true, false]) {
                const group = ships.filter((s) => s.anchored === anchored);
                expect(group).toHaveLength((count * (anchored ? 3 : 5)) / 8);
                expect(group.filter((s) => s.kind === 'tanker')).toHaveLength(
                    (group.length * 2) / 3
                );
                expect(
                    group.filter((s) => s.kind === 'container')
                ).toHaveLength(group.length / 3);
            }
        }
    });
    it('replays absolute time, including pause, restart and backwards seeks', () => {
        const ships = createShipping(96);
        const initial = ships.map((ship) => ({ ...ship }));
        updateShipping(ships, 12.5);
        const snapshot = ships.map((ship) => ({ ...ship }));
        expect(snapshot.filter((s) => s.anchored)).toEqual(
            initial.filter((s) => s.anchored)
        );
        expect(snapshot[0].x).not.toBe(initial[0].x);
        for (const time of [12.5, 7200, 3600 * 24 * 365]) {
            updateShipping(ships, time);
            updateShipping(ships, 12.5);
            expect(ships).toEqual(snapshot);
        }
        updateShipping(ships, 0);
        expect(ships).toEqual(initial);
    });
    it('keeps constant along-route separation for a full fleet', () => {
        const ships = createShipping(144);
        for (const [route, { length, speed }] of shippingRoutes.entries()) {
            const group = ships.filter((s) => s.route === route);
            expect(group.every((s) => s.speed === speed)).toBe(true);
            const phase = group
                .map((s) => s.phase % length)
                .sort((a, b) => a - b);
            phase.push(phase[0] + length);
            for (let i = 1; i < phase.length; i++)
                expect(phase[i] - phase[i - 1]).toBeGreaterThan(10000);
        }
    });
    it('enters and leaves every turn tangent to both legs, including loop closure', () => {
        const fleet = createShipping(48);
        for (const [
            route,
            { length, legs, speed }
        ] of shippingRoutes.entries()) {
            const ship = fleet.find((s) => s.route === route);
            for (const { start, r, x, z, yaw } of legs) {
                if (r) expect(Math.abs(r)).toBeGreaterThan(3000);
                const crossing = (start + length - ship.phase) / speed;
                for (const dt of [-0.5, 0, 0.5]) {
                    updateShipping([ship], crossing + dt);
                    expect(ship.x).toBeCloseTo(
                        x + Math.cos(yaw) * speed * dt,
                        2
                    );
                    expect(ship.z).toBeCloseTo(
                        z + Math.sin(yaw) * speed * dt,
                        2
                    );
                    expect(Math.cos(ship.yaw - yaw)).toBeGreaterThan(0.999998);
                }
            }
        }
    });
});
