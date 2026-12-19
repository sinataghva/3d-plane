// Fixed-rate, mono source material. Web Audio resamples and places each voice
// in stereo. All of these short buffers are reused for the life of a flight.
export const impactRate = 24000;
const tau = 2 * Math.PI;

/** @param {number} seconds @param {number} seed */
function sound(seconds, seed) {
    const data = new Float32Array(Math.round(seconds * impactRate));
    const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    // Two one-pole filters split the same excitation into a low thud,
    // a midrange roar audible on small speakers, and a bright brittle edge.
    /** @param {number} start @param {number} duration @param {(t:number,low:number,mid:number,high:number)=>number} draw */
    function layer(start, duration, draw) {
        const first = Math.round(start * impactRate);
        const length = Math.min(
            data.length - first,
            Math.round(duration * impactRate)
        );
        let low = 0,
            mid = 0;
        for (let i = 0; i < length; i++) {
            const white = random() * 2 - 1;
            low += (white - low) * 0.036;
            mid += (white - mid) * 0.31;
            data[first + i] +=
                draw(i / impactRate, low * 6, (mid - low) * 2.4, white - mid) *
                Math.min(1, i / 16, (length - i - 1) / 80);
        }
    }
    /** @param {number} start @param {number} pitch @param {number} strength @param {number} decay */
    function strike(start, pitch, strength, decay) {
        layer(
            start,
            5 * decay,
            (t, low, mid, high) =>
                strength *
                (0.41 * Math.sin(tau * pitch * t) +
                    0.23 * Math.sin(tau * pitch * 2.71 * t) +
                    low * 0.32 +
                    (high + mid) * Math.exp(-t * 135)) *
                Math.exp(-t / decay)
        );
    }
    function finish() {
        for (let i = 0; i < data.length; i++) {
            data[i] =
                0.94 *
                Math.tanh(data[i]) *
                Math.min(1, (data.length - 1 - i) / 480);
        }
        return data;
    }
    return { random, layer, strike, finish };
}

/** A single pressure front, expanding noisy body and reflected fragments.
 * @param {string} surface */
export function explosion(surface) {
    const water = surface === 'water';
    const hard = surface === 'runway' || surface === 'building';
    const { layer, random, strike, finish } = sound(
        water ? 2.45 : 2.8,
        water ? 171 : hard ? 679 : 947
    );
    if (water) {
        layer(
            0,
            0.85,
            (t, low, mid) =>
                (1.3 * low +
                    0.34 * mid +
                    0.62 *
                        Math.sin(
                            tau * (42 * t + 2.6 * (1 - Math.exp(-22 * t)))
                        )) *
                Math.exp(-t * 7)
        );
        // Broad sheet of spray, then scattered droplets falling back in.
        layer(
            0.025,
            2.4,
            (t, low, mid, high) =>
                (low * 0.39 + mid * 0.68 + high * 0.41) *
                (1 - Math.exp(-t * 16)) *
                Math.exp(-t * 1.95)
        );
        for (let i = 0; i < 160; i++) {
            const at = 0.23 + random() * 1.97;
            const hz = 370 + random() * 1900;
            layer(
                at,
                0.06,
                (t, low, mid) =>
                    (0.19 * mid +
                        0.06 * low +
                        0.055 * Math.sin(tau * hz * t * (1 + t * 7))) *
                    Math.exp(-t * 90 - at * 0.77)
            );
        }
        return finish();
    }
    const edge = hard ? 1 : 0.53;
    layer(
        0,
        0.27,
        (t, low, mid, high) =>
            (1.3 * low + edge * (1.5 * mid + high)) * Math.exp(-t * 33)
    );
    layer(0.009, 2.77, (t, low, mid) => {
        const pitch = tau * (41 * t + 4.1 * (1 - Math.exp(-t * 23)));
        const pressure = 0.87 * Math.sin(pitch) + 0.26 * Math.sin(pitch * 2.07);
        const swell = 1 + 0.18 * Math.sin(t * 23) + 0.12 * Math.sin(t * 39);
        return (
            (pressure * Math.exp(-t * 7.8) +
                swell * (1.05 * low + 0.28 * mid) * Math.exp(-t * 2.16)) *
            Math.min(1, t * 120)
        );
    });
    if (hard) {
        layer(
            0.087,
            0.64,
            (t, low, mid, high) =>
                (0.67 * low + 0.54 * mid + 0.32 * high) * Math.exp(-t * 6.4)
        );
    }
    const building = surface === 'building';
    const fragments = building ? 46 : hard ? 16 : 9;
    for (let i = 0; i < fragments; i++) {
        const at = 0.1 + random() ** 1.5 * (building ? 2.12 : 1.55);
        const strength =
            (building ? 0.56 : hard ? 0.32 : 0.17) *
            (0.35 + random()) *
            Math.exp(-at * 0.96);
        strike(
            at,
            (hard && !building ? 430 : 85) + random() * (building ? 510 : 800),
            strength,
            0.014 + random() * 0.045
        );
    }
    return finish();
}

