import { ShaderChunk } from 'three';
import { unlitFacadeSeed } from './closeBuildingDetail.js';

// Feather the last part of the directional map so the square edge never
// sweeps a hard line across a city block during a climb or turn.
const sunlight = ShaderChunk.lights_fragment_begin.replace(
    'directionalLightShadow.shadowIntensity,',
    `directionalLightShadow.shadowIntensity * (1.0 - smoothstep(0.34, 0.49,
        max(abs(vDirectionalShadowCoord[ i ].x - 0.5), abs(vDirectionalShadowCoord[ i ].y - 0.5)))),`
);

const stone = [0xcabeaa, 0xbfb5a4, 0xccc6b9, 0xb6ab99, 0xb9b5ad, 0xccc1b2];
const zinc = [
    0x818994, 0x646976, 0x919398, 0x6e747c, 0x82858a, 0x767778, 0x868179
];
const concrete = [0xaaa79f, 0x9ca5ab, 0xb8b6b1, 0x949695];

/** Stable across streamed batches. The warmer tiles are more common outside central Paris.
 * @param {import('./geography.js').GeoFeature} f @param {number} x @param {number} z
 * @param {number} area */
export function parisBuildingStyle(f, x, z, area) {
    const seed = -unlitFacadeSeed(f.id);
    const utility = [
        'industrial',
        'warehouse',
        'hangar',
        'shed',
        'garage',
        'garages'
    ].includes(f.buildingType || '');
    const modern = utility || (f.height || 0) > 40;
    const district =
        1 +
        Math.sin(x * 0.003 + z * 0.002) * 0.065 +
        Math.sin(z * 0.007) * 0.05;
    const tiled =
        !modern && area < 240 && x * x + z * z > 5500 ** 2 && seed % 3 === 0;
    const walls = modern ? concrete : stone;
    const roofs = modern ? concrete : zinc;
    return {
        wall: walls[seed % walls.length],
        roof: tiled ? 0x996c58 : roofs[Math.floor(seed / 7) % roofs.length],
        district,
        windows: !utility,
        pitched: !modern && area < 2800 && !tiled
    };
}

// Align the metal courses and ridge to the longest side. Encode the roof's
// half-width in the unused negative range of the existing window attribute.
// This costs no extra vertex buffers and leaves the collision roof unchanged.
/** @param {number[][]} points @param {number} count @param {boolean} pitched */
export function parisRoofCoordinates(points, count, pitched) {
    let ux = 1,
        uz = 0,
        longest = 0;
    for (let i = 0; i < count; i++) {
        const a = points[i],
            b = points[(i + 1) % count];
        const dx = b[0] - a[0],
            dz = b[1] - a[1],
            length = dx * dx + dz * dz;
        if (length > longest) {
            ux = dx;
            uz = dz;
            longest = length;
        }
    }
    const length = Math.sqrt(longest) || 1;
    ux /= length;
    uz /= length;
    let lo = Infinity,
        hi = -Infinity;
    const uv = points.map(([x, z]) => {
        const across = z * ux - x * uz;
        lo = Math.min(lo, across);
        hi = Math.max(hi, across);
        return [x * ux + z * uz, across, 0];
    });
    const half = (hi - lo) / 2;
    for (const v of uv) {
        v[1] -= (lo + hi) / 2;
        v[2] = -2000 - (pitched && half < 25 ? half : 0);
    }
    return uv;
}

/** Add to a material that already carries window coordinates and night lighting.
 * @param {import('three').MeshLambertMaterial} material */
