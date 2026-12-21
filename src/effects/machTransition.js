import * as THREE from 'three';
import { isJet } from '../aircraft/capabilities.js';

// Match the existing HUD's fixed arcade speed-of-sound reference.
export { MACH_REFERENCE_SPEED as SOUND_SPEED } from '../flight/jetAerodynamics.js';
import { MACH_REFERENCE_SPEED as SOUND_SPEED } from '../flight/jetAerodynamics.js';
export const MACH_EFFECT_SECONDS = 2.2;

/** Rising-edge detector with hysteresis and a simulation-time cooldown. */
export function createMachTransition() {
    let previous = 0,
        armed = false,
        cooldown = 0,
        count = 0;
    return {
        get count() {
            return count;
        },
        reset() {
            count = 0;
            previous = 0;
            armed = false;
            cooldown = 0;
        },
        /** @param {import('../flight/physics.js').PlaneState} state @param {number} delta */
        update(state, delta) {
            cooldown = Math.max(0, cooldown - Math.max(0, delta));
            const mach = (state.speed * 60) / SOUND_SPEED;
            if (
                !isJet(state.aircraft) ||
                !state.isAirborne ||
                state.isCrashed
            ) {
                previous = mach;
                armed = false;
                return false;
            }
            if (mach <= 0.96 && cooldown === 0) armed = true;
            const triggered = armed && previous < 1 && mach >= 1;
            previous = mach;
            if (triggered) {
                count++;
                armed = false;
                cooldown = 6;
            }
            return triggered;
        }
    };
}

/** Billboard a single batch of soft wisps around the rear wing. The centre
 * stays open and the sides of the cloud break up at different times.
 * @param {THREE.Object3D} airplane */
export function createMachEffect(airplane) {
    const positions = [],
        uv = [],
        shapes = [],
        indices = [];
    let seed = 1931;
    const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    for (let layer = 0; layer < 7; layer++) {
        const extent = (layer + 1) / 7,
            count = 10 + layer * 3;
        for (let i = 0; i < count; i++) {
            const angle =
                (2 * Math.PI * (i + random() * 0.62 + layer * 0.39)) / count;
            const radius = (0.65 + 6.7 * extent) * (0.88 + random() * 0.2);
            const x = 1.1 - extent * 5.85 + (random() - 0.5) * 1.65;
            const y = Math.cos(angle) * radius * 0.89;
            const z = Math.sin(angle) * radius;
            const size = (1.2 + extent * 2.3) * (0.8 + random() * 0.5);
            const phase = random(),
                first = positions.length / 3;
            for (const [u, v] of [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1]
            ]) {
                positions.push(x, y, z);
                uv.push(u, v);
                shapes.push(size, phase);
            }
            indices.push(
                first,
                first + 1,
                first + 2,
                first,
                first + 2,
                first + 3
            );
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3)
    );
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setAttribute('wisp', new THREE.Float32BufferAttribute(shapes, 2));
    geometry.setIndex(indices);
    const progress = { value: 0 };
    const material = new THREE.MeshBasicMaterial({
        color: 0xf4f8fa,
        transparent: true,
        depthWrite: false
    });
    material.userData.cloudAge = progress;
    material.onBeforeCompile = (shader) => {
        shader.uniforms.cloudAge = progress;
        shader.vertexShader =
            'uniform float cloudAge;attribute vec2 wisp;varying vec2 vCloud;varying float vPhase;\n' +
            shader.vertexShader;
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
            vCloud=uv*2.0-1.0; vPhase=wisp.y;
            float growth=smoothstep(0.0,0.42,cloudAge);
            transformed.yz *= 0.65+0.35*growth+0.10*cloudAge;
            transformed.x -= cloudAge*(0.6+wisp.y)*1.3;`
            )
            .replace(
                '#include <project_vertex>',
                `#include <project_vertex>
            mvPosition.xy += vCloud*wisp.x*(0.78+0.45*cloudAge);
            gl_Position=projectionMatrix*mvPosition;`
            );
        shader.fragmentShader =
            'uniform float cloudAge;varying vec2 vCloud;varying float vPhase;\n' +
            shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            vec2 p=vCloud;
            float drift=cloudAge*2.4+vPhase*17.0;
            float billow=0.07*sin(p.y*6.0+drift)*cos(p.x*4.5-drift)+0.025*sin(p.x*12.0+p.y*7.0+drift);
            float density=1.0-smoothstep(0.06,1.0,length(p)+billow);
            float arrival=smoothstep(vPhase*0.12,0.14+vPhase*0.12,cloudAge);
            float disperse=1.0-smoothstep(0.34+vPhase*0.23,0.76+vPhase*0.24,cloudAge);
            diffuseColor.a*=density*arrival*disperse;
            if(diffuseColor.a<0.003) discard;`
        );
    };
    material.customProgramCacheKey = () => 'mach-cloud-wisps-v1';
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Mach transition vapor';
    mesh.position.y = airplane.pivot?.y ?? 1.4;
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    mesh.visible = false;
    airplane.add(mesh);
    let age = MACH_EFFECT_SECONDS;
    return {
        mesh,
        trigger() {
            age = 0;
        },
        reset() {
            age = MACH_EFFECT_SECONDS;
            mesh.visible = false;
            material.opacity = 0;
        },
        /** @param {number} delta */
        advance(delta) {
            age = Math.min(MACH_EFFECT_SECONDS, age + Math.max(0, delta));
        },
        /** @param {boolean} cockpit @param {boolean} crashed */
        render(cockpit = false, crashed = false) {
            const t = age / MACH_EFFECT_SECONDS;
            progress.value = t;
            material.opacity =
                0.4 *
                THREE.MathUtils.smoothstep(t, 0, 0.1) *
                (1 - THREE.MathUtils.smoothstep(t, 0.72, 1));
            mesh.visible =
                !cockpit &&
                !crashed &&
                age < MACH_EFFECT_SECONDS &&
                material.opacity > 0.001;
        },
        dispose() {
            airplane.remove(mesh);
            geometry.dispose();
            material.dispose();
        }
    };
}
