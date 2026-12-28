import * as T from 'three';
import { MeshBasicNodeMaterial, QuadMesh } from 'three/webgpu';
import * as tsl from 'three/tsl';
import { createCloudField, CLOUD_SIZE } from './cloudField.js';

const SK = /** @type {any} */ (tsl);
const CLOUD_LAYER = 28;

/** March a world-space cloud slab at reduced resolution. Only the flight
 * camera samples this image, never the reflection or shadow cameras.
 * @param {T.Scene} scene @param {import('three/webgpu').WebGPURenderer} renderer
 * @param {T.PerspectiveCamera} camera @param {boolean} compact */
export function cloudVolume(scene, renderer, camera, compact) {
    const n = CLOUD_SIZE;
    const noise = new T.Data3DTexture(createCloudField(), n, n, n);
    noise.format = T.RedFormat;
    noise.wrapS = noise.wrapT = noise.wrapR = T.RepeatWrapping;
    noise.minFilter = noise.magFilter = T.LinearFilter;
    noise.needsUpdate = true;
    // Smaller mobile targets leave room for more samples along each ray.
    const high = !compact,
        samples = high ? 28 : 36;
    const target = new T.RenderTarget(4, 4, {
        depthBuffer: false,
        type: T.HalfFloatType
    });

    const {
        uniform,
        vec3,
        vec4,
        vec2,
        uv,
        screenUV,
        texture,
        texture3D,
        wgslFn
    } = SK;
    const cam = uniform(new T.Vector3()),
        rot = uniform(new T.Matrix3()),
        lens = uniform(new T.Vector2());
    const params = uniform(new T.Vector4()),
        illum = uniform(new T.Vector4()),
        sun = uniform(new T.Vector3());
    const pattern = texture3D(noise);
    // Each octave repeats at a different interval. Wrap all three phases
    // independently in JS so camera travel and wind never enter the march
    // as large floats. Height stays in the chart's common vertical datum.
    const phase = uniform(new T.Vector2()),
        billowPhase = uniform(new T.Vector2()),
        fleckPhase = uniform(new T.Vector2());
    // P: base altitude, depth and cover. L: wind clock, rain, dusk and night.
    // Equal fractions along each ray line up at fixed altitudes and draw
    // stripes against the horizon. Instead, intersect logarithmic distance
    // shells anchored a few kilometres out, where the banding is strongest.
    // Offset the log origin to retain useful spacing inside the cloud.
    // On mobile, give the cloud base relief. Sample toward the sun at the
    // displaced height so approaching banks have a lit rim and a shaded
    // underside. Keep these features in world space at every effects tier.
    const extent = high
        ? 'vec3f(3700.,1550.,3700.)'
        : 'vec3f(3300.,2700.,3300.)';
    const march = wgslFn(`
  fn marchClouds(tex:texture_3d<f32>,smp:sampler,cam:vec3f,d:vec3f,P:vec4f,L:vec4f,sun:vec3f,pixel:vec2f,baseUV:vec2f,billowUV:vec2f,fleckUV:vec2f)->vec4f {
    let v=select(min(d.y,-0.0001),max(d.y,0.0001),d.y>0.);
    let lo=(P.x-cam.y)/v;
    let hi=(P.x+P.y-cam.y)/v;
    let start=max(0.,min(lo,hi));
    let limit=12800.;
    let end=min(limit,max(lo,hi));
    if(start>=end||P.z<.001){return vec4f(0.);}
    // Use the entire slab for spacing, even when clipped by the horizon.
    // Reserve one step for the two partial intervals at entry and exit.
    let offset=360.;
    let anchor=4000.;
    let span=min(limit/offset,P.y/(abs(v)*(start+offset)));
    let spacing=log2(1.+span)/${samples - 1}.;
    let ratio=exp2(spacing);
    // Stagger the shells at four fixed depths in each 2x2 neighborhood.
    // Keeping the pattern independent of time avoids flicker while parked.
    let shift=fract(floor(pixel.x)*.25+floor(pixel.y)*.5)-.375;
    let first=1.+shift+floor(log2((start+offset)/anchor)/spacing-shift);
    var shell=anchor*exp2(first*spacing);
    let light=mix(vec3f(1.43,1.42,1.39),vec3f(1.52,.83,.5),L.z);
    let dark=mix(${high ? 'vec3f(.20,.262,.345)' : 'vec3f(.105,.145,.198)'},vec3f(.215,.15,.21),L.z);
    let shadow=mix(dark,vec3f(.124,.163,.211),L.y);
    let lit=mix(light,vec3f(.51,.589,.67),L.y*.79);
    let rangeTint=mix(vec3f(.60,.71,.83),vec3f(.66,.38,.35),L.z);
    let phase=pow(max(0.,dot(d,sun)),6.)*.29;
    let sunlight=sun*${high ? 120 : 82}./${extent};
    var total=vec3f(0.);
    var trans=1.;
    var last=start;
    for(var j=1;j<=${samples};j++){
      if(last>=end){break;}
      let next=clamp(shell-offset,last,end);
      shell*=ratio;
      let dist=(next+last)*.5;
      let stepSize=next-last;
      last=next;
      let wp=cam+d*dist;
      let h=clamp((wp.y-P.x)/P.y,0.,1.);
      let local=wp/${extent};
      let uvw=local+vec3f(baseUV.x,0.,baseUV.y);
      let billowCoord=local.zxy*3.47+vec3f(billowUV.yx,0.);
      let broad=textureSampleLevel(tex,smp,uvw,0.).x;
      let billow=textureSampleLevel(tex,smp,billowCoord,0.).x;
      let fleck=${high ? 'textureSampleLevel(tex,smp,local.yzx*9.41+vec3f(0.,fleckUV.yx),0.).x' : '.50'};
      // Suppress unresolved detail as the distance between samples grows.
      let spread=smoothstep(50.,500.,stepSize);
      let bank=broad*.73+mix(billow*.185+fleck*.085,.135,spread*.35);
${
    high
        ? `      let edge=.813-.52*P.z+max(.19-h,0.)*.61+pow(h,2.7)*.219;
      let density=smoothstep(edge-.041-.025*spread,edge+.074+.035*spread,bank)*smoothstep(0.,.115,h)*(1.-smoothstep(.76,1.,h));
      if(density<.001){continue;}
      let cover=textureSampleLevel(tex,smp,uvw+sunlight,0.).x*.75+textureSampleLevel(tex,smp,billowCoord+sunlight.zxy*3.47,0.).x*.25;
      let occlusion=smoothstep(edge-.062,edge+.15,cover)*(1.-smoothstep(.38,.93,h));
      let diffuse=clamp(.54+h*.76-occlusion*.63-density*.083+(billow-.48)*.3+(fleck-.5)*.24,.025,1.);
      let colour=mix(shadow,lit,diffuse)+light*phase*(1.-occlusion);
      let haze=smoothstep(1100.,10700.,dist);`
        : `      let baseEdge=.813-.52*P.z;
      let edge=baseEdge+max(.28-h,0.)*.6+pow(h,3.)*.36;
      let density=smoothstep(edge-.025-.045*spread,edge+.07+.04*spread,bank)*smoothstep(0.,.09,h)*(1.-smoothstep(.83,1.,h));
      if(density<.001){continue;}
      let cover=textureSampleLevel(tex,smp,uvw+sunlight,0.).x;
      let sunH=clamp(h+sun.y*82./P.y,0.,1.);
      let sunEdge=baseEdge+max(.28-sunH,0.)*.6+pow(sunH,3.)*.36;
      let occlusion=smoothstep(sunEdge-.09,sunEdge+.18,.73*cover+.135)*(1.-smoothstep(.82,1.,sunH));
      let diffuse=clamp(.075+.11*h+.40*(1.-occlusion)+.68*(broad-cover)-density*.076+(billow-.48)*.18,.025,1.);
      let ambient=.38*smoothstep(.54,.91,h);
      let colour=mix(shadow,lit,diffuse*(1.-ambient))+light*phase*(1.-occlusion);
      let haze=smoothstep(550.,8900.,dist);`
}
      let energy=mix(colour,rangeTint,haze*.97);
      let alpha=(1.-exp(-density*stepSize*.014))*(1.-smoothstep(6200.,12800.,dist));
      total+=energy*alpha*trans;
      trans*=1.-alpha;
      if(trans<.011){break;}
    }
    let fade=smoothstep(.0,.18,P.z)*(1.-.84*smoothstep(2200.,12000.,start));let opacity=(1.-trans)*fade;
    return vec4f(mix(total,total*vec3f(.066,.088,.155),L.w)*fade,opacity);
  }`);
    // QuadMesh's UV frame has its origin at the top-left on WebGPU.
    const ray = rot
        .mul(vec3(uv().mul(vec2(2, -2)).add(vec2(-1, 1)).mul(lens), -1))
        .normalize();
    const pass = new MeshBasicNodeMaterial({
        depthTest: false,
        depthWrite: false,
        fog: false
    });
    pass.fragmentNode = march(
        pattern,
        pattern,
        cam,
        ray,
        params,
        illum,
        sun,
        SK.screenCoordinate.xy,
        phase,
        billowPhase,
        fleckPhase
    );
    const quad = new QuadMesh(pass);
    const mat = new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        fog: false
    });
    // Blend all four offsets in the existing composite, before unpremultiplying.
    const halfTexel = uniform(new T.Vector2());
    const diagonal = halfTexel.mul(vec2(1, -1));
    const sample = texture(target.texture, screenUV.add(halfTexel))
        .add(texture(target.texture, screenUV.sub(halfTexel)))
        .add(texture(target.texture, screenUV.add(diagonal)))
        .add(texture(target.texture, screenUV.sub(diagonal)))
        .mul(0.25);
    mat.vertexNode = vec4(SK.positionGeometry.xy.mul(2), 0.999, 1);
    mat.colorNode = sample.rgb.div(sample.a.max(0.001));
    mat.opacityNode = sample.a;
    const z = vec3(uv().mul(2).sub(1).mul(lens), -1);
    const dy = rot.mul(z).y;
    const entry = SK.max(params.x.sub(cam.y), cam.y.sub(params.x.add(params.y)))
        .max(0)
        .div(dy.abs().max(0.0001));
    const depth = entry.add(85).min(SK.cameraFar.mul(0.998));
    mat.depthNode = SK.viewZToPerspectiveDepth(
        depth.negate(),
        SK.cameraNear,
        SK.cameraFar
    );
    const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1.99;
    mesh.name = 'Weather layer';
    mesh.userData.skipShore = true;
    mesh.layers.set(CLOUD_LAYER);
    camera.layers.enable(CLOUD_LAYER);
    mesh.visible = false;
    scene.add(mesh);
    let key = scene.children.find((x) => x instanceof T.DirectionalLight);
    let t = 0;
    /** @param {number} delta @param {T.Camera} camera @param {import('./cloudField.js').CloudWeather} w */
    function update(delta, camera, w) {
        t += Math.max(0, Math.min(delta, 0.25));
        mesh.visible = w.cover > 0.001;
        if (!mesh.visible) return;
        const { width: W, height: H } = renderer.domElement;
        // Vary the cost of the offscreen pass, never the main framebuffer
        // or the spacing of samples along a ray.
        const tier = scene.userData.tier;
        const maxSide = high
            ? 760
            : tier === 'ultra'
              ? 510
              : tier === 'high'
                ? 420
                : 324;
        const scale = Math.min(high ? 0.54 : 0.6, maxSide / Math.max(W, H));
        const width = Math.max(2, Math.round(W * scale)),
            height = Math.max(2, Math.round(H * scale));
        target.setSize(width, height);
        halfTexel.value.set(0.5 / width, 0.5 / height);
        camera.updateMatrixWorld();
        cam.value.set(0, camera.position.y, 0);
        const period = high ? 3700 : 3300;
        const x = (camera.position.x - t * 4) / period;
        const z = (camera.position.z + t) / period;
        phase.value.set(x % 1, z % 1);
        billowPhase.value.set((x * 3.47) % 1, (z * 3.47) % 1);
        fleckPhase.value.set((x * 9.41) % 1, (z * 9.41) % 1);
        rot.value.setFromMatrix4(camera.matrixWorld);
        lens.value.set(
            1 / camera.projectionMatrix.elements[0],
            1 / camera.projectionMatrix.elements[5]
        );
        params.value.set(w.base, Math.max(50, w.depth), w.cover, 0);
        illum.value.set(t, w.rain, w.dusk, w.night);
        if (key?.parent !== scene)
            key = scene.children.find((x) => x instanceof T.DirectionalLight);
        if (key)
            sun.value.subVectors(key.position, key.target.position).normalize();
        else sun.value.set(-0.35, 0.8, 0.42).normalize();
        const old = renderer.getRenderTarget();
        try {
            renderer.setRenderTarget(target);
            quad.render(renderer);
        } finally {
            renderer.setRenderTarget(old);
        }
    }
    return {
        update,
        dispose() {
            mesh.removeFromParent();
            camera.layers.disable(CLOUD_LAYER);
            mesh.geometry.dispose();
            pass.dispose();
            mat.dispose();
            target.dispose();
            noise.dispose();
        }
    };
}
