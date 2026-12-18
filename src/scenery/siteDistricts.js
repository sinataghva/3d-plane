import { addMashqTiles } from './mashqTiles.js';
import { regionalGeometry } from './regionalGeometry.js';
import * as THREE from 'three';
import { glass, gold, SiteModel } from './siteArchitecture.js';
import { frenchSite } from './frenchSites.js';
import { iranianSite } from './iranianSites.js';
import { stationSite } from './regionalStations.js';
import { addRegionDistanceFade } from './regionDetail.js';
/** @param {import('./regionalSites.js').Site[]} sites
 * @param {import('./geography.js').GeoFeature[]} features @param {(x:number,z:number)=>number} height */
export function siteDistricts(sites, features, height) {
    const group = new THREE.Group(),
        paint = new THREE.MeshLambertMaterial({
            vertexColors: true,
            side: THREE.DoubleSide
        });
    const trim = paint.clone();
    for (const material of [paint, trim]) finishStone(material);
    addRegionDistanceFade(trim);
    const needed = new Set(sites.flatMap((s) => s.ids)),
        sources = new Map(
            features.filter((f) => needed.has(f.id)).map((f) => [f.id, f])
        );
    /** @type {Map<number,SiteModel[]>} */
    const cells = new Map();
    const key = (x = 0, z = 0) => x * 10000 + z;
    /** @type {{mesh:THREE.Mesh,radius:number}[]} */ const decorations = [];
    for (const site of sites) {
        const model = new SiteModel(site, height, sources);
        if (!frenchSite(model) && !iranianSite(model)) stationSite(model);
        const { x, z, width, depth, angle } = site;
        const radius = Math.hypot(width, depth) / 2 + 45;
        for (
            let i = Math.floor((x - radius) / 250);
            i <= Math.floor((x + radius) / 250);
            i++
        )
            for (
                let j = Math.floor((z - radius) / 250);
                j <= Math.floor((z + radius) / 250);
                j++
            ) {
                const k = key(i, j),
                    list = cells.get(k) || [];
                list.push(model);
                cells.set(k, list);
            }
        for (const batch of [model.body, model.fine]) {
            if (!batch.positions.length) continue;
            const fine = batch === model.fine;
            const mesh = new THREE.Mesh(
                regionalGeometry(batch),
                fine ? trim : paint
            );
            mesh.name = site.name + (fine ? ' · details' : '');
            mesh.rotation.y = -angle;
            mesh.position.set(x, model.y, z);
            mesh.castShadow = !fine;
            mesh.receiveShadow = true;
            group.add(mesh);
            if (fine) {
                addMashqTiles(mesh, site.id);
                decorations.push({ mesh, radius });
            }
            batch.positions = [];
            batch.colors = [];
        }
    }
    return {
        group,
        contains(x = 0, z = 0, y = 0) {
            const cell = cells.get(
                key(Math.floor(x / 250), Math.floor(z / 250))
            );
            return cell?.some((m) => m.contains(x, z, y)) ?? false;
        },
        /** @param {{x:number,y:number,z:number}} p @param {string} quality */
        update(p, quality) {
            const range =
                quality === 'high' ? 1100 : quality === 'balanced' ? 820 : 520;
            trim.userData.regionDetailRange.value = range;
            for (const { mesh, radius } of decorations) {
                const { x, y, z } = mesh.position;
                mesh.visible =
                    (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 <
                    (range + radius) ** 2;
            }
        }
    };
}

// The scene already drives this uniform at dusk. Use the actual pane
// and gilding tints as masks. Flat stone and roof panels stay unlit.
/** @param {THREE.MeshLambertMaterial} material */
function finishStone(material) {
    const dusk = { value: 0 };
    material.userData.townNightIntensity = dusk;
    material.onBeforeCompile = (shader) => {
        shader.uniforms.siteDusk = dusk;
        shader.uniforms.siteGlass = { value: new THREE.Color(glass) };
        shader.uniforms.siteGold = { value: new THREE.Color(gold) };
        shader.vertexShader =
            'varying vec3 sitePoint;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nsitePoint=position;'
            );
        shader.fragmentShader =
            'varying vec3 sitePoint; uniform float siteDusk; uniform vec3 siteGlass; uniform vec3 siteGold;\n' +
            shader.fragmentShader.replace(
                '#include <color_fragment>',
                `
            #include <color_fragment>
            vec3 tint=diffuseColor.rgb;
            float closeUp=1.0-smoothstep(140.0,720.0,length(vViewPosition));
            vec2 wall=vec2(sitePoint.x+sitePoint.z,sitePoint.y);
            vec2 brick=wall/vec2(2.4,.74);
            brick.x+=step(.5,fract(brick.y*.5))*.5;
            vec2 aa=max(fwidth(brick),vec2(.001));
            vec2 mortar=1.0-smoothstep(vec2(0),aa+.021,abs(fract(brick)-.5));
            float course=max(mortar.x,mortar.y)*(1.0-smoothstep(.15,.55,aa.y));
            float windowMask=1.0-step(.001,distance(tint,siteGlass));
            float gilded=1.0-step(.001,distance(tint,siteGold));
            diffuseColor.rgb*=1.0-.12*closeUp*course*(1.-windowMask)*(1.-gilded);
            if(siteDusk>0.0){
                float occupied=step(.36,fract(dot(floor(wall/vec2(3.2,3.8)),vec2(.631,.297))));
                totalEmissiveRadiance+=siteDusk*(vec3(.44,.219,.066)*occupied*windowMask+vec3(.39,.17,.026)*gilded+.065*tint);
            }
        `
            );
    };
    material.customProgramCacheKey = () => 'regional-stone-v1';
}
