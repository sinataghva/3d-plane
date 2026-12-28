import { setAnchor } from '../rendering/localOrigin.js';
import { weaponImpacts } from './weaponImpacts.js';
import * as THREE from 'three';

export const BOMB_LIFETIME = 16;
export const MAX_IMPACTS = 16;
const limit = (MAX_IMPACTS + 1) * 96;
const fade = THREE.MathUtils.smoothstep;

// Keep the burn sites fixed on the hull. Their clocks must be independent of
// their bearing, or the brightest flame travels around the wreck like a wheel.
// Low and balanced use the first five and eight sites, respectively.
const burnSites = [
    { x: 0, z: 0, phase: 0.82, rate: 1.23 },
    { x: -1.9, z: 0.73, phase: 0.13, rate: 1.4 },
    { x: 1.8, z: -0.75, phase: 0.36, rate: 0.9 },
    { x: 1.2, z: 0.9, phase: 0.75, rate: 1.1 },
    { x: -1, z: -0.97, phase: 0.55, rate: 1.59 },
    { x: 2.5, z: 0.3, phase: 0.91, rate: 1.34 },
    { x: -0.5, z: 1.05, phase: 0.03, rate: 0.85 },
    { x: -2.35, z: -0.36, phase: 0.39, rate: 1.06 },
    { x: 0.4, z: -1.1, phase: 0.64, rate: 1.49 },
    { x: -1.15, z: 0.25, phase: 0.48, rate: 1.18 },
    { x: 0.79, z: -0.23, phase: 0.21, rate: 0.98 },
    { x: 0.36, z: 0.69, phase: 0.52, rate: 1.62 }
];

/** Tileable fractal noise. Two moving samples give the fire its rolling edges. */
function turbulence() {
    const n = 256;
    const data = new Uint8Array(n * n * 4);
    let seed = 173;
    for (let frequency = 4; frequency <= 128; frequency *= 2) {
        const grid = Float32Array.from({ length: frequency ** 2 }, () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 4294967296;
        });
        /** @param {number} x @param {number} y */
        const at = (x, y) =>
            grid[(x % frequency) + (y % frequency) * frequency];
        for (let j = 0; j < n; j++)
            for (let i = 0; i < n; i++) {
                const x = (i * frequency) / n,
                    y = (j * frequency) / n,
                    a = Math.floor(x),
                    b = Math.floor(y);
                const u = fade(x - a, 0, 1),
                    v = fade(y - b, 0, 1);
                const f =
                    (at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - v) +
                    (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * v;
                data[(i + j * n) * 4] += Math.floor(
                    f * 108 * (4 / frequency) ** 0.74
                );
            }
    }
    const texture = new THREE.DataTexture(data, n, n);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}