/** A crushing onset followed by material-specific fractures. The combustion
 * blast is a separate voice so a belly landing can break up without igniting.
 * @param {string} material */
export function fracture(material) {
    const wood = material === 'wood';
    const props = material === 'propellers';
    const { layer, strike, random, finish } = sound(
        1.4,
        wood ? 135 : props ? 793 : 41
    );
    layer(
        0,
        1.4,
        (t, low, mid, high) =>
            (low * 0.94 + mid * 0.64 + high * 0.5) * Math.exp(-t * 5) +
            Math.sin(tau * (64 * t + 2.9 * (1 - Math.exp(-24 * t)))) *
                0.7 *
                Math.exp(-t * 13)
    );
    for (let i = 0; i < (props ? 25 : wood ? 14 : 20); i++) {
        const at = 0.006 + random() ** 1.85 * 1.14;
        strike(
            at,
            (wood ? 490 : 105) + random() * (wood ? 1650 : 690),
            (0.38 + random() * 0.6) * Math.exp(-at * 1.9),
            wood ? 0.013 : 0.027 + random() * 0.065
        );
    }
    if (props) {
        for (let i = 0; i < 8; i++)
            strike(
                0.07 + i * 0.042 + i * i * 0.009,
                155 - i * 11,
                0.72 - i * 0.054,
                0.063
            );
    }
    return finish();
}

/** @param {boolean} heavy */
export function debris(heavy) {
    const { strike, finish } = sound(0.48, heavy ? 291 : 98);
    strike(0, heavy ? 147 : 545, 0.89, 0.075);
    strike(0.017, heavy ? 328 : 1213, 0.47, 0.045);
    return finish();
}

export function grinding() {
    const { layer, random, strike, finish } = sound(2.37, 313);
    layer(0, 2.37, (t, low, mid, high) => {
        const grain =
            0.57 +
            0.18 * Math.sin(t * 56) +
            0.14 * Math.sin(t * 139) +
            0.09 * Math.sin(t * 13);
        const squeal = Math.sin(tau * 713 * t + Math.sin(t * 12) * 13);
        return (low * 0.47 + mid * 0.64 + high * 0.24 + squeal * 0.12) * grain;
    });
    for (let i = 0; i < 78; i++)
        strike(random() * 2.29, 142 + random() * 580, 0.25, 0.016);
    return finish();
}

/** @param {boolean} bright */
export function fireBed(bright) {
    const duration = bright ? 4.31 : 5.83;
    const { layer, random, finish } = sound(duration, bright ? 778 : 562);
    layer(0, duration, (t, low, mid, high) => {
        const billow =
            0.52 +
            0.19 * Math.sin(t * 5.31) +
            0.17 * Math.sin(t * 3.8) +
            0.09 * Math.sin(t * 17);
        return (
            (bright ? mid * 0.25 + high * 0.12 : low * 0.64 + mid * 0.17) *
            billow
        );
    });
    for (let i = 0; i < (bright ? 108 : 37); i++) {
        const at = random() * (duration - 0.085);
        const strength = 0.15 + random() ** 3 * 0.49;
        layer(
            at,
            0.08,
            (t, low, mid, high) =>
                strength * (high + 0.45 * mid + 0.31 * low) * Math.exp(-t * 143)
        );
    }
    return finish();
}

export function pop() {
    const { layer, finish } = sound(0.19, 728);
    for (const start of [0, 0.013, 0.047]) {
        layer(
            start,
            0.13,
            (t, low, mid, high) =>
                (low * 0.84 + mid * 0.42 + high) *
                Math.exp(-t * 79 - start * 30)
        );
    }
    return finish();
}

// A rail clack and ignition pulse, then a moving band of exhaust noise.
// The upper frequencies drop away first as the motor recedes.
export function maverickLaunch() {
    const { strike, layer, finish } = sound(2.15, 6502);
    strike(0, 620, 0.59, 0.016);
    strike(0.012, 312, 0.48, 0.028);
    layer(0.024, 0.36, (t, low, mid, high) => {
        const phase = tau * (56 * t + 3.2 * (1 - Math.exp(-37 * t)));
        return (
            (low + 1.15 * mid + high) * Math.exp(-t * 44) +
            0.84 * Math.sin(phase) * Math.exp(-t * 12)
        );
    });
    let body = 0,
        ring = 0;
    layer(0.031, 2.11, (t, low, mid, high) => {
        const near = Math.exp(-t * 3.3);
        const sweep = 0.065 + 0.39 * near;
        ring += sweep * (mid - body - 0.46 * ring);
        body += sweep * ring;
        const flutter = 1 + 0.1 * Math.sin(131 * t) + 0.08 * Math.sin(197 * t);
        const roar =
            0.74 * low + 0.42 * body + near * (0.53 * mid + 0.32 * high);
        return roar * flutter * (1 - Math.exp(-t * 29)) * Math.exp(-t * 2.23);
    });
    return finish();
}
