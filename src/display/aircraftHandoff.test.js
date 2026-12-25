import { expect, it, vi } from 'vitest';
import { flightRoster } from '../aircraft/roster.js';
import { createInputController } from '../flight/input.js';
import { createAtlasPilot } from './atlasPilot.js';
import { createGoldenCrownPilot } from './goldenCrownPilot.js';
import { createAircraftHandoff } from './aircraftHandoff.js';

function setup(patrouille = false) {
    const roster = flightRoster(
        patrouille
            ? { aircraft: 'rafale', companions: ['alpha-jet', 'atlas'] }
            : { aircraft: 'phantom', companions: ['golden-crown'] }
    );
    const input = createInputController(roster.primary);
    const formation = createGoldenCrownPilot({ height: () => 0 }, patrouille);
    const atlas = createAtlasPilot({ height: () => 0, obstacle: () => '' });
    const primary = {
        id: roster.primary,
        label: patrouille ? 'Return to Rafale' : 'Return to F-4',
        release: vi.fn(),
        takeControl: vi.fn()
    };
    const refresh = vi.fn(() => {
        const players = [formation, atlas].filter(
            (pilot) => pilot.mode === 'player'
        );
        expect(players).toHaveLength(handoff.active ? 1 : 0);
        expect(players[0]?.flight.aircraft ?? roster.primary).toBe(
            handoff.activeAircraft
        );
    });
    // Bindings are intentionally in a different order than the flight.
    const handoff = createAircraftHandoff(
        roster,
        [
            ...(patrouille
                ? [{ id: 'atlas', label: 'Fly A400M Atlas', ...atlas }]
                : []),
            { id: roster.companions[0], label: 'Fly team', ...formation },
            primary
        ],
        input.reset,
        refresh
    );
    return { handoff, input, formation, atlas, primary, refresh };
}

it('preserves one unattended primary through Patrouille, Atlas and a crash return', () => {
    const { handoff, input, formation, atlas, primary, refresh } = setup(true);
    expect(handoff.crashDestination('rafale')).toBe('');
    handoff.cycle();
    expect(handoff.activeAircraft).toBe('alpha-jet');
    input.key(' ', true);
    expect(input.state.maneuverPresses).toBe(1);
    formation.flight.isCrashed = true;
    expect(handoff.crashDestination('alpha-jet')).toBe('Fly A400M Atlas');
    handoff.cycle();
    expect(formation.mode).toBe('return');
    expect(handoff.activeAircraft).toBe('atlas');
    expect(input.state.maneuverPresses).toBe(0);
    input.key(' ', true, true);
    expect(input.state.dropPresses).toBe(0);
    input.pressPointer(1, 'space');
    expect(input.state.dropPresses).toBe(1);
    expect(handoff.crashDestination('atlas')).toBe('Return to Rafale');
    handoff.cycle();
    expect(handoff.activeAircraft).toBe('rafale');
    expect(atlas.mode).toBe('return');
    expect(input.state.dropPresses).toBe(0);
    expect(primary.release).toHaveBeenCalledTimes(1);
    expect(primary.takeControl).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(3);
});

it('discards pending bombs and formation taps, including rapid reentry during rejoin', () => {
    const { handoff, input, formation } = setup();
    input.pressPointer(1, 'space');
    expect(input.state.bombPresses).toBe(1);
    handoff.cycle();
    expect(handoff.nextLabel).toBe('Return to F-4');
    expect(handoff.crashDestination('golden-crown')).toBe(handoff.nextLabel);
    expect(input.state.bombPresses).toBe(0);
    input.releasePointer(1);
    input.pressPointer(2, 'space');
    expect(input.state.maneuverPresses).toBe(1);
    handoff.cycle();
    expect(formation.mode).toBe('return');
    expect(input.state.maneuverPresses).toBe(0);
    expect(input.state.bombPresses).toBe(0);
    for (let i = 0; i < 10; i++) handoff.cycle();
    expect(handoff.activeAircraft).toBe('phantom');
    expect(formation.mode).toBe('return');
});

it('exits straight to the primary without visiting Atlas, including repeated resets', () => {
    const { handoff, atlas, primary } = setup(true);
    handoff.cycle();
    handoff.exit();
    handoff.exit();
    expect(handoff.active).toBe(false);
    expect(atlas.mode).toBe('script');
    expect(primary.takeControl).toHaveBeenCalledTimes(1);
});

it('ignores solo cycles and rejects incomplete assignments before releasing anyone', () => {
    const release = vi.fn();
    const primary = {
        id: 'mirage',
        label: 'Mirage',
        release,
        takeControl: vi.fn()
    };
    const roster = { primary: 'mirage', companions: [] };
    const handoff = createAircraftHandoff(roster, [primary], vi.fn(), vi.fn());
    handoff.cycle();
    expect(handoff.nextLabel).toBe('');
    expect(() =>
        createAircraftHandoff(
            { ...roster, companions: ['missing'] },
            [primary],
            vi.fn(),
            vi.fn()
        )
    ).toThrow('Missing pilot');
    expect(release).not.toHaveBeenCalled();
});
