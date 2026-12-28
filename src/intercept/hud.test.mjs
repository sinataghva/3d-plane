import { expect, it } from 'vitest';
import {
    assignmentCue,
    friendlyLabels,
    missionClock,
    nextWave,
    taxiCue,
    trackCue
} from './hud.js';
import { WAVE_INTERVAL } from './waves.js';

it('counts from the first controllable tick to each launch without rounding up by a second', () => {
    const clock = (wave, time) => missionClock(nextWave({ wave, time }));
    expect(clock(0, 0)).toBe('2:00');
    expect(clock(1, 1 / 60)).toBe('2:00');
    expect(clock(1, WAVE_INTERVAL - 1 / 60)).toBe('0:01');
    expect(clock(2, WAVE_INTERVAL - 1e-10)).toBe('2:00');
    expect(clock(5, 5 * WAVE_INTERVAL - 69 - 1e-10)).toBe('1:09');
    expect(missionClock(1635)).toBe('27:15');
});

it('shows heading and speed from a selected live report only', () => {
    const report = { id: 7, age: 0, speed: 200, heading: 359.9 };
    expect(trackCue(report)).toContain('S07  ·  000°  ·  720 km/h');
    expect(trackCue({ ...report, age: 2 })).toBe('L16  S07  ·  LOST');
    expect(trackCue()).toBe('');
});

it('points toward the nearest live free P6 report without changing selection', () => {
    const pilot = { id: 'P6', x: 76000, y: 1200, z: -130000, yaw: Math.PI / 2 };
    const base = { ...pilot, owner: 'P6', id: 8, x: 78000, age: 0 };
    const picture = {
        sensors: [pilot],
        tracks: [
            { ...base, id: 7, x: 76000, z: -170000 },
            { ...base, id: 3, engaged: true },
            { ...base, id: 4, age: 0.1 },
            { ...base, id: 5, owner: 'P5' }
        ],
        selected: null
    };
    expect(assignmentCue(picture)).toBe('↑  S07  ·  BRG 000°  ·  40 km');
    picture.tracks.push(base);
    expect(assignmentCue(picture)).toBe('→  S08  ·  BRG 090°  ·  2.0 km');
    pilot.yaw = 0;
    expect(assignmentCue(picture)).toBe('↑  S08  ·  BRG 090°  ·  2.0 km');
    picture.tracks[0].owner = 'P2';
    base.age = 1;
    expect(assignmentCue(picture)).toBe('');
    expect(picture.selected).toBeNull();
});

it('drops the left turn hint on 31L and waits until P5 is airborne', () => {
    const pilot = { id: 'P6', yaw: (53 * Math.PI) / 180 };
    const lead = { id: 'P5', phase: 'taxi' };
    const sensors = [lead, pilot];
    expect(taxiCue(sensors)).toContain('Follow P5');
    pilot.yaw += Math.PI / 2;
    lead.phase = 'roll';
    expect(taxiCue(sensors)).toContain('Wait for P5');
    lead.phase = 'climb';
    expect(taxiCue(sensors)).toContain('Rotate');
});

it('joins overlapping callsigns in the queue without changing the visual reports', () => {
    const friends = [
        { id: 'P1', x: 0.3, y: 0.4 },
        { id: 'P2', x: 0.46, y: 0.4 },
        { id: 'P3', x: 0.5, y: 0.4 },
        { id: 'P4', x: 0.5, y: 0.41 },
        { id: 'P5', x: 0.5, y: 0.44 }
    ];
    const grouped = friendlyLabels(friends, 844, 390);
    expect(grouped.map((f) => f.id)).toEqual(['P1', 'P2 P3 P4 P5']);
    expect(friends[1].id).toBe('P2');
    expect(friendlyLabels(friends, 1440, 840).length).toBe(3);
    friends[4].y = 0.6;
    expect(friendlyLabels(friends, 844, 390).at(-1).id).toBe('P5');
});
