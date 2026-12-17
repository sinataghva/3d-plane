import {
    getAltitude,
    getVerticalSpeed,
    usesMetricSpeed
} from '../flight/flightMetrics.js';
import {
    audioSettings,
    audioMixer,
    takeOverMusic,
    saveAudioSettings,
    unlockAudio,
    hasUnlockedAudio,
    playMenuSound
} from './menuAudio.js';
import { aircraftCapabilities, isJet } from '../aircraft/capabilities.js';
import { synthesizeSonicBoom } from './sonicBoom.js';
import { createNearbyAircraftAudio } from './nearbyAircraft.js';
import { synthesizeCrash } from './crashSound.js';
import { bombImpactGain } from './bombImpact.js';
/** Audio mix derived from flight state; speed is metres per 60 Hz tick.
 * @param {import('../flight/physics.js').PlaneState} state */
export function flightMix(state, cockpit = false) {
    const power = Math.max(
        0,
        Math.min(
            1,
            isJet(state.aircraft)
                ? (state.enginePower ?? state.thrust)
                : state.thrust
        )
    );
    return {
        engine: 0.12 + power * 0.28,
        rate: (isJet(state.aircraft) ? 0.8 : 0.65) + power * 0.55,
        wind: Math.min(0.22, Math.max(0, state.speed * 60) / 1600),
        boost: state.afterburner ? 0.23 : 0,
        cutoff: cockpit ? 1400 : 14000,
        cabin: cockpit ? 0.65 : 1
    };
}

/** One persistent audio graph, with bounded loops and short event voices.
 * @param {string[]} displayEngines */