// Each instance carries a center, size, angle, opacity, material and local clock.
// Smoke and flame share one depth-sorted draw. Surface marks lie in the XZ plane.
const vertexShader = `
attribute vec3 center;
attribute vec4 shape;
attribute vec4 effect;
varying vec2 p;
varying vec4 fx;
void main(){
    p=uv*2.-1.;
    fx=effect;
    vec2 d=position.xy*shape.xy;
    float c=cos(shape.z), s=sin(shape.z);
    d=mat2(c,s,-s,c)*d;
    vec4 view=modelViewMatrix*vec4(center,1.);
    if(effect.x>=6. && (effect.x<9. || effect.x>9.5)) view+=modelViewMatrix*vec4(d.x,0.,d.y,0.);
    else view.xy+=d;
    gl_Position=projectionMatrix*view;
}`;
const fragmentShader = `
uniform sampler2D noiseMap;
varying vec2 p;
varying vec4 fx;
void main(){
    float k=fx.x,t=fx.y;
    vec2 local=p;
    // Wreck flames stay rooted. Only the upper plume bends in the breeze.
    if(k<0.){
        float tip=smoothstep(-.7,1.,p.y);
        local.x+=(.16*sin(t*4.3+fx.w*18.)+.11*sin(t*7.9))*tip;
        local.x*=.93+tip*.76;
    }
    float r=length(local);
    if(r>1.) discard;
    vec2 q=local*.39+vec2(fx.w,-t*.21);
    float n=texture2D(noiseMap,q).r;
    float b=texture2D(noiseMap,q*2.35+vec2(n*.23,t*.29)).r;
    float field=(n-.47)*.98+(b-.46)*.51;
    float density=1.-r+field;
    float a=smoothstep(.02,.48,density)*(1.-smoothstep(.76,1.,r));
    vec3 col;
    if(k<.5){
        float cooling=k<0. ? .28+.28*p.y : .22*t;
        float heat=clamp(density*.8+.28*b-cooling,0.,1.);
        col=mix(vec3(.29,.045,.009),vec3(1.,.26,.012),smoothstep(.08,.38,heat));
        col=mix(col,vec3(1.,.79,.16),smoothstep(.36,.72,heat));
        col=mix(col,vec3(1.,.99,.84),smoothstep(.69,.99,heat));
    }else if(k<1.5){
        float shade=clamp(.24+field+.24*p.y+.045*t,0.,1.);
        col=mix(vec3(.052,.045,.052),vec3(.57,.56,.54),shade);
        col+=vec3(.37,.105,.014)*max(0.,1.-t*1.35);
    }else if(k<2.5) col=vec3(.58,.445,.315)+field*.45;
    else if(k<3.5) col=vec3(.56,.54,.51)+field*.48;
    else if(k<4.5) col=vec3(.82,.92,.97)+field*.38;
    else if(k<5.5) {col=vec3(1.,.74,.23);a=pow(1.-r,1.3);}
    else if(k<6.5) {col=vec3(.084,.061,.049);a*=.87+field*.43;}
    else if(k<7.5) {col=vec3(.86,.95,1.);a=1.-smoothstep(.008,.095,abs(r-.86+field*.08));}
    else if(k<8.5) {col=vec3(.99,.74,.38);a=pow(1.-r,2.);}
    else if(k<9.5) {col=vec3(.24,.22,.21)+field*.23;a=1.-smoothstep(.48,.64,max(abs(p.x),abs(p.y))+field*.25);}
    else {col=vec3(.86,.74,.58);a=1.-smoothstep(.01,.13,abs(r-.84+field*.11));}
    if(a*fx.z<.004) discard;
    gl_FragColor=vec4(col,a*fx.z);
}`;

