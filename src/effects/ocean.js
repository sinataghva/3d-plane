import * as T from 'three';
import { SHORE_SIDE } from '../scenery/shoreMask.js';
import { CELLS } from '../scenery/terrainFormat.js';

// The three nearest rows and columns are already requested by the terrain
// stream. Keep each page in a modulo slot so moving the eye never scrolls or
// repaints the other columns. Grey marks missing data, including chart edges.
const side = 3 * SHORE_SIDE;
const waveSize = 256;
const bytes = side * side + waveSize ** 2 * 4;

/** @param {T.DataTexture} map */
function repeating(map) {
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.magFilter = T.LinearFilter;
    map.minFilter = T.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    return map;
}

// Periodic, wind-stretched height field. Store both slopes, height and
// independent foam breakup in one mipmapped tile shared by all wave scales.
function swellTexture() {
    const n = waveSize;
    const field = new Float32Array(n * n);
    const data = new Uint8Array(n * n * 4);
    let seed = 193;
    function noise() {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    }
    const grid = new Float32Array(n * n);
    for (let w = 8; w <= 128; w *= 2) {
        const h = w / 2;
        for (let i = 0; i < w * h; i++) grid[i] = noise() - 0.5;
        for (let j = 0; j < n; j++) {
            const z = (j * h) / n,
                r = Math.floor(z) * w,
                s = (r + w) % (w * h);
            const v = T.MathUtils.smoothstep(z - r / w, 0, 1);
            for (let i = 0; i < n; i++) {
                const x = (i * w) / n,
                    a = Math.floor(x),
                    b = (a + 1) % w;
                const u = T.MathUtils.smoothstep(x - a, 0, 1);
                field[i + j * n] +=
                    (((1 - v) * (grid[r + a] * (1 - u) + grid[r + b] * u) +
                        v * (grid[s + a] * (1 - u) + grid[s + b] * u)) *
                        8) /
                    w;
            }
        }
    }
    const byte = (/** @type {number} */ x) =>
        T.MathUtils.clamp(Math.round(127.5 + x), 0, 255);
    for (let i = 0; i < n * n; i++) {
        const row = i - (i % n);
        data[i * 4] = byte(
            (field[row + ((i + 1) % n)] - field[row + ((i + n - 1) % n)]) * 560
        );
        data[i * 4 + 1] = byte(
            (field[(i + n) % field.length] -
                field[(i + field.length - n) % field.length]) *
                650
        );
        data[i * 4 + 2] = byte(field[i] * 192);
        data[i * 4 + 3] = noise() * 255;
    }
    return repeating(new T.DataTexture(data, n, n));
}

/** @param {Uint8Array} buffer @param {number} slot @param {Uint8Array} [mask] */
function unpack(buffer, slot, mask) {
    let offset = ((slot % 3) + Math.floor(slot / 3) * side) * SHORE_SIDE;
    let k = 0;
    for (let j = 0; j < SHORE_SIDE; j++, offset += side) {
        if (!mask || mask.length === 1) {
            buffer.fill(
                mask ? mask[0] * 255 : 128,
                offset,
                offset + SHORE_SIDE
            );
            continue;
        }
        for (let i = offset; i < offset + SHORE_SIDE; i += 8) {
            const bits = mask[k++];
            for (let bit = 0; bit < 8; bit++)
                buffer[i + bit] = ((bits >> bit) & 1) * 255;
        }
    }
}

/** @param {import('../scenery/terrainStream.js').TerrainStream} stream
 * @param {import('../scenery/sceneryBudget.js').Budget} budget
 * @param {{value:number}} time */
export function createOcean(stream, budget, time) {
    if (!stream.grid.shore) return;
    const lease = budget.reserve(bytes, waveSize ** 2 * 8);
    if (!lease) return;
    const { grid } = stream,
        span = grid.step * CELLS;
    const slots = new Array(9).fill(-1);
    const buffer = new Uint8Array(side * side).fill(128);
    const mask = repeating(new T.DataTexture(buffer, side, side, T.RedFormat));
    const swell = swellTexture();
    lease.ready();
    const weather = new T.Vector3();
    const origin = new T.Vector2(grid.minX, grid.minZ);
    return {
        mask,
        swell,
        weather,
        origin,
        span,
        time,
        level: -grid.datum,
        /** @param {{x:number,z:number}} eye
         * @param {{rain:number,cover:number,night:number}} air @param {string} tier */
        update(eye, air, tier) {
            weather.set(
                Math.min(1, air.cover * 0.55 + air.rain * 0.65),
                air.night,
                tier === 'standard' ? 0 : 1
            );
            const cx = Math.floor((eye.x - grid.minX) / span),
                cz = Math.floor((eye.z - grid.minZ) / span);
            let changed = false;
            for (let z = cz - 1; z <= cz + 1; z++)
                for (let x = cx - 1; x <= cx + 1; x++) {
                    const slot =
                        T.MathUtils.euclideanModulo(x, 3) +
                        3 * T.MathUtils.euclideanModulo(z, 3);
                    const page = stream.page(x, z);
                    const address = page ? x + z * grid.columns : -1;
                    if (slots[slot] === address) continue;
                    slots[slot] = address;
                    unpack(buffer, slot, page?.mask);
                    changed = true;
                }
            if (changed) mask.needsUpdate = true;
        },
        dispose() {
            mask.dispose();
            swell.dispose();
            lease.release();
        }
    };
}