export function addParisBuildingDetail(material) {
    const range = { value: [600, 1200] };
    material.userData.closeBuildingRange = range;
    const previous = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
        previous.call(material, shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <lights_fragment_begin>',
            sunlight
        );
        shader.uniforms.parisDetailRange = range;
        shader.fragmentShader =
            'uniform vec2 parisDetailRange;\n' +
            shader.fragmentShader.replace(
                '#include <color_fragment>',
                `#include <color_fragment>
            // Use true slant distance, so detail also falls away on climb.
            float detail = parisDetailRange.y > 0.0
                ? 1.0 - smoothstep(parisDetailRange.x, parisDetailRange.y, length(vViewPosition)) : 0.0;
            if (detail > 0.001 && abs(vBuildingWindow.z) > 0.5) {
                vec2 uv = vBuildingWindow.xy;
                vec2 pixel = max(fwidth(uv),vec2(0.001));
                if (vBuildingWindow.z < -1999.0) {
                    float halfWidth = -vBuildingWindow.z - 2000.0;
                    float edge = halfWidth - abs(uv.y);
                    float aa = pixel.y;
                    float courses = 1.0 - smoothstep(0.12,0.42,pixel.x);
                    float seam = abs(fract(uv.x / 0.78)-0.5);
                    float metal = 1.0 - 0.12 * courses * (1.0-smoothstep(0.025,0.055+pixel.x,seam));
                    if (vBuildingWindow.z < -3500.0) {
                        // The zinc slopes already have real normals.
                        metal *= 1.04;
                    } else if (vBuildingWindow.z < -2500.0) {
                        float flashing = smoothstep(0.90-aa,0.98+aa,uv.y);
                        float eave = 1.0-smoothstep(0.02-aa,0.07+aa,uv.y);
                        metal = 0.96 + 0.38*flashing + 0.72*eave;
                    } else if (halfWidth > 2.5) {
                        float slope = 1.0-smoothstep(1.7-aa,1.7+aa,edge);
                        float ridge = 1.0-smoothstep(0.10,0.2+aa,abs(uv.y));
                        metal *= 0.99 + 0.13*smoothstep(-aa,aa,uv.y) - 0.32*slope + 0.13*ridge;
                        // Recessed dormers across the steep slate strip.
                        float bay = abs(fract(uv.x / 3.8)-0.5)*3.8;
                        float dormer = (1.0-smoothstep(0.44,0.58+pixel.x,bay))
                            * (1.0-smoothstep(0.35,0.48+aa,abs(edge-0.95)));
                        metal *= 1.0 - 0.64*dormer*(1.0-smoothstep(0.45,1.8,max(aa,pixel.x)));
                    } else {
                        // Sparse skylights on broad, flat roofs, filtered before
                        // they become smaller than a pixel.
                        vec2 panel = abs(fract(uv / vec2(16.0,12.0))-0.5)*vec2(16.0,12.0);
                        vec2 mask = 1.0-smoothstep(vec2(1.8,0.8)-pixel,vec2(1.8,0.8)+pixel,panel);
                        metal *= 1.0-0.31*mask.x*mask.y*(1.0-smoothstep(0.45,2.4,max(pixel.x,pixel.y)));
                    }
                    diffuseColor.rgb *= mix(1.0,metal,detail);
                } else if (uv.y >= 0.0) {
                    vec2 grid = uv / vec2(3.8,3.2);
                    vec2 room = fract(grid);
                    vec2 aa = pixel / vec2(3.8,3.2);
                    float readable = 1.0-smoothstep(0.22,0.88,max(aa.x,aa.y));
                    float style = fract(abs(vBuildingWindow.z)*0.137);
                    float jamb = mix(0.21,0.32,style);
                    vec2 pane = smoothstep(vec2(jamb,0.24)-aa,vec2(jamb,0.24)+aa,room)
                       * (1.0-smoothstep(vec2(1.0-jamb,0.85)-aa,vec2(1.0-jamb,0.85)+aa,room));
                    float glazing = fract(dot(floor(grid),vec2(0.73,0.37))+abs(vBuildingWindow.z)*0.13);
                    float sill = 1.0-smoothstep(0.025,0.05+aa.y,abs(room.y-0.22));
                    float cornice = 1.0-smoothstep(0.02,0.055+aa.y,abs(room.y-0.93));
                    float frame = (1.0-smoothstep(0.01,0.026+aa.x,abs(room.x-0.5)))
                        * (1.0-smoothstep(0.02,0.09,aa.x));
                    vec3 glass = vec3(0.19,0.24,0.31)+glazing*0.21+frame*0.36;
                    vec3 wall = mix(vec3(1.0),glass,pane.x*pane.y);
                    float balcony = step(0.38,style)*step(1.0,grid.y)
                        * (1.0-smoothstep(0.04,0.08+aa.y,abs(room.y-0.17)));
                    wall += (0.20*sill - 0.18*cornice - 0.35*balcony)*(1.0-smoothstep(0.04,0.25,aa.y));
                    diffuseColor.rgb *= mix(vec3(1.0),wall,detail*readable);
                }
            }`
            );
    };
    material.customProgramCacheKey = () => key + '-paris-buildings-v1';
}

// Both ground atlases have already blended at color_fragment. Use metres
// rather than tile UVs, keeping the variation fixed as the atlas scrolls.
/** @param {import('three').MeshLambertMaterial} material
 * @param {'paris'|'luxeuil'|'saint-cyr'|'tehran'|'generic'} region */
