import { expect, it } from 'vitest';
import { createPlaneState } from './physics.js';
import { updateJetAttitude } from './jetAttitude.js';

function heading(speed, steering, hz = 60) {
    const s = createPlaneState('rafale');
    s.taxiSteering = steering;
    s.speed = speed / 60;
    const initial = s.yawAngle;
    for (let i = 0; i < hz; i++)
        updateJetAttitude(s, { pitch: 0, roll: 0, rudder: 1 }, 1 / hz);
    return s.yawAngle - initial;
}

it('turns the opted-in jet on a 16 m radius at walking speed, never at rest', () => {
    expect(heading(0, true)).toBeCloseTo(0);
    for (const hz of [30, 60, 120])
        expect(heading(4, true, hz)).toBeCloseTo(4 / 16, 6);
    expect(heading(4, false)).toBeCloseTo(4 / 250, 6);
});
it('returns smoothly to ordinary ground steering before rotation', () => {
    for (const speed of [22, 30, 65, 90])
        expect(heading(speed, true)).toBe(heading(speed, false));
    expect(heading(21.99, true)).toBeCloseTo(heading(22, false), 4);
});
