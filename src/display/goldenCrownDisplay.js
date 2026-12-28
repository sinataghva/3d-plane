import { setAnchor } from '../rendering/localOrigin.js';
import { formationTeam } from './formationTeams.js';
import { createParisJet, athosNumber } from '../aircraft/parisJets.js';
import * as THREE from 'three';
import { createGoldenCrownPilot } from './goldenCrownPilot.js';
import { createSimulationClock } from '../flight/simulationClock.js';
import { createInputController } from '../flight/input.js';
import { createLayeredSmoke } from '../rendering/transparency.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
    createGoldenCrownSerial,
    goldenCrownSerial
} from '../aircraft/goldenCrownSerial.js';
import { createGoldenCrownNumber } from '../aircraft/goldenCrownNumber.js';
import {
    createGoldenCrown,
    goldenCrownControls
} from '../aircraft/goldenCrown.js';
import { DISPLAY_DURATION, wrapTime } from './goldenCrownFlight.js';

/** @param {{runway: {points: number[][]}, height: (x:number,z:number)=>number, obstacle?:(x:number,z:number,y:number)=>string|null}} world
 * @param {boolean} [patrouille] @param {boolean} [mobile] */
export function createGoldenCrownDisplay(
    world,
    patrouille = false,
    mobile = false
) {
    const team = formationTeam(patrouille);
    const { sampleDisplay, aircraftCount, title } = team;
    const root = new THREE.Group();
    root.name = title + ' display';
    const ends = world.runway.points;
    const a = ends[0],
        b = ends[ends.length - 1];
    const heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
    root.rotation.y = -heading;
    root.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
    // Offset the display to the south of the runway, outside the departure line.
    root.position.z += team.offsetZ;
    let terrainCeiling = -Infinity;
    const transform = new THREE.Matrix4().makeRotationY(-heading);
    for (let x = -3800; x <= 3800; x += 150) {
        for (let z = -3300; z <= 2700; z += 150) {
            const p = new THREE.Vector3(x, 0, z)
                .applyMatrix4(transform)
                .add(root.position);
            terrainCeiling = Math.max(terrainCeiling, world.height(p.x, p.z));
        }
    }
    root.position.y = terrainCeiling;
    const original = patrouille
        ? createParisJet('alpha-jet')
        : createGoldenCrown();
    original.airplane.updateMatrixWorld(true);
    // Bake static pieces by material. All six jets share these geometries and
    // materials, rather than submitting every panel line as its own draw call.
    const body = new THREE.Group();
    body.pivot = original.airplane.pivot?.clone() ?? null;
    /** @type {Map<string,{material:THREE.Material, geometries:THREE.BufferGeometry[]}>} */
    const batches = new Map();
    /** @type {THREE.Mesh[]} */
    const numbers = [];
    original.airplane.traverse((o) => {
        if (o instanceof THREE.Group && o.userData.f5Control) {
            body.add(o.clone());
            return;
        }
        if (
            !(o instanceof THREE.Mesh) ||
            o.parent?.userData.athosNumber ||
            o.parent?.userData.f5Control
        )
            return;
        let parent = o.parent;
        while (parent && parent !== original.gear) parent = parent.parent;
        if (parent === original.gear) return;
        if (o.userData.displayNumber || o.userData.displaySerial) {
            numbers.push(o);
            return;
        }
        const geometry = o.geometry.index
            ? o.geometry.toNonIndexed()
            : o.geometry.clone();
        geometry.applyMatrix4(o.matrixWorld);
        const key =
            o.material.uuid + Object.keys(geometry.attributes).sort().join(',');
        if (!batches.has(key))
            batches.set(key, { material: o.material, geometries: [] });
        batches.get(key)?.geometries.push(geometry);
    });
    for (const { material, geometries } of batches.values()) {
        const merged = mergeGeometries(geometries);
        if (!merged) throw new Error('Unable to batch display aircraft');
        const skin = new THREE.Mesh(merged, material);
        skin.receiveShadow = !patrouille;
        body.add(skin);
        geometries.forEach((g) => g.dispose());
    }
    const lightGeometry = new THREE.SphereGeometry(
        patrouille ? 0.16 : 0.074,
        8,
        6
    );
    const lightMaterial = new THREE.MeshBasicMaterial({ color: 0xfff5ca });
    const jets = Array.from({ length: aircraftCount }, (_, i) => {
        const jet = body.clone();
        for (const part of jet.children)
            if (!part.userData.f5Control) part.userData.originalSkin = true;
        jet.name = `${title} ${i + 1}`;
        if (patrouille) jet.add(athosNumber(i + 1));
        const gear = original.gear.clone();
        jet.add(gear);
        for (const source of numbers) {
            const marking = source.clone();
            if (source.userData.displaySerial) {
                marking.material = createGoldenCrownSerial(
                    i + 1,
                    source.userData.displaySerial,
                    mobile
                );
                marking.name = goldenCrownSerial(
                    i + 1,
                    source.userData.displaySerial
                );
            } else {
                marking.material = createGoldenCrownNumber(
                    i + 1,
                    source.userData.displayNumber,
                    mobile
                );
            }
            if (mobile) marking.castShadow = false;
            jet.add(marking);
        }
        const lights = new THREE.Group();
        for (const z of [-0.55, 0.55]) {
            const light = new THREE.Mesh(lightGeometry, lightMaterial);
            if (patrouille) light.position.set(1.8, 1.15, z);
            else light.position.set(-1.54, 1.14, Math.sign(z) * 1.78);
            lights.add(light);
        }
        jet.add(lights);
        root.add(jet);
        return {
            jet,
            gear,
            lights,
            controls: patrouille ? null : goldenCrownControls(jet)
        };
    });
    const count = 320,
        history = 20;
    // Authoritative samples stay in formation space as the lead leaves
    // the runway. Both ribbon edges share one centre sample.
    const centers = new Float64Array(aircraftCount * count * 3);
    const positions = new Float32Array(aircraftCount * count * 2 * 3),
        ages = new Float32Array(aircraftCount * count * 2),
        colors = new Float32Array(aircraftCount * count * 2 * 3);
    const tangents = new Float32Array(aircraftCount * count * 2 * 3);
    const edges = new Float32Array(aircraftCount * count * 2);
    const indices = new Uint16Array(aircraftCount * (count - 1) * 6);
    // White centre, green left wing, red right wing; two jets per colour.
    const frenchBlue = [0.045, 0.24, 0.89],
        frenchRed = [0.87, 0.035, 0.075],
        cloudWhite = [0.96, 0.97, 0.99];
    const palette = patrouille
        ? [
              cloudWhite,
              frenchRed,
              frenchBlue,
              cloudWhite,
              frenchRed,
              frenchBlue,
              frenchRed,
              frenchBlue
          ]
        : [
              [0.92, 0.93, 0.94],
              [0.03, 0.55, 0.22],
              [0.92, 0.06, 0.1],
              [0.92, 0.93, 0.94],
              [0.03, 0.55, 0.22],
              [0.92, 0.06, 0.1]
          ];
    const smokeGeometry = new THREE.BufferGeometry();
    smokeGeometry.setAttribute(
        'position',
        new THREE.BufferAttribute(positions, 3)
    );
    smokeGeometry.setAttribute('age', new THREE.BufferAttribute(ages, 1));
    smokeGeometry.setAttribute(
        'smokeColor',
        new THREE.BufferAttribute(colors, 3)
    );
    smokeGeometry.setAttribute(
        'tangent',
        new THREE.BufferAttribute(tangents, 3)
    );
    smokeGeometry.setAttribute('edge', new THREE.BufferAttribute(edges, 1));
    smokeGeometry.setIndex(new THREE.BufferAttribute(indices, 1));
    const smokeMaterial = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { tricolor: { value: 1 } },
        vertexShader: `attribute float age; attribute float edge; attribute vec3 tangent;
        attribute vec3 smokeColor; varying float vAge; varying float vEdge; varying vec3 vColor;
        void main(){
            vAge=age; vEdge=edge; vColor=smokeColor;
            vec4 p=modelViewMatrix*vec4(position,1.);
            vec3 direction=normalize(mat3(modelViewMatrix)*tangent);
            vec3 across=cross(direction,normalize(-p.xyz));
            if(length(across)<.001) across=cross(direction,vec3(0.,1.,0.));
            p.xyz+=normalize(across)*edge*(.35+4.15*smoothstep(0.,.025,age)+age*12.);
            gl_Position=projectionMatrix*p;
        }`,
        fragmentShader: `varying float vAge; varying float vEdge; varying vec3 vColor;
        uniform float tricolor; void main(){
            float a=exp(-vEdge*vEdge*5.)*.55*(1.-vAge);
            a*=1.-smoothstep(.8,1.,abs(vEdge));
            if(a<.003)discard;
            vec3 color=mix(vec3(.92,.93,.94),vColor,tricolor);
            color=mix(color,vec3(.92,.93,.94),vAge*.3);
            gl_FragColor=vec4(color,a);
        }`
    });
    // Connected camera-facing strips stay continuous from side and overhead views.
    const smoke = createLayeredSmoke(smokeGeometry, smokeMaterial);
    // Keep procedural billows fixed to formation space as the buffer rebases.
    smokeMaterial.uniforms.ribbonOrigin = { value: smoke.group.position };
    root.add(smoke.group);
    const pilot = createGoldenCrownPilot(
        {
            height(p) {
                const point = root.localToWorld(p.clone());
                return world.height(point.x, point.z) - root.position.y;
            },
            obstacle(p) {
                const point = root.localToWorld(p.clone());
                return Boolean(world.obstacle?.(point.x, point.z, point.y));
            }
        },
        patrouille
    );
    /** @param {number} dt @param {number} [pedal] */
    function updateControls(dt, pedal = 0) {
        if (patrouille) return;
        jets.forEach(({ controls }, i) =>
            controls?.(pilot.states[i].quaternion, dt, i === 0 ? pedal : 0)
        );
    }
    updateControls(0);
    const clock = createSimulationClock();
    const idleInput = createInputController().state;
    let live = false;
    let scriptedOffset = 0;
    let smokeTime = 8;
    /** @type {{time:number, states:ReturnType<typeof sampleDisplay>[]}[]} */
    let trail = [];
    let time = 8,
        paused = false,
        activeSamples = count,
        lastSmoke = -Infinity;
    function remember() {
        trail.push({
            time: smokeTime,
            states: pilot.states.map((s) => ({
                ...s,
                position: s.position.clone(),
                quaternion: s.quaternion.clone()
            }))
        });
        while (trail.length > 1250) trail.shift();
    }
    function enableLive() {
        if (live) return;
        // The ribbon already holds the last 20 seconds. Record live ticks
        // from here, preserving the scripted time at takeover for older
        // samples if the ribbon is rebuilt (e.g. a quality change).
        scriptedOffset = time - smokeTime;
        live = true;
        remember();
    }
    /** @param {number} age @param {number} i */
    function smokeSample(age, i) {
        if (!live) return sampleDisplay(time - age * history, i);
        const desired = smokeTime - age * history;
        if (desired < trail[0].time)
            return sampleDisplay(desired + scriptedOffset, i);
        let lo = 0,
            hi = trail.length - 1;
        while (lo < hi) {
            const mid = Math.ceil((lo + hi) / 2);
            if (trail[mid].time <= desired) lo = mid;
            else hi = mid - 1;
        }
        const a = trail[lo],
            b = trail[Math.min(lo + 1, trail.length - 1)];
        const u =
            b.time > a.time
                ? THREE.MathUtils.clamp(
                      (desired - a.time) / (b.time - a.time),
                      0,
                      1
                  )
                : 0;
        return {
            ...a.states[i],
            position: a.states[i].position
                .clone()
                .lerp(b.states[i].position, u),
            quaternion: a.states[i].quaternion
                .clone()
                .slerp(b.states[i].quaternion, u)
        };
    }
    const pivotY = body.pivot?.y ?? 0;
    const nozzleOffset = new THREE.Vector3(
        patrouille ? -4.3 : -7.03,
        (patrouille ? 1.05 : 1.56) - pivotY,
        0
    );
    const nozzle = new THREE.Vector3();
    const direction = new THREE.Vector3();
    const emitting = new Uint8Array(aircraftCount * count);
    /** @param {number} index @param {{position:THREE.Vector3, quaternion:THREE.Quaternion, smoke:boolean}} state */
    function writeSample(index, state) {
        nozzle
            .copy(nozzleOffset)
            .applyQuaternion(state.quaternion)
            .add(state.position);
        nozzle.y += pivotY;
        direction.set(1, 0, 0).applyQuaternion(state.quaternion);
        emitting[index] = Number(state.smoke);
        nozzle.toArray(centers, index * 3);
        for (let edge = 0; edge < 2; edge++) {
            const offset = (index * 2 + edge) * 3;
            direction.toArray(tangents, offset);
        }
    }
    function render(quality = 'high') {
        // Keep history on a fixed time grid. Only sample the newly crossed
        // instants. A seek or sample-count change rebuilds the full ribbon.
        const samples = quality === 'low' ? 200 : count;
        const step = history / (samples - 1);
        const reset =
            !Number.isFinite(lastSmoke) ||
            samples !== activeSamples ||
            smokeTime < lastSmoke ||
            smokeTime - lastSmoke >= history;
        const advance = reset
            ? samples - 1
            : Math.floor((smokeTime - lastSmoke) / step);
        lastSmoke = reset ? smokeTime : lastSmoke + advance * step;
        activeSamples = samples;
        const residual = smokeTime - lastSmoke;
        const origin = setAnchor(
            smoke.group.position,
            pilot.states[0].position
        );
        jets.forEach(({ jet, gear, lights }, i) => {
            const state = pilot.states[i];
            jet.position.copy(state.position);
            jet.quaternion.copy(state.quaternion);
            gear.visible = state.gear > 0.01;
            gear.scale.y = Math.max(0.01, state.gear);
            gear.position.y = 1.35 * (1 - state.gear);
            lights.visible = state.gear > 0.9;
            const start = i * samples;
            if (advance && !reset) {
                const from = start + 1,
                    to = from + advance,
                    end = start + samples - advance;
                centers.copyWithin(to * 3, from * 3, end * 3);
                tangents.copyWithin(to * 6, from * 6, end * 6);
                emitting.copyWithin(to, from, end);
            }
            writeSample(start, state);
            for (let j = 1; j <= advance; j++)
                writeSample(
                    start + j,
                    smokeSample((residual + j * step) / history, i)
                );
            for (let j = 0; j < samples; j++) {
                const sample = (start + j) * 3;
                const offset = sample * 2;
                positions[offset] = positions[offset + 3] =
                    centers[sample] - origin.x;
                positions[offset + 1] = positions[offset + 4] =
                    centers[sample + 1] - origin.y;
                positions[offset + 2] = positions[offset + 5] =
                    centers[sample + 2] - origin.z;
                const index = (start + j) * 2;
                const age = j
                    ? Math.min(1, (residual + j * step) / history)
                    : 0;
                ages[index] = ages[index + 1] = emitting[start + j] ? age : 1;
                if (!reset) continue;
                colors.set(palette[i], index * 3);
                colors.set(palette[i], (index + 1) * 3);
                edges[index] = -1;
                edges[index + 1] = 1;
                if (j < samples - 1) {
                    indices.set(
                        [
                            index,
                            index + 1,
                            index + 2,
                            index + 1,
                            index + 3,
                            index + 2
                        ],
                        (i * (samples - 1) + j) * 6
                    );
                }
            }
        });
        if (reset) {
            smokeGeometry.setDrawRange(0, aircraftCount * (samples - 1) * 6);
            smokeGeometry.attributes.smokeColor.needsUpdate = true;
            smokeGeometry.attributes.edge.needsUpdate = true;
            if (smokeGeometry.index) smokeGeometry.index.needsUpdate = true;
        }
        smokeGeometry.attributes.position.needsUpdate = true;
        smokeGeometry.attributes.tangent.needsUpdate = true;
        smokeGeometry.attributes.age.needsUpdate = true;
    }
    render();
    return {
        team,
        root,
        jets,
        pilot,
        takeControl() {
            enableLive();
            pilot.takeControl();
            paused = false;
        },
        release() {
            pilot.release();
        },
        duration: DISPLAY_DURATION,
        prepareCamera: smoke.update,
        /** @param {string} style */
        setSmokeStyle(style) {
            smokeMaterial.uniforms.tricolor.value = style === 'white' ? 0 : 1;
        },
        get time() {
            return time;
        },
        get paused() {
            return paused;
        },
        set paused(value) {
            paused = value;
        },
        get phase() {
            return sampleDisplay(time, 0).phase;
        },
        /** @param {number} value */
        seek(value) {
            time = wrapTime(value);
            smokeTime = time;
            live = false;
            trail = [];
            pilot.script(time);
            updateControls(0);
            lastSmoke = -Infinity;
            render();
        },
        /** @param {number} delta @param {boolean} running @param {string} quality @param {import('../flight/input.js').KeyboardState} [input] */
        update(delta, running, quality, input = idleInput) {
            if (!paused && running)
                clock.update(delta, (dt) => {
                    pilot.update(dt, input);
                    updateControls(
                        dt,
                        pilot.mode === 'player'
                            ? Number(input.a) -
                                  Number(input.d) -
                                  (input.stickRudder || 0)
                            : 0
                    );
                    time = pilot.time;
                    smokeTime += dt;
                    if (live) remember();
                });
            else clock.reset();
            render(quality);
        },
        /** @param {number} [index] */
        target(index = 0) {
            root.updateMatrixWorld(true);
            return jets[index].jet.getWorldPosition(new THREE.Vector3());
        }
    };
}