export function addGroundFinish(material, region) {
    material.userData.ground = true;
    if (region === 'tehran') material.userData.ridgeLight = { value: 1 };
    const previous = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
        previous.call(material, shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <lights_fragment_begin>',
            sunlight
        );
        if (region === 'tehran') {
            shader.vertexShader =
                'varying float rockSlope, ridge;\n' +
                shader.vertexShader.replace(
                    '#include <begin_vertex>',
                    '#include <begin_vertex>\nrockSlope=1.0-abs(normal.y); ridge=smoothstep(220.,1500.,position.y)*smoothstep(6000.,13500.,length((modelViewMatrix * vec4(position,1.)).xyz))*(1.+.45*normal.x);'
                );
            shader.fragmentShader =
                'varying float rockSlope, ridge; uniform float ridgeLight;\n' +
                shader.fragmentShader.replace(
                    '#include <fog_fragment>',
                    `
                    #include <fog_fragment>
                    gl_FragColor.rgb *= 1.0-vec3(.29,.215,.135)*ridge*ridgeLight;
                `
                );
            shader.uniforms.ridgeLight = material.userData.ridgeLight;
        }
        // Saint-Cyr only has the base texture, so it needs its own world coordinates.
        if (region === 'saint-cyr') {
            shader.vertexShader =
                'varying vec2 vFineGroundXZ;\n' +
                shader.vertexShader.replace(
                    '#include <begin_vertex>',
                    '#include <begin_vertex>\nvFineGroundXZ = (modelMatrix * vec4(position, 1.0)).xz;'
                );
            shader.fragmentShader =
                'varying vec2 vFineGroundXZ;\n' + shader.fragmentShader;
        }
        shader.fragmentShader =
            `
            float parisHash(vec2 p) {
                vec3 a = fract(vec3(p.xyx)*0.1031);
                a += dot(a,a.yzx+33.33);
                return fract((a.x+a.y)*a.z);
            }
            float parisNoise(vec2 p) {
                vec2 cell = floor(p);
                vec2 f = smoothstep(vec2(0.0),vec2(1.0),fract(p));
                return mix(mix(parisHash(cell),parisHash(cell+vec2(1,0)),f.x),
                    mix(parisHash(cell+vec2(0,1)),parisHash(cell+vec2(1,1)),f.x),f.y)-0.5;
            }
        ` +
            shader.fragmentShader.replace(
                '#include <color_fragment>',
                `
            #include <color_fragment>
            vec3 soil = diffuseColor.rgb;
            float grass = smoothstep(0.01,0.06,soil.g-soil.r);
            float water = smoothstep(0.08,0.18,soil.b-soil.r);
            float grey = dot(soil,vec3(0.3,0.55,0.15));
            ${
                region === 'paris'
                    ? 'soil = mix(soil,vec3(grey),0.32)*mix(vec3(0.72,0.75,0.78),vec3(0.81,0.76,0.67),grass);'
                    : region === 'tehran'
                      ? 'soil = mix(soil,vec3(grey),0.10)*vec3(0.96,0.935,0.905);'
                      : 'soil = mix(soil,vec3(grey),0.29)*mix(vec3(0.78,0.79,0.79),vec3(0.88,0.80,0.75),grass);'
            }
            float variation = 0.53*parisNoise(vFineGroundXZ/82.0);
            float nearGround = 1.0-smoothstep(350.0,1700.0,length(vViewPosition));
            if (nearGround>0.0) {
                variation += nearGround*(0.30*parisNoise(vFineGroundXZ/21.0)+0.17*parisNoise(vFineGroundXZ/5.5));
            }
            soil *= 1.0 + variation*(0.21+grass*0.39);
            ${region === 'luxeuil' || region === 'saint-cyr' ? 'float rows = sin(dot(vFineGroundXZ,soil.r>soil.g?vec2(0.47,1.12):vec2(1.37,-0.73))); soil *= 1.0 + rows * smoothstep(0.045,0.135,soil.g-soil.b) * (1.0-water) * nearGround * .047;' : ''}
            ${region === 'tehran' ? 'soil=mix(soil, vec3(0.31,0.245,0.19)*(1.0+0.65*variation), smoothstep(0.008,0.14,rockSlope)*0.68); diffuseColor.rgb = mix(soil,diffuseColor.rgb,water);' : material.userData.relief ? 'diffuseColor.rgb = mix(soil,diffuseColor.rgb,water);' : 'diffuseColor.rgb = mix(soil,vec3(0.085,0.14,0.13),water);'}
        `
            );
    };
    material.customProgramCacheKey = () => key + '-' + region + '-ground-v1';
}
