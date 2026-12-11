import { Vector3 } from 'three';

/** @typedef {import('../flight/physics.js').PlanePosition} Position */
/** @typedef {{object: import('three').Object3D, engine: string, audible: () => boolean, power?: () => number}} AircraftContact */

/** Use the player's aircraft as the listening position and the camera's right
 * axis for stereo. Sources keep their identity when a formation changes order. */
export function createNearbyAircraftAudio() {
    /** @type {Array<AircraftContact & {level:number, pan:number, rate:number, distance:number, voice?: {source:AudioBufferSourceNode, gain:GainNode, stereo:StereoPannerNode}}>} */
    const contacts = [];
    const offset = new Vector3();
    let lastTime = 0;
    return {
        /** @param {AircraftContact} contact */
        add(contact) {
            contacts.push({
                ...contact,
                level: 0,
                pan: 0,
                rate: 1,
                distance: NaN
            });
        },
        /** @param {Position} listener @param {Vector3} right
         * @param {boolean} playing @param {AudioContext} context
         * @param {AudioNode} output @param {Map<string, AudioBuffer>} buffers */
        update(listener, right, playing, context, output, buffers) {
            let power = 0;
            const now = context.currentTime;
            const elapsed = now - lastTime;
            lastTime = now;
            for (const [index, contact] of contacts.entries()) {
                contact.level = 0;
                if (
                    !playing ||
                    !contact.audible() ||
                    !buffers.has(contact.engine)
                ) {
                    contact.distance = NaN;
                    continue;
                }
                contact.object.getWorldPosition(offset).sub(listener);
                const distance = offset.length();
                const travel = contact.distance - distance;
                contact.distance = distance;
                const turboprop = contact.engine === 'atlas-turboprop';
                const range = turboprop ? 4400 : 2200;
                if (distance >= range) continue;
                const fade = 1 - distance / range;
                const referenceDistance = turboprop ? 600 : 180;
                contact.level =
                    (0.48 * fade * fade) / (1 + distance / referenceDistance);
                contact.pan = offset.dot(right) / Math.max(distance, 8);
                // The four governed propellers stay close in pitch but beat against each other.
                const baseRate = turboprop
                    ? 0.994 + (index % 4) * 0.004
                    : 0.87 + (index % 7) * 0.035;
                contact.rate = baseRate;
                if (
                    turboprop ||
                    contact.engine === 'f5' ||
                    contact.engine === 'alpha-jet'
                ) {
                    // Independent, slow throttle fluctuations. Audio time keeps
                    // these smooth at any rendering frame rate.
                    const phase = index * 2.4;
                    const spool = Math.sin(now * (0.91 + index * 0.06) + phase);
                    const flutter = Math.sin(
                        now * (2.1 + index * 0.13) - phase
                    );
                    contact.level *= 0.94 + 0.06 * spool + 0.025 * flutter;
                    // Ignore jumps when changing aircraft or returning to the tab.
                    const continuous =
                        elapsed > 0 &&
                        elapsed < 0.5 &&
                        Math.abs(travel) < 750 * elapsed;
                    const closingSpeed = continuous
                        ? Math.max(-90, Math.min(90, travel / elapsed))
                        : 0;
                    const pitchDrift = turboprop ? 0.004 : 0.018;
                    contact.rate =
                        (baseRate *
                            (1 + pitchDrift * (spool + 0.39 * flutter)) *
                            343) /
                        (343 - closingSpeed);
                }
                if (contact.power) {
                    const throttle = contact.power();
                    contact.level *= 0.45 + 0.55 * throttle;
                    contact.rate *= 0.94 + 0.1 * throttle;
                }
                power += contact.level ** 2;
            }
            // Limit the combined energy of close wingmen without a hard volume step.
            const scale = 1 / Math.sqrt(1 + power / 0.48 ** 2);
            for (const [index, contact] of contacts.entries()) {
                const level = contact.level * scale;
                if (!contact.voice && level > 0) {
                    const buffer = buffers.get(contact.engine);
                    if (!buffer) continue;
                    const source = context.createBufferSource();
                    source.buffer = buffer;
                    source.loop = true;
                    source.playbackRate.value = contact.rate;
                    const gain = context.createGain();
                    gain.gain.value = 0;
                    const stereo = context.createStereoPanner();
                    source.connect(gain).connect(stereo).connect(output);
                    source.start(0, ((index + 1) * 0.73) % buffer.duration);
                    contact.voice = { source, gain, stereo };
                }
                if (contact.voice) {
                    const { source, gain, stereo } = contact.voice;
                    if (level && contact.engine !== 'jet')
                        source.playbackRate.setTargetAtTime(
                            contact.rate,
                            now,
                            0.12
                        );
                    gain.gain.setTargetAtTime(level, context.currentTime, 0.06);
                    stereo.pan.setTargetAtTime(
                        contact.pan,
                        context.currentTime,
                        0.06
                    );
                }
            }
            // Ease the local engine down by up to 8 dB as the other engines grow louder.
            return Math.max(0.4, 1 / Math.sqrt(1 + power / 0.18 ** 2));
        },
        dispose() {
            for (const { voice } of contacts) {
                if (!voice) continue;
                voice.source.stop();
                voice.source.disconnect();
                voice.gain.disconnect();
                voice.stereo.disconnect();
            }
            contacts.length = 0;
        }
    };
}