// The WebGL path has no offscreen mirrors. Keep the surface, moving sun
// and sky reflection on the same shoreline, including in the relief grid.
/** @param {T.MeshLambertMaterial} material @param {any} sun
 * @param {ReturnType<typeof createOcean>} [sea] */
export function webglOcean(material, sun, sea) {
    const previous = material.onBeforeCompile,
        key = material.customProgramCacheKey();
    material.customProgramCacheKey = () =>
        key + (sea ? '-ocean' : '-ocean-sky');
    material.onBeforeCompile = function (shader, renderer) {
        previous.call(this, shader, renderer);
        shader.uniforms.seaHorizon = sun.sky.horizon;
        if (sea)
            Object.assign(shader.uniforms, {
                seaTexture: { value: sea.swell },
                seaMask: { value: sea.mask },
                seaClock: sea.time,
                seaAir: { value: sea.weather },
                seaSun: { value: sun.direction },
                seaSunTint: { value: sun.sprite.material.color },
                seaSky: sun.sky.middle,
                seaOrigin: { value: sea.origin }
            });
        shader.fragmentShader =
            'uniform vec3 seaHorizon;\n' +
            (sea
                ? `
            uniform sampler2D seaTexture,seaMask;
            uniform float seaClock;
            uniform vec3 seaAir,seaSun,seaSky,seaSunTint;
            uniform vec2 seaOrigin;
        `
                : '') +
            shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `
            vec3 ray = -vViewPosition * mat3(viewMatrix);
            vec3 incident=normalize(ray);
            vec3 albedo=diffuseColor.rgb;
            float ocean=smoothstep(.025,.121,albedo.g-albedo.r)*smoothstep(.01,.13,albedo.b-albedo.r);
            vec3 base=mix(outgoingLight,seaHorizon,.84*ocean*pow(1.-abs(incident.y),4.));
            ${
                sea
                    ? `
            vec2 p=cameraPosition.xz+ray.xz;
            vec2 atlas=(p-seaOrigin)/${(3 * sea.span).toFixed(1)};
            float r=length(ray.xz);
            float local=1.-smoothstep(2300.,3900.,r);
            float mask=texture2D(seaMask,atlas).r;
            local*=smoothstep(.04,.37,abs(mask-.5));
            ocean=mix(ocean,smoothstep(.32,.68,mask),local);
            ocean*=1.-smoothstep(.7,9.,abs(cameraPosition.y+ray.y-(${sea.level.toFixed(5)})));
            vec2 bend=.16*sin(mat2(.71,-.83,.82,.33)*p*(6.2831853/690.));
            vec3 a=texture2D(seaTexture,p/243.+bend+vec2(.012,.002)*seaClock).rgb;
            vec3 b=texture2D(seaTexture,mat2(.8,-.6,.6,.8)*p/49.+vec2(.032,-.006)*seaClock).rgb;
            float detail=1.-smoothstep(350.,1650.,cameraPosition.y-(${sea.level.toFixed(5)}));
            detail*=1.-smoothstep(650.,5400.,r);
            vec2 slope=(a.rg+b.rg-1.)*(.25+.23*seaAir.x)*detail;
            vec3 n=normalize(vec3(slope.x,1.,slope.y));
            vec3 refl=reflect(incident,n);
            float shine=.05+.74*pow(1.-clamp(abs(dot(n,incident)),0.,1.),4.);
            float sunDot=clamp(dot(refl,normalize(seaSun)),0.,1.);
            float bank=local*(1.-textureLod(seaMask,atlas,4.).r);
            float foam=local*(1.-textureLod(seaMask,atlas,1.).r)+smoothstep(.69,.85,.5*(a.b+b.b))*seaAir.x*detail;
            vec3 tint=mix(vec3(.012,.118,.165),vec3(.042,.36,.33),smoothstep(.01,.48,bank));
            vec3 sea=mix(tint*(1.+.36*(a.b-.5)*detail),vec3(.88),clamp(foam,0.,1.))*(1.-.94*seaAir.y);
            sea=mix(sea,mix(seaHorizon,seaSky,smoothstep(0.,.32,refl.y)),shine);
            sea+=seaSunTint*pow(sunDot,380.)*3.*(1.-seaAir.y)*(1.-seaAir.x);
            base=mix(base,sea,ocean*(1.-smoothstep(5200.,14200.,r)));
            `
                    : ''
            }
            outgoingLight=base;
            #include <opaque_fragment>
        `
            );
    };
}
