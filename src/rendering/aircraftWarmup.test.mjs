import { afterEach, expect, it, vi } from 'vitest';
import { aircraftWarmup } from './aircraftWarmup.js';

afterEach(() => vi.restoreAllMocks());

function setup() {
    const original = vi.fn();
    const pipelines = {
        updateForRender: original,
        getForRender: vi.fn(),
        isReady: (record) => record.ready
    };
    const prepare = aircraftWarmup({ _pipelines: pipelines });
    const panel = (ready) => ({
        material: { userData: { aircraftFade: { far: false } } },
        ready
    });
    const submit = (record) => pipelines.updateForRender(record);
    return { original, pipelines, prepare, panel, submit };
}

it('uses async compilation and waits for every panel before fading', () => {
    const { original, pipelines, prepare, panel, submit } = setup();
    const body = panel(true),
        glass = panel(false);
    const job = prepare.enqueue([body, glass]);
    vi.spyOn(globalThis.performance, 'now').mockReturnValue(0);
    prepare.beginFrame();
    prepare.run(submit);
    expect(pipelines.getForRender).not.toHaveBeenCalled();
    prepare.beginFrame();
    expect(prepare.armed).toBe(true);
    prepare.run(submit);
    expect(prepare.armed).toBe(false);
    expect(job.ready()).toBe(false);
    expect(pipelines.getForRender).toHaveBeenCalledWith(glass, []);
    expect(pipelines.updateForRender).toBe(original);
    glass.ready = true;
    prepare.beginFrame();
    prepare.run(submit);
    expect(job.ready()).toBe(true);
    expect(pipelines.getForRender.mock.calls.map(([r]) => r)).toEqual([
        body,
        glass,
        glass
    ]);
});

it('bounds shared work per frame and forgets evicted panels', () => {
    const { prepare, panel, submit, pipelines } = setup();
    let time = 0;
    vi.spyOn(globalThis.performance, 'now').mockImplementation(() => time);
    const a = prepare.enqueue([panel(true), panel(true)]);
    const b = prepare.enqueue([panel(true)]);
    prepare.beginFrame();
    prepare.run(submit);
    prepare.beginFrame();
    prepare.run((item) => {
        submit(item);
        time += 4;
    });
    expect(a.ready()).toBe(false);
    expect(b.ready()).toBe(false);
    a.cancel();
    prepare.beginFrame();
    prepare.run(submit);
    expect(b.ready()).toBe(true);
    expect(pipelines.getForRender).toHaveBeenCalledTimes(2);
});

it('restores normal pipeline selection even after an interrupted draw', () => {
    const { original, pipelines, prepare, panel } = setup();
    prepare.enqueue([panel(true)]);
    prepare.beginFrame();
    prepare.beginFrame();
    expect(() =>
        prepare.run(() => {
            throw Error('interrupted');
        })
    ).toThrow('interrupted');
    expect(pipelines.updateForRender).toBe(original);
});