export function createFlightAudio(displayEngines = []) {
    /** @type {AudioContext} */
    let context;
    /** @type {GainNode} */
    let master;
    /** @type {BiquadFilterNode} */
    let filter;

    /** @type {GainNode} */
    let engines;
    /** @type {ReturnType<typeof audioMixer>['score']} */
    let score;
    let touchdownUntil = 0;
    let disposed = false;
    let active = false;
    const preferences = audioSettings();
    let gear = 1;
    let previousAircraft = '';
    let gearSoundUntil = 0;
    let nextShot = 0;
    let boomUntil = 0;
    let bombImpactUntil = 0;
    /** @type {AudioBuffer} */
    let boom;
    /** @type {AudioBuffer} */
    let crashSound;
    /** @type {AudioBuffer} */
    let shot;
    /** @type {AudioBuffer} */
    let impact;
    const loops = new Map();
    const nearby = createNearbyAircraftAudio();
    /** @type {Map<string, AudioBuffer>} */
    const nearbyBuffers = new Map();
    const voices = new Set();
    const bombVoices = new Set();
    const abort = new AbortController();
    /** @param {AudioParam} param @param {number} value */
    const ramp = (param, value, time = 0.08) =>
        param.setTargetAtTime(value, context.currentTime, time);
    /** @param {number} seconds */
    function noise(seconds) {
        const buffer = context.createBuffer(
            1,
            context.sampleRate * seconds,
            context.sampleRate
        );
        const data = buffer.getChannelData(0);
        let previous = 0;
        for (let i = 0; i < data.length; i++) {
            previous = (previous + (Math.random() * 2 - 1) * 0.12) / 1.12;
            data[i] = previous * 3;
        }
        return buffer;
    }
    /** @param {string} name @param {AudioBuffer} buffer @param {number} frequency */
    function loop(name, buffer, frequency) {
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const gain = context.createGain();
        gain.gain.value = 0;
        const tone = context.createBiquadFilter();
        tone.type = 'lowpass';
        tone.frequency.value = frequency;
        source
            .connect(tone)
            .connect(gain)
            .connect(name === 'gear' ? filter : engines);
        source.start();
        loops.set(name, { source, gain, tone });
    }
    /** @param {string} file */
    async function sample(file) {
        const response = await fetch(
            `${import.meta.env.BASE_URL}audio/${file}`,
            { signal: abort.signal }
        );
        if (!response.ok) throw new Error(`Audio unavailable: ${file}`);
        return context.decodeAudioData(await response.arrayBuffer());
    }
    async function load() {
        for (const [name, file] of [
            ['propeller', 'propeller.wav'],
            ['jet', 'jet.wav'],
            ['gun', 'gunfire.wav']
        ]) {
            try {
                const buffer = await sample(file);
                if (disposed) return;
                if (name === 'gun') {
                    shot = buffer;
                    continue;
                }
                loop(name, buffer, 12000);
                nearbyBuffers.set(name, buffer);
            } catch (error) {
                if (!disposed)
                    console.warn(
                        'Audio sample could not load; generated sound remains available.',
                        error
                    );
            }
        }
    }
    /** @param {string} name */
    async function loadDisplayEngine(name) {
        try {
            const buffer = await sample(name + '.wav');
            if (!disposed) nearbyBuffers.set(name, buffer);
        } catch (error) {
            if (!disposed)
                console.warn('Display engine could not load.', error);
        }
    }
    function unlock() {
        if (disposed) return;
        if (!context) {
            context = unlockAudio();
            const mix = audioMixer(context);
            master = mix.master;
            score = mix.score;
            filter = context.createBiquadFilter();
            filter.type = 'lowpass';
            filter.connect(mix.compressor);
            engines = context.createGain();
            engines.gain.value = preferences.engineLevel;
            engines.connect(filter);
            impact = noise(0.35);
            const crashData = synthesizeCrash(context.sampleRate);
            crashSound = context.createBuffer(
                1,
                crashData.length,
                context.sampleRate
            );
            crashSound.copyToChannel(crashData, 0);
            const boomData = synthesizeSonicBoom(context.sampleRate);
            boom = context.createBuffer(1, boomData.length, context.sampleRate);
            boom.copyToChannel(boomData, 0);
            loop('wind', noise(3), 2400);
            loop('boost', noise(3), 900);
            const motor = noise(2);
            const motorData = motor.getChannelData(0);
            for (let i = 0; i < motorData.length; i++) {
                const t = i / context.sampleRate;
                motorData[i] =
                    motorData[i] * 0.5 +
                    0.28 * Math.sin(2 * Math.PI * 420 * t) +
                    0.12 * Math.sin(2 * Math.PI * 840 * t);
            }
            loop('gear', motor, 1800);
            loop('fallback', noise(3), 500);
            void load();
            for (const engine of displayEngines) void loadDisplayEngine(engine);
        }
        if (context.state !== 'running' && context.state !== 'closed')
            void context.resume().catch(() => {});
    }
    if (hasUnlockedAudio()) unlock();
    window.addEventListener('pointerdown', unlock, {
        capture: true,
        signal: abort.signal
    });
    window.addEventListener('keydown', unlock, {
        capture: true,
        signal: abort.signal
    });
    const stopVoices = () => {
        for (const voice of voices) voice.stop();
        voices.clear();
        bombVoices.clear();
        boomUntil = 0;
        bombImpactUntil = 0;
    };
    const silence = () => {
        stopVoices();
        active = false;
        if (context) {
            master.gain.cancelScheduledValues(context.currentTime);
            master.gain.setValueAtTime(0, context.currentTime);
        }
    };
    window.addEventListener('blur', silence, { signal: abort.signal });
    document.addEventListener(
        'visibilitychange',
        () => {
            if (document.hidden) silence();
        },
        { signal: abort.signal }
    );
    /** @param {AudioBuffer} buffer @param {number} gainValue @param {number} duration */
    function burst(buffer, gainValue, duration, rate = 1, hold = 0) {
        if (!context || preferences.muted || voices.size >= 16) return;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = rate;
        const gain = context.createGain();
        gain.gain.setValueAtTime(gainValue, context.currentTime);
        gain.gain.setValueAtTime(gainValue, context.currentTime + hold);
        gain.gain.exponentialRampToValueAtTime(
            0.001,
            context.currentTime + duration
        );
        source.connect(gain).connect(filter);
        voices.add(source);
        source.onended = () => {
            source.disconnect();
            gain.disconnect();
            voices.delete(source);
        };
        source.start();
        source.stop(context.currentTime + duration);
        return source;
    }
    return {
        trackAircraft: nearby.add,
        mount() {
            const panel = document.createElement('fieldset');
            panel.className = 'audio-settings';
            panel.innerHTML = `<legend>Sound</legend>
                <label><input id="audio-muted" type="checkbox"> Mute</label>
                <label><input id="audio-music" type="checkbox"> Music</label>
                <label for="audio-volume">Volume</label><input id="audio-volume" type="range">
                <label for="audio-musicLevel">Music level</label><input id="audio-musicLevel" type="range">
                <label for="audio-engineLevel">Engine level</label><input id="audio-engineLevel" type="range">`;
            document.getElementById('deck-systems')?.append(panel);
            for (const key of /** @type {const} */ (['muted', 'music'])) {
                const box = /** @type {HTMLInputElement} */ (
                    panel.querySelector('#audio-' + key)
                );
                box.checked = preferences[key];
                box.onchange = () => {
                    preferences[key] = box.checked;
                    saveAudioSettings();
                    if (key === 'muted' && !box.checked)
                        void playMenuSound('switch-click');
                };
            }
            for (const key of /** @type {const} */ ([
                'volume',
                'musicLevel',
                'engineLevel'
            ])) {
                const slider = /** @type {HTMLInputElement} */ (
                    panel.querySelector('#audio-' + key)
                );
                slider.value = String(Math.round(preferences[key] * 100));
                slider.oninput = () => {
                    preferences[key] = Number(slider.value) / 100;
                    saveAudioSettings();
                };
            }
        },
        /** @param {import('../flight/physics.js').PlaneState} state @param {import('../flight/input.js').KeyboardState} keyboard @param {boolean} paused @param {boolean} cockpit
         * @param {{crash?:boolean, right?:import('three').Vector3, formation?:import('./musicDirector.js').Formation, remaining?:number}} options */
        update(
            state,
            keyboard,
            paused,
            cockpit,
            { crash = false, right, formation, remaining } = {}
        ) {
            if (!context) return;
            takeOverMusic();
            const audible =
                !paused &&
                !document.hidden &&
                !preferences.muted &&
                preferences.volume > 0;
            if ((!audible && voices.size) || (active && state.isCrashed))
                stopVoices();
            active = audible && !state.isCrashed;
            if (
                crash &&
                state.isCrashed &&
                audible &&
                context.state === 'running'
            )
                burst(crashSound, 1, crashSound.duration, 1, 0.65);
            const ownEngineScale = right
                ? nearby.update(
                      state.position,
                      right,
                      active,
                      context,
                      engines,
                      nearbyBuffers
                  )
                : 1;
            const mix = flightMix(state, cockpit);
            if (previousAircraft !== state.aircraft) {
                gear = state.gearExtension ?? 1;
                gearSoundUntil = 0;
                previousAircraft = state.aircraft ?? '';
            }
            if (Math.abs((state.gearExtension ?? 1) - gear) > 0.00001)
                gearSoundUntil = context.currentTime + 0.12;
            const gearMoving = context.currentTime < gearSoundUntil;
            const firing =
                keyboard.space &&
                aircraftCapabilities(state.aircraft).weapon === 'gun';
            // Leave room for foreground effects without changing the volume setting.
            const background =
                context.currentTime < bombImpactUntil
                    ? 0.18
                    : context.currentTime < boomUntil
                      ? 0.3
                      : firing
                        ? 0.4
                        : gearMoving
                          ? 0.6
                          : 1;
            ramp(
                master.gain,
                audible && (active || voices.size > 0)
                    ? preferences.volume * mix.cabin
                    : 0,
                0.025
            );
            const musicLevel =
                preferences.music && !state.isCrashed
                    ? preferences.musicLevel
                    : 0;
            const music = score.update(
                state.aircraft,
                musicLevel,
                active,
                context.currentTime < touchdownUntil
                    ? 0.45
                    : Math.sqrt(background),
                musicLevel
                    ? {
                          speed:
                              state.speed *
                              (usesMetricSpeed(state.aircraft) ? 216 : 90),
                          height: getAltitude(state),
                          vertical: getVerticalSpeed(state) * 60,
                          airborne: state.isAirborne,
                          heading: state.yawAngle,
                          bank: state.rollAngle,
                          boost: !!state.afterburner,
                          power: state.thrust,
                          gear: !!state.gearDown,
                          smoke: !!state.smokeOn,
                          formation,
                          remaining
                      }
                    : undefined
            );
            const balance = Math.min(1, music / 0.8);
            const bed =
                state.aircraft === 'atlas'
                    ? 0.19
                    : state.aircraft === 'cessna'
                      ? 0.4
                      : 0.32;
            ramp(
                engines.gain,
                preferences.engineLevel * (1 - (1 - bed) * balance),
                0.24
            );
            ramp(
                filter.frequency,
                Math.min(mix.cutoff, 14000 - 11300 * balance)
            );
            const engine = isJet(state.aircraft) ? 'jet' : 'propeller';
            // The four spatial Atlas propellers already supply the player's engine sound.
            const engineBackground =
                state.aircraft === 'atlas' ? 0 : background * ownEngineScale;
            for (const [name, layer] of loops) {
                const level =
                    name === engine
                        ? mix.engine * engineBackground
                        : name === 'wind'
                          ? mix.wind * background
                          : name === 'boost'
                            ? mix.boost * engineBackground
                            : name === 'fallback' && !loops.has(engine)
                              ? mix.engine * engineBackground
                              : name === 'gear' && gearMoving
                                ? 0.5
                                : 0;
                ramp(layer.gain.gain, active ? level : 0);
                if (name === engine)
                    ramp(layer.source.playbackRate, mix.rate, 0.25);
            }
            gear = state.gearExtension ?? 1;
            if (active && firing && context.currentTime >= nextShot) {
                burst(
                    shot || impact,
                    isJet(state.aircraft) ? 0.85 : 0.75,
                    0.13,
                    isJet(state.aircraft) ? 0.85 : 1.1,
                    0.025
                );
                nextShot =
                    context.currentTime +
                    (isJet(state.aircraft) ? 0.055 : 0.15);
            }
        },
        sonicBoom() {
            if (!context || !active || preferences.muted || document.hidden)
                return;
            boomUntil = context.currentTime + 0.9;
            burst(boom, 0.95, 1.25, 1, 0.16);
        },
        /** Small procedural impact cue, attenuated with distance. No delayed playback.
         * @param {string} kind @param {number} distance */
        bombImpact(kind, distance) {
            if (
                !context ||
                !active ||
                preferences.muted ||
                document.hidden ||
                distance >= 6000 ||
                bombVoices.size >= 4
            )
                return;
            const source = burst(
                kind === 'water' ? impact : boom,
                bombImpactGain(distance),
                kind === 'water' ? 0.8 : 1.6,
                kind === 'water' ? 0.6 : 0.7,
                0.12
            );
            if (source) {
                // Give audible impacts their own foreground window; releasing
                // a bomb does not affect engine volume.
                bombImpactUntil =
                    context.currentTime + (kind === 'water' ? 0.8 : 1.6);
                bombVoices.add(source);
                source.addEventListener(
                    'ended',
                    () => bombVoices.delete(source),
                    { once: true }
                );
            }
        },
        reset() {
            stopVoices();
            score?.reset();
            touchdownUntil = 0;
            nextShot = 0;
            gearSoundUntil = 0;
        },
        /** @param {number} sink */
        touchdown(sink) {
            if (!active) return;
            touchdownUntil = context.currentTime + 0.45;
            burst(impact, Math.min(0.5, 0.15 + Math.abs(sink) * 0.04), 0.35);
        },
        dispose() {
            disposed = true;
            takeOverMusic();
            abort.abort();
            nearby.dispose();
            score?.reset();
            for (const layer of loops.values()) layer.source.stop();
            for (const voice of voices) voice.stop();
            if (context) void context.close();
        }
    };
}
