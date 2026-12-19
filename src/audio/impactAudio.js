import { weaponImpacts } from '../effects/weaponImpacts.js';
import { bombPerspective } from './bombImpact.js';
import {
    impactRate,
    maverickLaunch,
    explosion,
    fracture,
    debris,
    grinding,
    fireBed,
    pop
} from './crashSound.js';

// Relative pitch, fracture level and combustion weight are artistic choices.
/** @type {Record<string,{material:string,pitch:number,breakup:number,blast:number}>} */
export const crashProfiles = {
    cessna: { material: 'wood', pitch: 1.26, breakup: 0.89, blast: 0.53 },
    mirage: { material: 'metal', pitch: 1.13, breakup: 0.94, blast: 0.97 },
    phantom: { material: 'metal', pitch: 0.85, breakup: 1.07, blast: 1.17 },
    'golden-crown': {
        material: 'metal',
        pitch: 1.24,
        breakup: 0.82,
        blast: 0.81
    },
    rafale: { material: 'metal', pitch: 0.98, breakup: 1, blast: 1.05 },
    'alpha-jet': { material: 'metal', pitch: 1.06, breakup: 0.77, blast: 0.71 },
    atlas: { material: 'propellers', pitch: 0.76, breakup: 1.25, blast: 1.26 }
};

/** @typedef {ReturnType<import('../effects/wreckage.js').createWreckage>['sound']} WreckSound */
/** @typedef {import('three').Vector3} Vector3 */

/** @type {Record<string,()=>Float32Array>} */
const generators = {
    launch: maverickLaunch,
    ground: () => explosion('ground'),
    runway: () => explosion('runway'),
    building: () => explosion('building'),
    water: () => explosion('water'),
    wood: () => fracture('wood'),
    metal: () => fracture('metal'),
    propellers: () => fracture('propellers'),
    clank: () => debris(false),
    thud: () => debris(true),
    grinding,
    roar: () => fireBed(false),
    crackle: () => fireBed(true),
    pop
};

/** @param {BaseAudioContext} context @param {AudioNode} output
 * @param {Set<AudioBufferSourceNode>} voices */