/** @typedef {{position:THREE.Vector3,kind:string,age:number,scale:number,seed:number,severity:number,rate?:number,source?:THREE.Vector3,prop?:string}} Impact */
/** @param {THREE.Scene} scene */
export function createImpacts(scene) {
    const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    const noiseMap = turbulence();
    const geometry = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    geometry.setAttribute('uv', quad.getAttribute('uv'));
    /** @param {string} name @param {number} size */
    function attribute(name, size) {
        const buffer = new THREE.InstancedBufferAttribute(
            new Float32Array(limit * size),
            size
        ).setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute(name, buffer);
        return buffer;
    }
    const centers = attribute('center', 3),
        shapes = attribute('shape', 4),
        effects = attribute('effect', 4);
    const material = new THREE.ShaderMaterial({
        uniforms: { noiseMap: { value: noiseMap } },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        // Runway paint already uses -3. Keep surface effects ahead of it.
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -4,
        side: THREE.DoubleSide
    });
    material.forceSinglePass = true;
    const batch = new THREE.Mesh(geometry, material);
    batch.name = 'Impact plumes';
    batch.frustumCulled = false;
    batch.renderOrder = 3;
    batch.visible = false;
    // Keep a single light registered to avoid shader recompilation at impact.
    const light = new THREE.PointLight(0xff9b37, 0, 60);
    scene.add(batch, light);
    const pool = Array.from({ length: limit }, () => ({
        x: 0,
        y: 0,
        z: 0,
        w: 0,
        h: 0,
        angle: 0,
        k: 0,
        time: 0,
        alpha: 0,
        phase: 0,
        depth: 0
    }));
    /** @type {typeof pool} */
    const queue = [];
    /** @type {Impact[]} */
    const bombs = [];
    let serial = 0;
    /** @param {THREE.Camera} camera @param {Impact|null} crash */
    function render(camera, crash) {
        light.intensity = 0;
        queue.length = 0;
        batch.visible = false;
        if (!bombs.length && !crash) return;
        camera.updateMatrixWorld();
        const view = camera.matrixWorldInverse.elements;
        /** @param {Impact} e */
        function draw(e) {
            const { position: p, kind, age: t, scale: s, severity, seed } = e;
            const water = kind === 'water',
                wreck = !!e.source;
            const distance = p.distanceTo(camera.position);
            if (distance > 8500) return;
            const sparse =
                reduced?.matches ||
                scene.userData.tier === 'standard' ||
                scene.userData.quality === 'low' ||
                distance > 1300 ||
                bombs.length > 8;
            const count = sparse
                ? 5
                : scene.userData.tier === 'high' ||
                    scene.userData.quality === 'balanced'
                  ? 8
                  : burnSites.length;
            const end = water ? 6 : BOMB_LIFETIME;
            const shed = e.prop === 'shed',
                tank = e.prop === 'tank';
            const dust = kind === 'ground' || shed ? 2 : 3;
            const blast = tank ? 0.36 : shed ? 0.84 : 1;
            /** @param {number} k @param {number} x @param {number} y @param {number} z @param {number} w @param {number} h @param {number} alpha @param {number} angle @param {number} time @param {number} phase */
            function puff(k, x, y, z, w, h, alpha, angle, time, phase) {
                if (alpha <= 0.005 || w <= 0 || h <= 0 || queue.length >= limit)
                    return;
                x = p.x + x * s;
                y = p.y + y * s;
                z = p.z + z * s;
                const depth = -(
                    view[2] * x +
                    view[6] * y +
                    view[10] * z +
                    view[14]
                );
                if (depth < -w * s) return;
                const item = pool[queue.length];
                item.x = x;
                item.y = y;
                item.z = z;
                const extent = e.prop && k >= 0 && k !== 1 ? blast : 1;
                item.w = w * s * extent;
                item.h = h * s * extent;
                item.k = k;
                item.time = time;
                item.alpha = alpha;
                item.angle = angle;
                item.phase = phase + seed;
                item.depth = depth + (k >= 6 ? 100 : 0);
                queue.push(item);
            }
            if (water) {
                for (let i = 0; i < 3; i++) {
                    const r = (t - i * 0.33) * 17 + 6;
                    puff(7, 0, 0.12, 0, r, r, 0.85 * (1 - t / 6), 0, t, i);
                }
            } else {
                if (kind !== 'building')
                    puff(
                        6,
                        0,
                        0.26 / s,
                        0,
                        22,
                        18,
                        (wreck ? 1 : 1 - fade(t, 9, end)) * 0.94,
                        seed,
                        0,
                        1
                    );
                if (kind !== 'building' && t < 1.15 && severity > 0) {
                    const radius = 7 + 55 * (1 - Math.exp(-t * 3));
                    puff(
                        10,
                        0,
                        0.29 / s,
                        0,
                        radius,
                        radius,
                        0.58 * (1 - fade(t, 0.08, 1.15)),
                        0,
                        t,
                        seed
                    );
                }
                if (severity > 0 && t < 0.5) {
                    const power =
                        severity * 1800 * s * s * (1 - fade(t, 0.035, 0.5));
                    if (power > light.intensity) {
                        light.position.copy(p);
                        light.position.y += 4 * s;
                        light.intensity = power;
                        light.distance = 55 * s;
                    }
                    puff(
                        8,
                        0,
                        0.14,
                        0,
                        49,
                        49,
                        1 - fade(t, 0.04, 0.5),
                        0,
                        t,
                        0
                    );
                    puff(5, 0, 3, 0, 40, 36, 1 - fade(t, 0.01, 0.23), 0, t, 0);
                }
            }
            for (let i = 0; i < count; i++) {
                const a = i * 2.39996 + seed,
                    f = (i * 0.618 + seed) % 1,
                    c = Math.cos(a),
                    d = Math.sin(a);
                const u = t - f * 0.14;
                if (u > 0 && u < 2.7) {
                    const r = (1 - Math.exp(-u * 2.8)) * (9 + f * 10);
                    puff(
                        water ? 4 : dust,
                        c * r,
                        1 + u * 0.85,
                        d * r,
                        6 + u * 6,
                        2 + u * 3,
                        (1 - fade(u, 0.1, 2.65)) * 0.68,
                        0.16 * c,
                        t,
                        i * 0.17
                    );
                    if (water) {
                        const y = (17 + f * 17) * u - 14 * u * u;
                        if (y > 0)
                            puff(
                                4,
                                c * r * 0.41,
                                y * 0.64,
                                d * r * 0.41,
                                4 + u * 5,
                                y * 1.7,
                                0.95,
                                -c * 0.42,
                                u,
                                f
                            );
                    } else if (severity > 0 && u < 1.45) {
                        const expand = 1 - Math.exp(-u * 8);
                        const size =
                            (8 + f * 11) * expand * (0.7 + 0.3 * severity);
                        puff(
                            0,
                            c * expand * 6 * blast,
                            (shed ? 4 : 1) +
                                expand * (1 + 5 * f) * blast +
                                u * 3,
                            d * expand * 6 * blast,
                            size,
                            size * 1.13,
                            1 - fade(u, 0.15 + f * 0.23, e.prop ? 0.87 : 1.35),
                            a + u * c,
                            u,
                            f
                        );
                    }
                    for (let j = 0; j < (reduced?.matches ? 0 : 2); j++) {
                        const y = u * (7 + f * 12 + j * 4) - 11 * u * u;
                        const reach = u * (12 + f * 16 + j * 6);
                        if (y > 0)
                            puff(
                                water
                                    ? 4
                                    : kind === 'building' ||
                                        (!j && kind === 'ground')
                                      ? 9
                                      : 5,
                                c * reach,
                                y,
                                d * reach,
                                kind === 'building'
                                    ? 0.6 + f * 0.75
                                    : 0.22 + f * 0.31,
                                1.2 + f,
                                0.99,
                                a + u * 4,
                                u,
                                f
                            );
                    }
                }
                if (!water && severity > 0 && t > 0.19) {
                    const rise = t - 0.19 - f * 0.44;
                    if (rise > 0) {
                        const size =
                            (5 + Math.min(23, rise * 5) + f * 6) *
                            (e.prop ? blast * 0.78 : wreck ? 0.69 : 1);
                        const r = (2 + f * 5 + Math.min(6, rise)) * blast;
                        puff(
                            1,
                            c * r + rise * 1.85,
                            2 + rise * ((wreck ? 5.8 : 3) + f * 3.1),
                            d * r + rise * 0.65,
                            size,
                            size * 1.1,
                            fade(rise, 0, 0.45) *
                                (1 -
                                    (wreck
                                        ? fade(t, 1.9, 5.6)
                                        : fade(t, 4.2, 11))) *
                                0.93,
                            a + rise * c * 0.12,
                            rise,
                            f
                        );
                    }
                }
                if (wreck && !e.prop && e.source && !water && t < 2.1) {
                    const x = (e.source.x - p.x) / s,
                        z = (e.source.z - p.z) / s;
                    const age = (t * 2.7 + f) % 1;
                    puff(
                        5,
                        x + age * c * 4,
                        0.32 + Math.sin(age * Math.PI) * 0.52,
                        z + age * d * 4,
                        0.16,
                        1.6,
                        (1 - age) * (1 - fade(t, 0.9, 2.1)),
                        a,
                        t,
                        f
                    );
                }
                if (wreck && e.source && !water && severity > 0 && t > 0.35) {
                    const x = (e.source.x - p.x) / s,
                        z = (e.source.z - p.z) / s;
                    const offset = (e.source.y - p.y) / s;
                    const site = burnSites[i];
                    if (e.prop) {
                        const remaining = 1 - fade(t, 5, end - 0.25);
                        const clock = t * site.rate + site.phase * 8;
                        const height =
                            (tank ? 2.45 : 3.1) +
                            0.57 * Math.sin(clock * 5.7) +
                            0.39 * Math.sin(clock * 8.6);
                        const bx = x + site.x * (tank ? 0.35 : 2.1),
                            bz = z + site.z * (tank ? 0.38 : 2.4);
                        const by = offset + (tank ? 1.95 : 0.95) / s;
                        const age = (t - 0.35 + (i * 3) / count) % 3;
                        puff(
                            1,
                            bx + age * 1.35,
                            by + age * 4,
                            bz + 0.62 * age,
                            (shed ? 4 : 2) + age * 2,
                            (shed ? 5 : 3) + age * 2,
                            fade(age, 0, 0.4) *
                                (1 - age / 3) *
                                remaining *
                                (tank ? 0.86 : 0.73),
                            a,
                            age,
                            site.phase
                        );
                        puff(
                            -1,
                            bx,
                            by + height * 0.37,
                            bz,
                            height * 0.58,
                            height,
                            remaining * 0.93,
                            0,
                            clock,
                            f
                        );
                        if (!sparse && t < 3.6) {
                            const spark = (clock * 0.9) % 1;
                            puff(
                                5,
                                bx + spark * (1 + c),
                                by + spark * 5,
                                bz + d * spark,
                                0.37,
                                0.69,
                                (1 - spark) * (1 - t / 3.6),
                                c,
                                t,
                                f
                            );
                        }
                        continue;
                    }
                    const clock = t * site.rate + site.phase * 9;
                    const height =
                        4.7 +
                        0.73 * Math.sin(clock * 5.3) +
                        0.46 * Math.sin(clock * 9.1);
                    const age = (t + ((i + site.phase) / count) * 4) % 4;
                    puff(
                        1,
                        x + site.x * 0.55 + age * 1.6,
                        offset + 1 + age * 4,
                        z + site.z + age * 0.55,
                        4 + age * 2,
                        5 + age * 2,
                        fade(age, 0, 0.45) * (1 - age / 4) * 0.69,
                        (site.phase - 0.5) * 0.5,
                        age,
                        site.phase
                    );
                    puff(
                        -1,
                        x + site.x,
                        offset - 0.95 + height / 2,
                        z + site.z,
                        2.6 + site.phase,
                        height,
                        0.77 + 0.14 * Math.sin(clock * 6.7),
                        0,
                        clock,
                        site.phase
                    );
                }
            }
        }
        if (crash) draw(crash);
        for (const e of bombs) draw(e);
        queue.sort((a, b) => b.depth - a.depth);
        setAnchor(batch.position, camera.position);
        queue.forEach((v, i) => {
            centers.setXYZ(
                i,
                v.x - batch.position.x,
                v.y - batch.position.y,
                v.z - batch.position.z
            );
            shapes.setXYZW(i, v.w, v.h, v.angle, 0);
            effects.setXYZW(i, v.k, v.time, v.alpha, v.phase);
        });
        geometry.instanceCount = queue.length;
        batch.visible = queue.length > 0;
        for (const buffer of [centers, shapes, effects]) {
            buffer.clearUpdateRanges();
            buffer.addUpdateRange(0, queue.length * buffer.itemSize);
            buffer.needsUpdate = true;
        }
    }
    return {
        bombs,
        render,
        /** @param {THREE.Vector3} point @param {string} kind
         * @param {import('./weaponImpacts.js').Weapon} [weapon]
         * @param {{position:THREE.Vector3,id:number}} [target] */
        hit(point, kind, weapon = 'mk82', target) {
            const { scale, severity, rate } = weaponImpacts[weapon];
            if (bombs.length === MAX_IMPACTS) bombs.shift();
            bombs.push({
                position: point.clone(),
                source: target?.position.clone(),
                prop: target ? (target.id <= 2 ? 'shed' : 'tank') : undefined,
                kind,
                age: 0,
                scale,
                severity,
                rate,
                seed: (++serial * 0.618) % 1
            });
        },
        /** @param {number} dt */
        advance(dt) {
            for (let i = bombs.length - 1; i >= 0; i--) {
                const e = bombs[i];
                e.age += dt * (e.rate ?? 1);
                if (e.age >= (e.kind === 'water' ? 6 : BOMB_LIFETIME))
                    bombs.splice(i, 1);
            }
        },
        clear() {
            bombs.length = 0;
            batch.visible = false;
            light.intensity = 0;
        },
        dispose() {
            scene.remove(batch, light);
            geometry.dispose();
            noiseMap.dispose();
            material.dispose();
        }
    };
}
