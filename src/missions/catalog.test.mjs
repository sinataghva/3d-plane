import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { readCatalog } from '../../scripts/missions.mjs';
import { flightRoster } from '../aircraft/roster.js';
import {
    findMission,
    missionFor,
    missions,
    resolveMission
} from './catalog.js';

let root;
afterEach(() => {
    if (root) rmSync(root, { recursive: true, force: true });
    root = undefined;
});

function save(mission, folder = mission.id) {
    root ??= mkdtempSync(join(tmpdir(), 'open-skies-missions-'));
    mkdirSync(join(root, folder), { recursive: true });
    writeFileSync(join(root, folder, 'mission.json'), JSON.stringify(mission));
}

const solo = {
    id: 'solo',
    region: 'paris',
    title: 'Practice',
    name: 'Rafale C',
    aircraft: 'rafale'
};

it('shares a chart without inheriting another mission’s roster, guide or scenario', () => {
    save({ ...solo, order: 2 });
    save({ ...solo, id: 'display', companions: ['alpha-jet'], order: 1 });
    const catalog = readCatalog('data', root);
    const [display, practice] = catalog.missions.map(resolveMission);
    expect(display.id).toBe('display');
    expect(practice.id).toBe('solo');
    expect(practice.title).toBe('Practice');
    expect(practice.region).toBe(display.region);
    expect(practice.region).not.toHaveProperty('flights');
    expect(flightRoster(display).formation).toBe('alpha-jet');
    expect(flightRoster(practice).companions).toEqual([]);
    expect(catalog.missions.some((m) => m.id === 'paris')).toBe(false);
    expect(catalog.regions).toEqual(readCatalog().regions);
    const gulf = resolveMission({ ...solo, region: 'gulf' });
    expect(gulf.scenario).toBeUndefined();
    expect(gulf.music).toBeUndefined();
    expect(gulf.guide).toBeUndefined();
});

it('preserves showcase URLs and keeps unknown IDs out of direct launches', () => {
    const ids = ['saint-cyr', 'luxeuil', 'tehran', 'paris', 'al-dhafra'];
    expect(missions.map((m) => m.id).filter((id) => ids.includes(id))).toEqual(
        ids
    );
    expect(findMission('al-dhafra')).toMatchObject({
        region: { id: 'gulf' },
        scenario: 'provence',
        music: 'al-dhafra',
        guide: { label: 'Interception' }
    });
    expect(findMission('constructor')).toBeUndefined();
    expect(missionFor(null)).toBe(missions[0]);
});

it.each([
    [{ region: 'unknown' }, 'unknown region'],
    [{ id: 'renamed' }, 'mismatched flight id'],
    [{ id: 'tehran' }, 'duplicate flight id'],
    [{ scenario: 'provence' }, 'scenario'],
    [{ scenario: 'provence', region: 'gulf', aircraft: 'mirage' }, 'scenario'],
    [
        { scenario: 'provence', region: 'gulf', companions: ['alpha-jet'] },
        'scenario'
    ],
    [{ aircraft: 'phantom', range: 'southern' }, 'range region'],
    [{ music: 'unknown' }, 'music'],
    [{ guide: {} }, 'guide'],
    [
        {
            loadingSlides: [
                { image: '../escape', caption: 'Title', detail: 'Details' }
            ]
        },
        'loadingSlides'
    ]
])('rejects invalid standalone content %j', (fields, message) => {
    const mission = { ...solo, ...fields };
    save(mission, fields.id === 'renamed' ? 'solo' : mission.id);
    expect(() => readCatalog('data', root)).toThrow(message);
});