export function createImpactAudio(context, output, voices) {
    // A group of simultaneous blasts can outrun the master compressor's
    // attack. Bend their combined peaks before the shared cockpit filter.
    const bus = context.createGain();
    bus.gain.value = 0.2;
    const limiter = context.createWaveShaper();
    limiter.curve = Float32Array.from(
        { length: 2049 },
        (_, i) => 0.63 * Math.tanh((i / 1024 - 1) * 6.6)
    );
    bus.connect(limiter).connect(output);
    /** @type {Map<string,AudioBuffer>} */
    const samples = new Map();
    /** @param {string} name */
    function sample(name) {
        const cached = samples.get(name);
        if (cached) return cached;
        const data = (generators[name] ?? generators.ground)();
        const buffer = context.createBuffer(1, data.length, impactRate);
        buffer.getChannelData(0).set(data);
        samples.set(name, buffer);
        return buffer;
    }
    // Warm one buffer per task during loading, with synchronous fallback for
    // an immediate collision. No synthesis in the steady-state render loop.
    const pending = Object.keys(generators);
    function warm() {
        const name = pending.shift();
        if (!name || context.state === 'closed') return;
        sample(name);
        if (pending.length) setTimeout(warm, 12);
    }
    setTimeout(warm, 0);
    /** @type {Map<AudioBufferSourceNode, {start:number,end:number}>} */
    const bombs = new Map();
    /** @type {Set<AudioBufferSourceNode>} */
    const wreckVoices = new Set();

    /** @param {AudioBuffer} sample @param {number} level @param {number} rate
     * @param {{pan?:number,delay?:number,cutoff?:number,loop?:boolean,bomb?:boolean}} options */
    function play(
        sample,
        level,
        rate,
        { pan = 0, delay = 0, cutoff = 11000, loop = false, bomb = false } = {}
    ) {
        if (voices.size >= 16) return;
        const source = context.createBufferSource();
        source.buffer = sample;
        source.playbackRate.value = rate;
        source.loop = loop;
        const gain = context.createGain();
        gain.gain.value = level;
        const tone = context.createBiquadFilter();
        tone.type = 'lowpass';
        tone.frequency.value = cutoff;
        tone.Q.value = -3;
        const stereo = context.createStereoPanner();
        stereo.pan.value = pan;
        source.connect(tone).connect(stereo).connect(gain).connect(bus);
        voices.add(source);
        if (!bomb) wreckVoices.add(source);
        source.onended = () => {
            voices.delete(source);
            bombs.delete(source);
            wreckVoices.delete(source);
            source.disconnect();
            tone.disconnect();
            gain.disconnect();
            stereo.disconnect();
        };
        source.start(
            context.currentTime + delay,
            loop ? Math.random() * sample.duration : 0
        );
        return { source, gain: gain.gain, pan: stereo.pan };
    }

    /** @param {string} surface @param {number} distance @param {number} pan
     * @param {import('../effects/weaponImpacts.js').Weapon} [weapon] */
    function bombImpact(surface, distance, pan, weapon = 'mk82') {
        const {gain, rate} = weaponImpacts[weapon];
        const mix = bombPerspective(distance, pan);
        if (!mix.level || bombs.size >= 4) return;
        const voice = play(
            sample(surface),
            mix.level * gain,
            rate * (0.96 + Math.random() * 0.08),
            {
                ...mix,
                bomb: true
            }
        );
        if (voice) {
            const start = context.currentTime + mix.delay;
            bombs.set(voice.source, {
                start,
                end: start + (surface === 'water' ? 0.74 : 1.28) / rate
            });
        }
    }
    function ducking() {
        for (const { start, end } of bombs.values()) {
            if (context.currentTime >= start && context.currentTime < end)
                return true;
        }
        return false;
    }
    /** @type {WreckSound|null} */
    let current = null;
    /** @param {WreckSound} wreck */
    function collision(wreck) {
        const { severity, kind } = wreck.event;
        const { pitch, breakup, material, blast } =
            crashProfiles[wreck.aircraft];
        const rate = pitch * (0.96 + Math.random() * 0.08);
        if (kind === 'water') {
            play(sample('water'), (0.65 + 0.25 * severity) * blast, rate);
            return;
        }
        play(sample(material), breakup * (0.52 + 0.24 * severity), rate, {
            cutoff: kind === 'ground' ? 4800 : 10500
        });
        if (severity > 0) {
            play(
                sample(kind),
                blast * (severity === 2 ? 1 : 0.53),
                Math.sqrt(rate),
                { delay: 0.052 }
            );
        }
    }

    /** @type {ReturnType<typeof play>} */
    let drag;
    let nextContact = 0;
    /** @param {WreckSound} wreck @param {Vector3|undefined} listener @param {Vector3|undefined} right */
    function movement(wreck, listener, right) {
        const { event, slide, contacts } = wreck;
        const { pitch } = crashProfiles[wreck.aircraft];
        const dirt = event.kind === 'ground';
        const now = context.currentTime;
        if (slide > 0.35 && !drag) {
            drag = play(sample('grinding'), 0, pitch, {
                loop: true,
                cutoff: dirt ? 1250 : 6700
            });
        }
        if (drag) {
            const speed = Math.min(1, slide / 14);
            drag.gain.setTargetAtTime(speed * (dirt ? 0.4 : 0.64), now, 0.045);
            drag.source.playbackRate.setTargetAtTime(
                pitch * (0.58 + speed * 0.63),
                now,
                0.085
            );
            drag.pan.setTargetAtTime(
                direction(event.source, listener, right),
                now,
                0.06
            );
            if (slide <= 0.35) {
                drag.source.stop(now + 0.16);
                drag = undefined;
            }
        }
        // Closely spaced collisions compete for the same auditory space.
        // Keep the strongest one and suppress chatter from tiny bounces.
        if (!contacts.length || event.age < nextContact) return;
        const hit = contacts.reduce((a, b) => (a.speed > b.speed ? a : b));
        const heavy = /^(Hull|Engine|Wing)/.test(hit.name);
        play(
            sample(heavy ? 'thud' : 'clank'),
            Math.min(0.67, hit.speed * 0.064) * (dirt ? 0.61 : 1),
            pitch * (0.82 + 0.36 * Math.random()),
            {
                pan: direction(hit.position, listener, right),
                cutoff: dirt ? 1800 : 9400
            }
        );
        nextContact = event.age + 0.045;
    }

    /** @type {ReturnType<typeof play>} */
    let flame;
    /** @type {ReturnType<typeof play>} */
    let sparks;
    let nextPop = 0;
    /** @param {WreckSound} wreck @param {Vector3|undefined} listener @param {Vector3|undefined} right */
    function fire(wreck, listener, right) {
        const { severity, age, source, scale } = wreck.event;
        if (!severity || age < 0.35 || !source) return;
        const now = context.currentTime;
        const pan = direction(source, listener, right);
        const distance = listener ? source.distanceTo(listener) / scale : 32;
        const level =
            (severity === 2 ? 1 : 0.66) *
            (0.51 + 0.49 * Math.exp(-age / 7)) *
            Math.min(1.48, 42 / (10 + distance));
        flame ??= play(sample('roar'), 0, 0.92 + Math.random() * 0.16, {
            loop: true
        });
        sparks ??= play(sample('crackle'), 0, 0.89 + Math.random() * 0.22, {
            loop: true
        });
        flame?.gain.setTargetAtTime(level * 0.38, now, 0.16);
        sparks?.gain.setTargetAtTime(level * 0.29, now, 0.12);
        flame?.pan.setTargetAtTime(pan - 0.06, now, 0.08);
        sparks?.pan.setTargetAtTime(pan + 0.06, now, 0.08);
        if (age >= nextPop) {
            play(
                sample('pop'),
                level * (0.17 + 0.29 * Math.random()),
                0.72 + Math.random() * 0.71,
                { pan: pan + (Math.random() - 0.5) * 0.24 }
            );
            nextPop = age + 0.31 + Math.random() ** 2 * 2.7;
        }
    }

    function clearWreck() {
        for (const voice of wreckVoices) {
            voice.stop();
            voices.delete(voice);
        }
        wreckVoices.clear();
        current = null;
        drag = flame = sparks = undefined;
        nextContact = 0;
        nextPop = 1 + Math.random();
    }

    return {
        bombImpact,
        /** @param {number} side */
        launch(side) {
            play(sample('launch'), 0.81, 0.965 + Math.random() * 0.07, {
                pan: side * 0.42
            });
        },
        ducking,
        /** @param {WreckSound|null} wreck @param {boolean} crash
         * @param {Vector3} [listener] @param {Vector3} [right] */
        update(wreck, crash, listener, right) {
            if (wreck !== current) {
                clearWreck();
                current = wreck;
                if (wreck && crash) collision(wreck);
            }
            if (!wreck || wreck.event.kind === 'water') return;
            movement(wreck, listener, right);
            fire(wreck, listener, right);
        },
        reset() {
            clearWreck();
            for (const source of bombs.keys()) {
                source.stop();
                voices.delete(source);
            }
            bombs.clear();
        }
    };
}

/** @param {Vector3|undefined} point @param {Vector3|undefined} listener @param {Vector3|undefined} right */
function direction(point, listener, right) {
    if (!point || !listener || !right) return 0;
    const side =
        (point.x - listener.x) * right.x +
        (point.y - listener.y) * right.y +
        (point.z - listener.z) * right.z;
    return (0.85 * side) / Math.max(1, point.distanceTo(listener));
}
