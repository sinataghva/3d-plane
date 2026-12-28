import { expect, it } from 'vitest';
import { readRegions } from '../../scripts/scenery/regions.mjs';
import { aircraftCapabilities } from './capabilities.js';
import { flightRoster } from './roster.js';
import { sharedCoverage } from '../scenery/referenceFrame.js';

it('keeps the five authored launch and takeover lists independent of the host chart', () => {
    const regions = readRegions();
    const flights = regions.flatMap((r) => r.flights);
    const lineup = flights.map((f) => {
        const { primary, companions, range } = flightRoster(f);
        return [f.id, primary, companions, range];
    });
    expect(lineup).toEqual([
        ['al-dhafra', 'rafale', [], undefined],
        ['luxeuil', 'mirage', [], undefined],
        ['paris', 'rafale', ['alpha-jet', 'atlas'], undefined],
        ['saint-cyr', 'cessna', [], undefined],
        ['tehran', 'phantom', ['golden-crown'], 'southern']
    ]);
    const local = regions.find((r) => r.id === 'saint-cyr');
    const host = sharedCoverage(local, regions);
    expect(host.id).toBe('paris');
    const flight = {
        ...local.flights[0],
        region: host,
        name: 'Renamed departure'
    };
    expect(flightRoster(flight)).toEqual(flightRoster(local.flights[0]));
    expect(flightRoster(flight).companions).toEqual([]);
});

it('preserves rig, action and sound bindings for all seven controllable aircraft', () => {
    for (const [id, model, action, engine] of [
        ['cessna', 'robin', 'smoke', 'propeller'],
        ['mirage', 'mirage', 'gun', 'jet'],
        ['phantom', 'phantom', 'bomb', 'jet'],
        ['rafale', 'rafale', 'none', 'jet'],
        ['golden-crown', 'f5', 'maneuver', 'f5'],
        ['alpha-jet', 'alpha', 'maneuver', 'alpha-jet'],
        ['atlas', 'atlas', 'drop', 'atlas-turboprop']
    ])
        expect(aircraftCapabilities(id)).toMatchObject({
            model,
            action,
            engine
        });
});

it('does not infer a display or range from the primary aircraft', () => {
    for (const aircraft of ['cessna', 'mirage', 'phantom', 'rafale']) {
        expect(flightRoster({ aircraft })).toMatchObject({
            primary: aircraft,
            companions: [],
            formation: undefined,
            transport: undefined,
            range: undefined
        });
    }
});

it.each([
    { aircraft: 'unknown' },
    { aircraft: 'constructor' },
    { aircraft: 'atlas' },
    { companions: 'atlas' },
    { companions: ['unknown'] },
    { companions: ['rafale'] },
    { companions: ['alpha-jet', 'alpha-jet'] },
    { companions: ['atlas'] },
    { companions: ['atlas', 'alpha-jet'] },
    { companions: ['golden-crown', 'alpha-jet'] },
    { range: 'southern' },
    { aircraft: 'phantom', range: 'unknown' }
])('rejects invalid flight assignments %j', (invalid) => {
    expect(() => flightRoster({ aircraft: 'rafale', ...invalid })).toThrow();
});
