import {
    FADE_START,
    FADE_END,
    RELIEF_START,
    RELIEF_END
} from './visibility.js';
import {
    windowXZ,
    installViewPrecision,
    fromEye,
    localEye,
    projectView,
    texturePhase,
    sunShadow
} from './viewPrecision.js';
import { oceanSurface, oceanHorizon } from './oceanNodes.js';
import { groundPages } from '../scenery/groundPages.js';
import { aircraftWarmup } from './aircraftWarmup.js';
import { FACADE } from '../scenery/facadeFamily.js';
import { buildingContacts } from './buildingContacts.js';
import { ROAD_BLEND_START } from '../scenery/roadSurface.js';
import { PAGE, EDGE, TEXELS, SLOTS, GUTTER } from '../scenery/landGrid.js';
import {
    DISTRICT,
    MASK_SIZE,
    HORIZONTAL_SCALE,
    HEIGHT_SCALE
} from '../scenery/spatial.js';
import * as GPU from 'three/webgpu';
import * as tsl from 'three/tsl';
import {
    DISTRICT_ARRIVAL_SECONDS,
    BUILDING_ARRIVAL_SECONDS,
    BUILDING_FADE_START
} from '../scenery/regionDetail.js';
import { TILE_SIZE } from '../map/detailMap.js';

// TSL uses overloaded scalar/vector expressions. Keep the dynamic shader graph
// boundary here so normal JS simulation inputs remain plain numbers and vectors.
const N = /** @type {any} */ (tsl);
const {
    attribute,
    vec2,
    vec3,
    vec4,
    uniform,
    texture,
    uv,
    positionWorld,
    positionLocal,
    positionGeometry,
    cameraPosition,
    normalWorld,
    modelViewMatrix,
    cameraProjectionMatrix,
    mix,
    smoothstep,
    float
} = N;
/** @param {{value:any}} u */
const live = (u) => uniform(u.value).onRenderUpdate(() => u.value);
/** @param {any} value */ const oneMinus = (value) => float(1).sub(value);
/** @param {any} m */
function effects(m) {
    const u = m.uniforms;
    const mat = new GPU.MeshBasicNodeMaterial({
        side: m.side,
        transparent: m.transparent,
        depthWrite: m.depthWrite,
        depthTest: m.depthTest,
        toneMapped: m.toneMapped,
        fog: false,
        alphaTest: 0.002
    });
    mat.forceSinglePass = true;
    if (u.zenith) {
        const h = N.normalize(positionGeometry).y;
        mat.positionNode = positionLocal.mul(8900).add(cameraPosition);
        mat.colorNode = mix(
            mix(live(u.horizon), live(u.middle), smoothstep(0, 0.32, h)),
            live(u.zenith),
            smoothstep(0.18, 0.95, h)
        );
    } else if (u.cloudMap) {
        // Whole billboards cross the near plane at once. Fade using their
        // forward depth and blend soft edges continuously, even during banks.
        mat.alphaTest = 0;
        const coord = vec2(
            uv().x.add(attribute('cloudVariant', 'float')).mul(0.25),
            uv().y
        );
        const density = texture(u.cloudMap.value, coord).a;
        const eye = live(u.observer),
            span = u.span.value;
        const relative = positionGeometry.xz.add(live(u.windOffset)).sub(eye);
        const xz = N.fract(relative.div(span).add(0.5)).sub(0.5).mul(span);
        const center = vec3(xz.x, positionGeometry.y, xz.y);
        const view = modelViewMatrix.mul(vec4(center, 1));
        mat.vertexNode = cameraProjectionMatrix.mul(
            view.add(vec4(attribute('cloudOffset', 'vec2'), 0, 0))
        );
        const d = N.varying(N.length(view.xyz));
        mat.colorNode = mix(
            vec3(0.39, 0.5, 0.65),
            vec3(1, 0.98, 0.92),
            smoothstep(0.05, 0.85, uv().y.add(density.mul(0.24)))
        ).mul(live(u.cloudTint));
        mat.opacityNode = density
            .mul(attribute('cloudOpacity', 'float'))
            .mul(smoothstep(15, 165, N.varying(view.z.negate())))
            .mul(oneMinus(smoothstep(7500, 12500, d)));
    } else if (u.tricolor) {
        const age = attribute('age', 'float'),
            edge = attribute('edge', 'float');
        const view = modelViewMatrix.mul(vec4(positionGeometry, 1)).xyz;
        const direction = modelViewMatrix.mul(
            vec4(attribute('tangent', 'vec3'), 0)
        ).xyz;
        const across = N.cross(direction, view.negate());
        const width = smoothstep(0, 0.025, age)
            .mul(4.15)
            .add(0.35)
            .add(age.mul(12));
        mat.vertexNode = cameraProjectionMatrix.mul(
            vec4(
                view.add(
                    across
                        .div(N.max(0.00001, N.length(across)))
                        .mul(width)
                        .mul(edge)
                ),
                1
            )
        );
        mat.colorNode = mix(
            vec3(0.94),
            attribute('smokeColor', 'vec3'),
            live(u.tricolor).mul(oneMinus(age.mul(0.3)))
        );
        // Anchor billows to the smoke history so they follow the trail
        // through a camera turn and stop when simulation time is paused.
        const center = N.varying(positionGeometry).add(live(u.ribbonOrigin));
        const point = center
            .mul(0.19)
            .add(vec3(age.mul(5), edge.mul(2.4), age.mul(9)));
        const curl = N.mx_noise_float(point);
        const noise = N.mx_noise_float(point.mul(2.7).add(curl));
        const shape = edge.add(curl.mul(0.18)).mul(curl.mul(0.29).add(0.97));
        mat.opacityNode = N.exp(shape.mul(shape).mul(-4.4))
            .mul(noise.mul(0.22).add(curl.mul(0.17)).add(0.7).saturate())
            .mul(oneMinus(age))
            .mul(oneMinus(smoothstep(0.78, 1, edge.abs())));
    } else if (u.noiseMap) {
        const shape = attribute('shape', 'vec4'),
            fx = attribute('effect', 'vec4');
        const view = modelViewMatrix.mul(vec4(attribute('center', 'vec3'), 1));
        const a = positionGeometry.xy.mul(shape.xy),
            c = shape.z.cos(),
            s = shape.z.sin();
        const d = vec2(a.x.mul(c).sub(a.y.mul(s)), a.y.mul(c).add(a.x.mul(s)));
        const ground = fx.x
            .greaterThanEqual(6)
            .and(fx.x.lessThan(9).or(fx.x.greaterThan(9.5)));
        mat.vertexNode = cameraProjectionMatrix.mul(
            view.add(
                ground.select(
                    modelViewMatrix.mul(vec4(d.x, 0, d.y, 0)),
                    vec4(d, 0, 0)
                )
            )
        );
        const raw = uv().mul(2).sub(1),
            burning = fx.x.lessThan(0),
            tip = smoothstep(-0.7, 1, raw.y),
            bend = fx.y
                .mul(4.3)
                .add(fx.w.mul(18))
                .sin()
                .mul(0.16)
                .add(fx.y.mul(7.9).sin().mul(0.11)),
            p = burning.select(
                vec2(
                    raw.x.add(bend.mul(tip)).mul(tip.mul(0.82).add(0.91)),
                    raw.y
                ),
                raw
            ),
            r = p.length(),
            q = p.mul(0.39).add(vec2(fx.w, fx.y.mul(-0.21)));
        const n = texture(u.noiseMap.value, q).r,
            b = texture(
                u.noiseMap.value,
                q.mul(2.35).add(vec2(n.mul(0.23), fx.y.mul(0.29)))
            ).r;
        const field = n.sub(0.47).mul(0.98).add(b.sub(0.46).mul(0.51)),
            density = oneMinus(r).add(field);
        const heat = density
            .mul(0.8)
            .add(b.mul(0.28))
            .sub(burning.select(tip.mul(0.31), fx.y.mul(0.22)));
        const flame = mix(
            mix(
                vec3(0.32, 0.021, 0.002),
                vec3(1.6, 0.19, 0.012),
                smoothstep(0.08, 0.38, heat)
            ),
            vec3(3.2, 1.87, 0.52),
            smoothstep(0.35, 0.76, heat)
        );
        const ash = mix(
            vec3(0.026, 0.023, 0.02),
            vec3(0.39, 0.38, 0.35),
            field.add(0.25).add(p.y.mul(0.24)).saturate()
        );
        const ring = fx.x.sub(7).abs().lessThan(0.5).or(fx.x.greaterThan(9.5));
        mat.colorNode = ring.select(
            vec3(0.81, 0.85, 0.85),
            fx.x
                .lessThan(0.5)
                .select(
                    flame,
                    fx.x
                        .lessThan(1.5)
                        .select(
                            ash,
                            fx.x
                                .lessThan(5)
                                .select(
                                    vec3(0.49, 0.42, 0.33).add(field.mul(0.3)),
                                    fx.x
                                        .lessThan(6)
                                        .select(
                                            vec3(2, 0.8, 0.2),
                                            vec3(0.11, 0.08, 0.066)
                                        )
                                )
                        )
                )
        );
        mat.opacityNode = ring
            .select(
                oneMinus(
                    smoothstep(
                        0.01,
                        0.13,
                        r.sub(0.85).add(field.mul(0.1)).abs()
                    )
                ),
                smoothstep(0.02, 0.48, density).mul(
                    oneMinus(smoothstep(0.76, 1, r))
                )
            )
            .mul(fx.z);
    } else if (u.power) {
        const stretch = live(u.stretch),
            pulse = live(u.pulse);
        const origin = localEye();
        const ray = positionLocal.sub(origin);
        // Local -X points aft. A rear view can project the brightest
        // point of the plume through the exit plane and onto the petals.
        // Stop the ray at the nozzle, as in the WebGL plume shader.
        const exit = ray.x
            .greaterThan(0)
            .select(positionLocal.x.negate().max(0).div(ray.x.max(1e-8)), 1e8);
        /** @param {any} x @param {number} length @param {number} radius */
        const glow = (x, length, radius) => {
            const scale = vec3(
                float(1).div(stretch.mul(length)),
                1 / radius,
                1 / radius
            );
            const p = positionLocal.add(vec3(stretch.mul(x), 0, 0)).mul(scale);
            const v = ray.mul(scale);
            const t = N.clamp(p.dot(v).negate().div(v.dot(v)), 0, exit);
            const hit = p.add(v.mul(t));
            return oneMinus(hit.dot(hit)).saturate().pow(2);
        };
        const core = glow(0.06, 1.62, 0.395),
            trail = glow(1.52, 2.85, 0.36),
            mantle = glow(0.4, 2.58, 0.58);
        const knots = glow(pulse.add(1.25), 0.54, 0.215).add(
            glow(pulse.add(2.08), 0.49, 0.165).mul(0.6)
        );
        mat.colorNode = mix(
            mix(
                vec3(0.35, 0.21, 1),
                vec3(2, 0.31, 0.05),
                smoothstep(0.04, 0.56, trail.add(core))
            ),
            vec3(3.2, 2.55, 1.8),
            core.mul(1.6).add(knots.mul(0.8)).saturate()
        );
        mat.opacityNode = mantle
            .mul(0.73)
            .add(trail.mul(0.72))
            .add(core)
            .add(knots.mul(0.46))
            .saturate()
            .mul(live(u.power).saturate());
    }
    return mat;
}
/** Fade across the road itself, even when a long ribbon spans many cells.
 * @param {any} range */
function roadFade(range) {
    return oneMinus(
        smoothstep(range.mul(ROAD_BLEND_START), range, N.positionView.length())
    );
}

// The same window transform must be used under elevated spans and over
// terrain. Uniform rects change atomically with the corresponding image.
/** @param {any} map @param {any} fallback */
function coarseColor(map, fallback) {
    const p = groundPages(map);
    if (!p?.parent) return fallback;
    /** @param {typeof p.near} w */
    const get = (w) => {
        const rect = uniform(w.rect),
            coord = windowXZ(w.rect).div(rect.zw);
        return texture(w.texture, vec2(coord.x, oneMinus(coord.y))).rgb;
    };
    const box = uniform(p.near.rect),
        inner = windowXZ(p.near.rect);
    const edge = N.min(inner, box.zw.sub(inner));
    const safe = smoothstep(80, 1150, N.min(edge.x, edge.y));
    // Keep the entire blend inside the smallest possible window overlap.
    const byRange = oneMinus(smoothstep(9000, 11000, fromEye.xz.length()));
    const projected = oneMinus(
        smoothstep(70, 170, N.length(N.fwidth(fromEye.xz)))
    );
    return mix(get(p.parent), get(p.near), safe.mul(byRange).mul(projected));
}

/** @param {any} mat @param {any} blend */
function roadDetail(mat, blend) {
    const detail = roadFade(live(blend.range));
    // A solid structure can span a terrain cut. Blend its albedo in terrain
    // coordinates instead of exposing the empty space behind the tunnel floor.
    const bounds = uniform(blend.bounds);
    const local = positionWorld.xz.sub(bounds.xy).div(bounds.zw);
    const ground = coarseColor(
        blend.ground,
        texture(blend.ground, vec2(local.x, oneMinus(local.y))).rgb
    );
    mat.vertexColors = false;
    mat.colorNode = mix(ground, attribute('color', 'vec3'), detail);
}

/** @param {any} mat @param {any} data */
function terrain(mat, data) {
    // A fully fogged near ridge would cut a sky-coloured hole through
    // the distant backdrop. Keep a little relief above the valley haze.
    if (data.ridgeLight) {
        const ridge = N.varying(
            smoothstep(220, 1500, positionWorld.y)
                .mul(smoothstep(6000, 13500, N.positionView.length()))
                .mul(normalWorld.x.mul(0.45).add(1))
        );
        const tint = vec3(0.49, 0.39, 0.27)
            .mul(ridge)
            .mul(live(data.ridgeLight));
        mat.outputNode = vec4(N.output.rgb.mul(vec3(1).sub(tint)), N.output.a);
    }
    const u = data.fine,
        v = data.close,
        xz = positionWorld.xz;
    let color = coarseColor(mat.map, N.materialColor.rgb);
    if (data.metric) {
        const {
            map,
            table,
            origins,
            view,
            columns,
            count,
            samples,
            tileSize,
            aerial,
            meters
        } = data.metric;
        const cameraMetric = uniform(view);
        const dist = N.positionView.length();
        const fogStrength = oneMinus(
            smoothstep(0.86, 1.76, dist.mul(cameraMetric.y))
        );
        // Preserve across-track detail when looking at sloping ground.
        // Fade both axes together at grazing angles to suppress shimmer.
        const span = N.length(N.fwidth(fromEye.xz));
        const footprint = N.min(
            N.length(N.dFdx(fromEye.xz)),
            N.length(N.dFdy(fromEye.xz))
        );
        const aerialRange = N.length(
            fromEye.mul(vec3(1, aerial.heightScale, 1))
        );
        for (let l = 0; l < meters.length; l++) {
            const unit = meters[l],
                s = unit * 256;
            const grid = windowXZ(origins[l], s).div(s);
            const f = N.fract(grid);
            const inside = N.min(grid, vec2(count).sub(grid));
            const boundary = smoothstep(0, 0.15, N.min(inside.x, inside.y));
            const uvIndex = N.floor(grid)
                .mul(samples)
                .add(f.mul(samples - 1))
                .add(0.5)
                .add(vec2(0, l * count * samples))
                .div(vec2(count * samples, count * samples * meters.length));
            const meta = texture(table, uvIndex).level(0);
            const coord = meta.xy
                .mul(255 / 24)
                .mul(tileSize)
                .add(f.mul(256))
                .add(2)
                .div(columns * tileSize);
            const sample = texture(map, coord).level(0).rgb;
            const wide = unit >= aerial.finest;
            const focal = wide ? cameraMetric.z : cameraMetric.x;
            const limit = N.min(focal.mul(unit * 1.95), s * 2.68);
            const sizeFade = oneMinus(
                smoothstep(limit.mul(0.52), limit, wide ? aerialRange : dist)
            );
            const angle = wide
                ? oneMinus(smoothstep(unit * 1.45, unit * 3.6, footprint)).mul(
                      oneMinus(smoothstep(unit * 5, unit * 12, span))
                  )
                : oneMinus(smoothstep(unit * 2.4, unit * 6.8, span));
            const mixWeight = meta.z
                .mul(boundary)
                .mul(angle)
                .mul(fogStrength)
                .mul(sizeFade);
            color = mix(color, sample, mixWeight);
        }
    }

    if (u?.fineGroundAtlas.value) {
        const flight = live(u.fineGroundFlight),
            blend = flight.z.mul(
                oneMinus(
                    smoothstep(
                        live(u.fineGroundInner),
                        flight.w,
                        xz.distance(flight.xy)
                    )
                )
            );
        // Resolve the slot before sampling to keep a single atlas read per fragment.
        let coords = vec2(0),
            weight = float(0);
        for (let i = 0; i < 9; i++) {
            const tile = uniform(u.fineGroundTiles.value[i]),
                local = windowXZ(u.fineGroundTiles.value[i]).div(
                    N.max(1, tile.z)
                );
            const inside = local.x
                .greaterThanEqual(0)
                .and(local.y.greaterThanEqual(0))
                .and(local.x.lessThan(1))
                .and(local.y.lessThan(1))
                .and(tile.w.greaterThan(0));
            const xy = local
                .mul(TILE_SIZE)
                .add(2)
                .div(TILE_SIZE + 4)
                .add(vec2(i % 3, Math.floor(i / 3)))
                .div(3);
            coords = inside.select(xy, coords);
            const edge = uniform(u.fineGroundEdges.value[i]);
            const fade = mix(
                N.min(vec4(tile.w), edge),
                vec4(tile.w),
                smoothstep(
                    vec4(0),
                    vec4(55),
                    vec4(
                        local.x,
                        oneMinus(local.x),
                        local.y,
                        oneMinus(local.y)
                    ).mul(tile.z)
                )
            );
            weight = inside.select(
                N.min(N.min(fade.x, fade.y), N.min(fade.z, fade.w)),
                weight
            );
        }
        color = mix(
            color,
            texture(u.fineGroundAtlas.value, coords).rgb,
            blend.mul(weight)
        );
    }
    if (v?.closeGroundAtlas.value) {
        const flight = live(v.closeGroundFlight),
            bounds = live(v.closeGroundBounds),
            grid = live(v.closeGroundGrid);
        const local = windowXZ(v.closeGroundGrid.value).div(grid.z),
            margin = N.min(xz.sub(bounds.xy), bounds.zw.sub(xz));
        const strength = flight.z
            .mul(live(v.closeGroundFade))
            .mul(smoothstep(0, 16, N.min(margin.x, margin.y)))
            .mul(
                oneMinus(
                    smoothstep(
                        flight.w.mul(0.5),
                        flight.w,
                        xz.distance(flight.xy)
                    )
                )
            );
        color = mix(
            color,
            texture(v.closeGroundAtlas.value, local).rgb,
            strength
        );
    }
    // Band-limit both detail scales at grazing angles and in distant terrain.
    const footprint = N.length(N.fwidth(fromEye.xz));
    if (data.rural) {
        const o = data.rural,
            p = xz.div(PAGE);
        const base = texture(
            o.overview,
            p.sub(vec2(o.startX, o.startZ)).div(vec2(o.cols, o.rows))
        ).r;
        const slot = N.fract(N.floor(p).div(SLOTS)).mul(SLOTS);
        const local = slot
            .mul(EDGE)
            .add(GUTTER)
            .add(N.fract(p).mul(TEXELS))
            .div(SLOTS * EDGE);
        const detail = texture(o.atlas, local).level(0).rgb;
        // Two readiness texels per axis per page. Suppress both sides of
        // a missing border, including diagonals, until its neighbour arrives.
        const ready = texture(o.readiness, p.div(SLOTS)).level(0).r;
        const blend = smoothstep(0.75, 1, ready)
            .mul(oneMinus(smoothstep(2200, 3420, N.positionView.length())))
            .mul(oneMinus(smoothstep(7, 22, footprint)));
        color = color.mul(mix(base, detail.r, blend).mul(255 / 153));
        if (o.grain) {
            const map = detail.gb;
            const crop = map.x.mul(2).sub(1.004);
            const grass = smoothstep(0.3, 0.93, map.y),
                field = smoothstep(0.3, 0.93, crop.abs());
            const a = texture(
                    o.grain,
                    texturePhase(1 / 108, 0.83, 0.558, -0.558, 0.83)
                ),
                b = texture(
                    o.grain,
                    texturePhase(0.932 / 108, -0.558, 0.83, 0.83, 0.558)
                ),
                fine = texture(o.grain, texturePhase(1 / 29));

            const rows = mix(b, a, smoothstep(-0.26, 0.26, crop));
            /** @param {number} lo @param {number} hi */
            const level = (lo, hi) => oneMinus(smoothstep(lo, hi, footprint));
            const broad = a.r.add(b.r).sub(1).mul(0.34).mul(level(1.1, 3.8));
            const lanes = rows.g.sub(0.5).mul(0.46).mul(level(0.9, 3.1));
            const ridges = rows.b.sub(0.5).mul(0.52).mul(level(0.32, 1.4));
            const micro = fine.a.sub(0.5).mul(0.48).mul(level(0.11, 0.55));
            const delta = field
                .mul(lanes.add(ridges).add(broad.mul(0.65)).add(micro))
                .add(grass.mul(broad.add(micro)));
            color = color.mul(
                vec3(1).add(vec3(1.03, 1, 1.08).mul(delta).mul(blend))
            );
        }
    }

    const grain = N.mx_noise_float(vec3(xz.mul(0.066), 0.1))
        .mul(0.115)
        .mul(oneMinus(smoothstep(3, 10, footprint)))
        .add(
            N.mx_noise_float(vec3(xz.mul(0.59), 0.2))
                .mul(0.07)
                .mul(oneMinus(smoothstep(0.35, 1.2, footprint)))
        );
    const shade = smoothstep(
        0.04,
        0.6,
        N.mx_noise_float(
            vec3(
                xz
                    .mul(0.0018)
                    .add(
                        (data.cloudTime ? live(data.cloudTime) : float(0)).mul(
                            vec2(0.003, 0.001)
                        )
                    ),
                0.7
            )
        )
    ).mul(0.114);
    const relief = N.smoothstep(0.08, 0.48, oneMinus(normalWorld.y.abs()));
    mat.colorNode = color
        .mul(grain.add(1).sub(shade))
        .mul(
            mix(
                vec3(1),
                vec3(0.79, 0.71, 0.68),
                relief.add(grain.mul(0.32)).saturate()
            )
        );
}
/** @param {any} mat @param {any} water */
function river(mat, water) {
    const t = live(water.waterTime),
        xz = positionWorld.xz;
    const curl = N.mx_noise_float(vec3(xz.mul(0.025), t.mul(0.09)));
    const displacement = vec2(curl.mul(6), curl.mul(4));

    const wave = texture(
        water.waterRipples.value,
        texturePhase(0.018)
            .add(displacement.mul(0.018))
            .add(t.mul(vec2(0.011, -0.014)))
    )
        .rg.sub(0.5)
        .add(
            texture(
                water.waterRipples.value,
                texturePhase(0.065)
                    .add(displacement.mul(0.065))
                    .sub(t.mul(0.021))
            )
                .rg.sub(0.5)
                .mul(0.5)
        );
    const flow = smoothstep(0.55, 1, attribute('waterCharacter', 'float'));
    const slope = wave.mul(mix(0.12, 0.21, flow));
    const normal = vec3(slope.x, 1, slope.y).normalize();
    const fresnel = oneMinus(
        N.abs(N.dot(normal, fromEye.negate().normalize())).saturate()
    ).pow(3);
    mat.normalNode = N.cameraViewMatrix.mul(vec4(normal, 0)).xyz.normalize();
    mat.roughnessNode = float(0.16).add(wave.x.abs().mul(0.25));
    mat.metalnessNode = float(0.48);
    // Keep skylight on the water even in the aircraft's shadow. Apply this
    // to the water receiver only, so banks and bridge decks keep their contrast.
    mat.receivedShadowNode = (/** @type {any} */ shadow) =>
        mix(1, shadow, 0.22);
    mat.colorNode = mix(
        vec3(0.053, 0.151, 0.149),
        vec3(0.32, 0.46, 0.59),
        fresnel.add(curl.mul(0.083)).saturate()
    );
    const reflection = water.reflection;
    if (!reflection?.sky) return;
    const sky = reflection.sky;
    const reflected = N.reflect(fromEye.normalize(), normal);
    const h = reflected.y.max(0);
    const light = mix(
        mix(live(sky.horizon), live(sky.middle), smoothstep(0, 0.32, h)),
        live(sky.zenith),
        smoothstep(0.18, 0.95, h)
    );
    const shine = light
        .mul(fresnel.mul(0.24).add(0.08))
        .mul(mix(1, 0.65, flow));
    const fine = texture(
        water.waterRipples.value,
        texturePhase(0.37).add(t.mul(0.1))
    ).rg.sub(0.5);
    waterMirrors(mat, reflection, wave, fine, flow, fresnel, shine);
}

/** @param {any} mat @param {any} reflection @param {any} wave @param {any} fine
 * @param {any} flow @param {any} fresnel @param {any} shine */
function waterMirrors(
    mat,
    reflection,
    wave,
    fine,
    flow,
    fresnel,
    shine,
    ocean = false
) {
    // Project the water into the reflected camera. Sample a small, soft
    // footprint so the reflection breaks up into moving streaks.
    const clip = projectView(reflection.projection.value);
    const st = clip.xy.div(clip.w.max(0.001)).mul(vec2(0.5, -0.5)).add(0.5);
    const uvw = st.add(
        fine
            .mul(0.35)
            .add(wave)
            .mul(mix(0.025, 0.054, flow))
    );
    const blurred = texture(reflection.map, uvw)
        .mul(0.5)
        .add(texture(reflection.map, uvw.add(vec2(0.008, 0.015))).mul(0.25))
        .add(texture(reflection.map, uvw.sub(vec2(0.008, 0.015))).mul(0.25));
    const weight = live(reflection.strength)
        .mul(smoothstep(0, 1, clip.w))
        .mul(
            oneMinus(
                smoothstep(
                    0.46,
                    0.5,
                    N.max(uvw.x.sub(0.5).abs(), uvw.y.sub(0.5).abs())
                )
            )
        )
        .mul(mix(0.82, 0.68, flow));
    const coverage = weight.mul(blurred.a);
    mat.colorNode = mat.colorNode.mul(oneMinus(coverage));
    mat.emissiveNode = shine
        .mul(oneMinus(coverage))
        .add(blurred.rgb.mul(weight).mul(0.83));
    const shore = reflection.shore;
    if (!shore) return;
    const q = projectView(shore.projection.value);
    const coord = q.xy.div(q.w.max(0.0001)).mul(vec2(0.5, -0.5)).add(0.5);
    const ripple = wave
        .mul(vec2(0.004, 0.016))
        .add(fine.mul(vec2(0.002, 0.005)));
    const scenery = texture(
        shore.map,
        coord.add(ripple).clamp(0.001, 0.999)
    ).rgb;
    const border = oneMinus(
        smoothstep(
            0.415,
            0.495,
            N.max(coord.x.sub(0.5).abs(), coord.y.sub(0.5).abs())
        )
    );
    const plane = oneMinus(
        smoothstep(1.5, 6, positionWorld.y.sub(live(shore.level)).abs())
    );
    const blend = float(ocean ? 0.075 : 0.32)
        .add(fresnel.mul(0.52))
        .mul(oneMinus(coverage))
        .mul(border)
        .mul(plane)
        .mul(smoothstep(0, 1, q.w))
        .mul(live(shore.gain));
    mat.colorNode = mat.colorNode.mul(oneMinus(blend));
    mat.emissiveNode = mix(
        mat.emissiveNode,
        scenery.mul(vec3(0.77, 0.85, 0.89)),
        blend
    );
}
/** @param {any} mat @param {any} data */
function buildings(mat, data) {
    const window = attribute('buildingWindow', 'vec3'),
        dist = N.positionView.length();
    const fac = N.fract(window.xy.div(vec2(3.45, 3.15)));
    const pane = smoothstep(0.22, 0.26, fac.x)
        .mul(oneMinus(smoothstep(0.71, 0.76, fac.x)))
        .mul(smoothstep(0.25, 0.32, fac.y))
        .mul(oneMinus(smoothstep(0.72, 0.79, fac.y)));
    const face = oneMinus(smoothstep(0.35, 0.68, normalWorld.y.abs())).mul(
        oneMinus(smoothstep(770, 2400, dist))
    );
    const detail = oneMinus(smoothstep(230, 630, dist)).mul(face);
    const frame = oneMinus(smoothstep(0.018, 0.049, fac.x.sub(0.49).abs()));
    const sill = smoothstep(0.18, 0.22, fac.y)
        .mul(oneMinus(smoothstep(0.22, 0.26, fac.y)))
        .mul(smoothstep(0.1, 0.17, fac.x))
        .mul(oneMinus(smoothstep(0.81, 0.88, fac.x)));
    const balcony = sill.mul(detail).mul(
        N.fract(N.floor(window.z.abs().add(0.001)).mul(0.314))
            .greaterThan(0.65)
            .select(1, 0.32)
    );
    const windowMix = data.districtPixels
        ? smoothstep(
              1.1,
              2.7,
              live(data.districtPixels).mul(3.2).div(N.max(1, dist))
          )
        : float(1);
    const glass = pane
        .mul(face)
        .mul(windowMix)
        .mul(oneMinus(frame.mul(detail).mul(0.86)));
    const lit = window.z
        .greaterThan(0.5)
        .and(window.z.lessThan(2000))
        .select(live(data.townNightIntensity), 0);
    mat.colorNode = N.materialColor.rgb
        .mul(mix(vec3(1), vec3(0.25, 0.39, 0.51), glass))
        .mul(oneMinus(balcony.mul(0.52)));
    mat.emissiveNode = vec3(1, 0.66, 0.28)
        .mul(lit)
        .add(vec3(0.07, 0.105, 0.15).mul(normalWorld.z.abs()))
        .mul(glass);
    const painted = facadePattern(
        window,
        N.materialColor.rgb,
        mat.colorNode,
        dist,
        normalWorld.z.abs()
    );
    const family = N.fract(window.z.abs());
    const active = family
        .greaterThan(0.06)
        .and(family.lessThan(0.87))
        .and(window.z.abs().lessThan(1500));
    const footprint = N.max(N.fwidth(window.x), N.fwidth(window.y)).mul(
        0.65 / 3.2
    );
    const blend = oneMinus(smoothstep(250, 760, dist))
        .mul(oneMinus(smoothstep(0.15, 0.295, footprint)))
        .mul(active.select(1, 0));
    const intensity = live(data.townNightIntensity);
    const glint = vec3(0.041, 0.062, 0.083)
        .mul(oneMinus(smoothstep(0.04, 1.35, intensity)))
        .mul(painted.a.mul(10).min(1));
    mat.colorNode = painted.rgb;
    mat.emissiveNode = mat.emissiveNode
        .mul(oneMinus(blend))
        .add(vec3(1, 0.69, 0.35).mul(intensity).mul(painted.a.sub(0.1).max(0)))
        .add(glint);
}

// Derivatives limit the window contrast as a pane approaches one pixel.
// The integer part of buildingWindow.z still controls occupancy at distance.
const facadePattern = N.wgslFn(`
    fn fronts(w:vec3f, base:vec3f, original:vec3f, eye:f32, side:f32)->vec4f{
     let seed=abs(w.z);
     let family=round(fract(seed)*8.);
     let rnd=fract(floor(seed)*.7531);
     let brick = family == ${FACADE.brick}.;
     let balcony = family == ${FACADE.bands}.;
     let glass = family == ${FACADE.glass}.;
     let stone = family == ${FACADE.stone}.;
     let shed = family == ${FACADE.industrial}.;

     let width=select(select(select(3.55,2.68,brick),4.3,balcony),select(2.28,5.1,shed),glass||shed);
     let grid=w.xy/vec2f(width+(.32*rnd-.16),3.2);
     let f=fract(grid);
     let aa=clamp(fwidth(grid)*.65,vec2f(.003),vec2f(.3));
     let edge=abs(f.x-.5);
     let y=abs(f.y-select(.534,.74,shed));
     let wide=select(select(select(.211,.27,brick),.384,balcony),.455,glass||shed);
     let tall=select(select(.292,.359,balcony),select(.412,.103,shed),glass||shed);
     let pane=(1.-smoothstep(wide-aa.x,wide+aa.x,edge))*(1.-smoothstep(tall-aa.y,tall+aa.y,y));
     let line=(1.-smoothstep(.012,.029+aa.x,edge))*(1.-smoothstep(.04,.18,aa.x));
     let band=1.-smoothstep(.015,.057+aa.y,abs(f.y-.103));
     let column=1.-smoothstep(.032,.068+aa.x,.5-edge);
     let shade=smoothstep(.04,.18,f.y)*(1.-smoothstep(.18,.32,f.y));
     let occ=fract(dot(floor(grid),vec2f(.379,.737))+rnd);
     let tone=select(select(vec3f(1.13,1.08,.96),vec3f(.99,.69,.52),brick),vec3f(.59,.71,.83),glass);
     var wall=mix(base,vec3f(.59,.52,.45),.28)*tone*(.78+.34*rnd);
     let seam=1.-smoothstep(.03,.085+aa.y*4.,abs(fract(w.y*4.)-.5));
     if(brick){wall*=1.-.21*seam*(1.-smoothstep(.021,.076,aa.y));}
     if(stone){wall=mix(wall,vec3f(.66,.62,.535),.58);wall*=1.-.28*column;}
     if(balcony){wall*=1.-.55*shade;wall+=.165*band;}
     if(shed){wall*=.88+.055*cos(w.x*18.)*(1.-smoothstep(.008,.045,aa.x));}

     let glazing=mix(vec3f(.14,.20,.25),vec3f(.43,.51,.565),occ)*(.69+.31*side);
     let shadeLine=1.-smoothstep(.012,.036+aa.y,abs(f.y-.71));
     let frame=mix(vec3f(.29,.295,.27),vec3f(.068,.086,.091),rnd);
     var color=mix(wall,mix(glazing,frame,max(line,.48*shadeLine)),pane);
     if(balcony){color=mix(color,vec3f(.113,.14,.155),.75*(1.-smoothstep(.022,.048+aa.y,abs(f.y-.32))));}
     let k=(1.-smoothstep(250.,760.,eye))*(1.-smoothstep(.15,.295,max(aa.x,aa.y)))*select(0.,1.,family>=1.&&family<=6.&&seed<1500.);
     let glow=pane*(1.-line)*(1.-.6*shadeLine)*select(.0,.44+.5*occ,w.z>.5&&occ>.18);
     return vec4f(mix(original,color,k),(glow+.10*pane)*k);
     }
`);

/** Apply the same coverage ramp to the skyline, local streets and trim.
 * Detailed fronts and their distant footprints use complementary pixels.
 * @param {any} mat @param {any} data @param {any} geom */
function regionFade(mat, data, geom, eye = cameraPosition) {
    const range = live(data.regionDetailRange);
    const streamed = geom.attributes.buildingBorn && data.buildingClock;
    const delta = eye.sub(positionWorld);
    const distance = delta.length();
    let fade = oneMinus(
        smoothstep(range.mul(BUILDING_FADE_START), range, distance)
    );
    if (streamed) {
        const age = live(data.buildingClock).sub(
            attribute('buildingBorn', 'float')
        );
        fade = fade
            .mul(smoothstep(0, BUILDING_ARRIVAL_SECONDS, age))
            .mul(live(data.buildingAltitudeMix));
    }
    if (data.districtPixels) {
        const size = data.compactDistrict
            ? attribute('districtSize', 'float')
            : float(16);
        const pixels = size
            .mul(live(data.districtPixels))
            .div(N.max(1, distance));
        const prominent = smoothstep(0.72, 3.8, pixels);
        const begin = mix(0.59, 0.84, prominent);
        const far = oneMinus(smoothstep(range.mul(begin), range, distance));
        const coverage = mix(
            float(1),
            smoothstep(0.26, 1.36, pixels),
            smoothstep(range.mul(0.6), range.mul(0.85), distance)
        );
        const age = live(data.buildingClock).sub(
            attribute('buildingBorn', 'float')
        );
        fade = far
            .mul(coverage)
            .mul(smoothstep(0, DISTRICT_ARRIVAL_SECONDS, age));
        if (data.edgeFlag)
            fade = mix(
                fade,
                oneMinus(smoothstep(range.mul(31 / 60), range, distance)).mul(
                    smoothstep(0, DISTRICT_ARRIVAL_SECONDS, age)
                ),
                texture(
                    data.districtCells,
                    districtUV(positionWorld.xz, data)
                ).level(0).g
            );
    }
    const stipple = N.fract(
        N.screenCoordinate.xy
            .dot(vec2(0.06711056, 0.00583715))
            .fract()
            .mul(52.9829)
    );
    if (data.blockRange) {
        const pixels = attribute('buildingSize', 'float')
            .mul(live(data.focalPixels))
            .div(N.max(1, distance));
        const ready = live(data.buildingClock).sub(
            attribute('blockLoaded', 'float')
        );
        const reach = live(data.blockRange);
        const distant = smoothstep(0.55, 3.2, pixels)
            .mul(smoothstep(0, 1.2, ready))
            .mul(oneMinus(smoothstep(reach.mul(0.62), reach, distance)));
        mat.maskNode = stipple
            .greaterThanEqual(fade)
            .and(stipple.lessThan(distant));
    } else mat.maskNode = fade.greaterThan(stipple);
}
// Expand each vapor quad in camera space after animating its local cone.
/** @param {any} mat @param {any} data */
function machVapor(mat, data) {
    const age = live(data.cloudAge),
        wisp = attribute('wisp', 'vec2'),
        p = uv().mul(2).sub(1);
    const growth = smoothstep(0, 0.42, age)
        .mul(0.35)
        .add(0.65)
        .add(age.mul(0.1));
    const local = vec3(
        positionGeometry.x.sub(age.mul(wisp.y.add(0.6)).mul(1.3)),
        positionGeometry.yz.mul(growth)
    );
    const eye = modelViewMatrix.mul(vec4(local, 1));
    const spread = p.mul(wisp.x).mul(age.mul(0.45).add(0.78));
    mat.vertexNode = cameraProjectionMatrix.mul(eye.add(vec4(spread, 0, 0)));
    const drift = age.mul(2.4).add(wisp.y.mul(17));
    const edge = N.sin(p.y.mul(6).add(drift))
        .mul(N.cos(p.x.mul(4.5).sub(drift)))
        .mul(0.07)
        .add(N.sin(p.x.mul(12).add(p.y.mul(7)).add(drift)).mul(0.025));
    mat.opacityNode = oneMinus(smoothstep(0.06, 1, p.length().add(edge)))
        .mul(smoothstep(0, 0.14, age.sub(wisp.y.mul(0.12))))
        .mul(
            oneMinus(
                smoothstep(
                    wisp.y.mul(0.23).add(0.34),
                    wisp.y.mul(0.24).add(0.76),
                    age
                )
            )
        )
        .mul(N.materialOpacity);
    mat.alphaTest = 0.003;
}
/** @param {any} mat @param {any} data */
function livery(mat, data) {
    if (data.patrouilleBadge) {
        const angle = uv()
            .y.sub(0.5)
            .mul(Math.PI * 2);
        const point = vec2(
            N.sign(angle).mul(uv().x.mul(16).sub(10.82)).div(0.4).add(0.5),
            float(1.68).sub(angle.abs()).div(1.18).add(0.5)
        );
        const ink = texture(data.patrouilleBadge, point);
        mat.colorNode = N.frontFacing.select(
            mix(N.materialColor.rgb, ink.rgb, ink.a),
            vec3(0.027, 0.036, 0.043)
        );
    } else if (data.rafaleBelly) {
        mat.colorNode = mix(
            N.materialColor.rgb,
            texture(data.rafaleBelly, uv(1)).rgb,
            smoothstep(0.26, 0.36, uv().y.sub(0.5).abs())
        );
    }
}
/**
 * Three r184 clears attributes on geometry disposal, but a long-lived shared
 * material still retains the RenderObject (mesh, geometry and vertex buffers)
 * through its dispose listener. Release that draw record when its geometry
 * is evicted. Bind once per record, including shadow passes, never per frame.
 * This adapter is local to the flight renderer. Recheck on Three upgrades.
 * @param {any} renderer
 */
export function releaseEvictedDraws(renderer) {
    const records = renderer._objects;
    if (!records?.createRenderObject) return;
    const create = records.createRenderObject.bind(records);
    records.createRenderObject = (/** @type {any[]} */ ...args) => {
        const record = create(...args);
        const { geometry, object, onDispose } = record;
        const instances = object.isInstancedMesh ? object : null;
        const attributes = records.geometries.attributes;
        const release = () => {
            if (record.geometry !== geometry) return;
            // Three frees the attributes of the first pass only. A shadow
            // pass can omit facade colours, windows and fade buffers.
            for (const attr of Object.values(geometry.attributes))
                attributes.delete(attr);
            if (instances) releaseInstances();
            else record.dispose();
        };
        const releaseInstances = () => {
            // Pooled trees and roof fittings reuse the base geometry.
            // Only the buffers owned by this batch leave with the mesh.
            for (const attr of record.attributes ?? [])
                if (
                    attr.array === object.instanceColor?.array ||
                    attr.array === object.instanceMatrix.array
                )
                    attributes.delete(attr);
            record.dispose();
        };
        // Three clears record.attributes in onGeometryDispose. Release the
        // per-instance bindings while their attribute wrappers are available.
        if (instances)
            geometry.removeEventListener('dispose', record.onGeometryDispose);
        geometry.addEventListener('dispose', release);
        if (instances)
            geometry.addEventListener('dispose', record.onGeometryDispose);
        instances?.addEventListener('dispose', releaseInstances);
        record.onDispose = () => {
            geometry.removeEventListener('dispose', release);
            instances?.removeEventListener('dispose', releaseInstances);
            // Textures track their consumers in a strong Set. Removing the
            // backend binding alone leaves the old tile's uniforms reachable.
            for (const group of record._bindings ?? []) {
                if (group.bindings[0]?.groupNode.shared) continue;
                for (const binding of group.bindings) {
                    if (!binding.isSampledTexture) continue;
                    const textures = records.bindings.textures;
                    if (textures.has(binding.texture))
                        textures.get(binding.texture).bindGroups?.delete(group);
                }
            }
            onDispose.call(record);
        };
        return record;
    };
}

// Each distinct mask graph makes Three rebuild the WebGPU shader. Share
// coverage across panels and aircraft, but read the current rig's fade at draw time.
/** @param {any} amount */
function detailMasks(amount) {
    const grain = N.fract(
        N.screenCoordinate.xy
            .dot(vec2(0.06711056, 0.00583715))
            .fract()
            .mul(52.9829)
    );
    return {
        far: grain.greaterThanEqual(amount),
        near: grain.lessThan(amount)
    };
}

/** @param {any} renderer */
export function installFlightNodes(renderer) {
    installViewPrecision(renderer);
    const raisedReceivers = new WeakSet();
    releaseEvictedDraws(renderer);
    const aircraft = aircraftWarmup(renderer);
    /** @type {import('three').Camera | undefined} */
    let mainCamera;
    const flyingMasks = detailMasks(
        N.materialReference('userData.aircraftFade.change.value', 'float')
    );
    const parkedMasks = detailMasks(
        N.varying(attribute('aircraftDetail', 'float'))
    );
    const shipMasks = detailMasks(N.varying(attribute('shipDetail', 'float')));
    // Surface overlays share a shader in both the main and shoreline passes.
    // The streamer still controls each material's range and arrival opacity.
    const roadOpacity = N.materialOpacity.mul(
        roadFade(N.materialReference('userData.roadBlend.range.value', 'float'))
    );
    // Keep the solid part of a painted digit unchanged while lifting the
    // coverage of narrow strokes that share a pixel with the fin.
    const ink = N.materialColor.a;
    const paintedMarking = vec4(
        N.materialColor.rgb,
        ink.mul(oneMinus(ink).add(1))
    );
    const skyline = skylineLighting();
    const contacts = buildingContacts();
    const contactOffset = windowXZ(contacts.origin);
    const offset = uniform(new GPU.Vector3()),
        eye = uniform(new GPU.Vector3());
    const ramp = uniform(0.57);
    const materials = new WeakMap();
    // Reflected terrain cannot sample its own render target. Cache that
    // pass separately while keeping the same rolling geometry and albedo.
    const reflectedTerrain = new WeakMap();
    const prepared = new WeakSet();
    // Adjacent street cells share the same pack-wide vertex attributes.
    // Avoid widening and uploading the entire pack once per visible cell.
    const widened = new WeakMap();
    // This callback runs for every draw, including shadow passes.
    const draw = (
        /** @type {any} */ object,
        /** @type {any} */ scene,
        /** @type {any} */ camera,
        /** @type {any} */ geometry,
        /** @type {any} */ source,
        /** @type {any} */ group,
        /** @type {any} */ lights,
        /** @type {any} */ clipping,
        /** @type {any} */ pass
    ) => {
        if (
            aircraft.armed &&
            camera === mainCamera &&
            !scene.overrideMaterial
        ) {
            aircraft.run((mesh) =>
                draw(
                    mesh,
                    scene,
                    camera,
                    mesh.geometry,
                    mesh.material,
                    null,
                    lights,
                    clipping,
                    null
                )
            );
        }
        const warmup = camera.userData.shoreWarmup;
        if (warmup && warmup.remaining <= 0) {
            warmup.deferred = true;
            return;
        }
        // Include sub-millisecond setup, which adds up across scenery batches.
        // Charge each object only once so repeated draws cannot block progress.
        const firstDraw = warmup && !warmup.charged.has(object);
        const start = firstDraw ? performance.now() : 0;
        if (!prepared.has(geometry)) {
            prepared.add(geometry);
            // WebGPU requires four-byte vertex strides. Widen compact RGB and XYZ data once.
            for (const name of Object.keys(geometry.attributes)) {
                const a = geometry.attributes[name];
                if (a.itemSize === 3 && a.array.BYTES_PER_ELEMENT < 4) {
                    const shared = widened.get(a);
                    if (shared && shared.version === a.version) {
                        geometry.setAttribute(name, shared.attribute);
                        continue;
                    }
                    const padded = new Float32Array(a.count * 3);
                    for (let i = 0; i < a.count; i++) {
                        padded[i * 3] = a.getX(i);
                        padded[i * 3 + 1] = a.getY(i);
                        padded[i * 3 + 2] = a.getZ(i);
                    }
                    const converted = new GPU.BufferAttribute(padded, 3);
                    geometry.setAttribute(name, converted);
                    widened.set(a, {
                        version: a.version,
                        attribute: converted
                    });
                }
            }
        }
        const data = source.userData;
        if (
            (source.map || source.alphaMap) &&
            !geometry.attributes.uv &&
            geometry.attributes.position
        ) {
            // A few monochrome detail meshes reuse a painted material without a UV channel.
            geometry.setAttribute(
                'uv',
                new GPU.Float32BufferAttribute(
                    new Float32Array(2 * geometry.attributes.position.count),
                    2
                )
            );
        }
        if (
            !source.isNodeMaterial &&
            (source.isShaderMaterial ||
                data.oceanSky ||
                data.paintedMarking ||
                data.aircraftFade ||
                data.shipDetail ||
                data.roadBlend ||
                data.edgeCells ||
                data.water ||
                data.cloudAge ||
                data.patrouilleBadge ||
                data.rafaleBelly ||
                data.metric ||
                data.fine ||
                data.ground ||
                data.townNightIntensity ||
                data.regionDetailRange ||
                geometry.attributes.trafficFade ||
                data.treeRange ||
                data.foliage ||
                data.rural)
        ) {
            const mirror = data.ocean && camera.userData.shorePass;
            const cache = mirror ? reflectedTerrain : materials;
            let entry = cache.get(source);
            if (
                !entry ||
                entry.fine !== data.fine?.fineGroundAtlas.value ||
                entry.close !== data.close?.closeGroundAtlas.value
            ) {
                const m = source.isShaderMaterial
                    ? effects(source)
                    : renderer.library.fromMaterial(source);
                // Three copies enumerable properties, including the original's
                // dispose listeners. A replaced node must not dispose itself.
                if (!source.isShaderMaterial) delete m._listeners;
                if (data.shipDetail) {
                    const coverage = data.shipDetail.inverse
                        ? shipMasks.far
                        : shipMasks.near;
                    // The mirror views the ship from below the waterline.
                    m.maskNode = coverage.and(
                        positionGeometry.y.greaterThan(-0.15)
                    );
                }
                if (data.aircraftFade) {
                    const { far, change } = data.aircraftFade;
                    const masks = change ? flyingMasks : parkedMasks;
                    m.maskNode = far ? masks.far : masks.near;
                }
                if (data.oceanSky)
                    oceanHorizon(m, N.materialColor.rgb, data.oceanSky);
                if (data.paintedMarking) m.colorNode = paintedMarking;
                if (data.cloudAge) machVapor(m, data);
                if (data.patrouilleBadge || data.rafaleBelly) livery(m, data);
                if (data.roadBlend?.ground) roadDetail(m, data.roadBlend);
                else if (data.roadBlend) m.opacityNode = roadOpacity;
                if (data.edgeCells) farCity(m, data, skyline);
                if (data.water) river(m, data.water);
                if (data.foliage) {
                    const dist = N.positionView.length();
                    const canopy = N.mx_noise_float(positionWorld.mul(1.1)).mul(
                        0.39
                    );
                    const small = N.mx_noise_float(positionWorld.mul(4.2))
                        .mul(0.23)
                        .mul(oneMinus(smoothstep(42, 160, dist)));
                    m.colorNode = N.materialColor.rgb.mul(
                        float(1).add(
                            canopy
                                .add(small)
                                .mul(oneMinus(smoothstep(165, 490, dist)))
                        )
                    );
                }
                if (data.metric || data.fine || data.ground || data.rural) {
                    terrain(m, data);
                    if (data.relief) {
                        const { map, span, eye } = data.relief;
                        const at = uv();
                        const range = vec2(at.x, oneMinus(at.y))
                            .mul(uniform(span))
                            .sub(uniform(eye))
                            .length();
                        const blend = smoothstep(
                            RELIEF_START,
                            RELIEF_END,
                            range
                        );
                        m.positionNode = vec3(
                            positionLocal.x,
                            mix(
                                positionLocal.y,
                                attribute('reliefHeight', 'float'),
                                blend
                            ),
                            positionLocal.z
                        );
                        m.colorNode = mix(
                            m.colorNode,
                            texture(map, at).rgb,
                            smoothstep(
                                RELIEF_START,
                                RELIEF_END,
                                fromEye.xz.length()
                            )
                        );
                    }
                    if (data.ocean && !mirror)
                        oceanSurface(m, data.ocean, waterMirrors);
                    const coord = contactOffset
                        .div(contacts.map.image.width)
                        .add(0.5);
                    const contact = texture(contacts.map, coord).r;
                    m.colorNode = m.colorNode.mul(
                        oneMinus(contact.mul(contactFade()).mul(0.43))
                    );
                }
                if (
                    data.roadBlend?.ground ||
                    (data.buildingClock && !data.blockRange)
                ) {
                    // Bias only upward-facing receivers. Silhouettes and geometry stay fixed.
                    raisedReceivers.add(m);
                }
                if (
                    data.townNightIntensity &&
                    geometry.attributes.buildingWindow
                ) {
                    buildings(m, data);
                    if (data.buildingClock) {
                        const base = oneMinus(
                            smoothstep(
                                -0.4,
                                4.6,
                                attribute('buildingWindow', 'vec3').y
                            )
                        );
                        const wall = oneMinus(
                            smoothstep(0.35, 0.68, normalWorld.y.abs())
                        );
                        m.colorNode = m.colorNode.mul(
                            oneMinus(
                                base.mul(wall).mul(contactFade()).mul(0.23)
                            )
                        );
                    }
                }
                if (data.regionDetailRange) regionFade(m, data, geometry);
                if (geometry.attributes.trafficFade)
                    m.opacityNode = attribute('trafficFade', 'float');
                if (data.treeRange) {
                    const r = live(data.treeRange);
                    const d = N.positionView.length();
                    m.maskNode = oneMinus(
                        smoothstep(r.mul(0.82), r, d)
                    ).greaterThan(
                        N.fract(
                            N.screenCoordinate.xy
                                .dot(vec2(0.06711, 0.005837))
                                .fract()
                                .mul(52.9829)
                        )
                    );
                }
                if (entry) entry.material.dispose();
                else {
                    const original = source;
                    original.addEventListener('dispose', () =>
                        cache.get(original)?.material.dispose()
                    );
                }
                entry = {
                    material: m,
                    fine: data.fine?.fineGroundAtlas.value,
                    close: data.close?.closeGroundAtlas.value
                };
                cache.set(source, entry);
            }
            if (data.roadBlend && !data.roadBlend.ground) {
                // Ground quality changes can swap grain and enable bump mapping.
                const m = entry.material;
                if (m.map !== source.map || m.bumpMap !== source.bumpMap) {
                    m.map = source.map;
                    m.bumpMap = source.bumpMap;
                    m.needsUpdate = true;
                }
                m.bumpScale = source.bumpScale;
            }
            if (
                data.roadBlend ||
                data.edgeCells ||
                data.water ||
                data.cloudAge
            ) {
                entry.material.opacity = source.opacity;
                entry.material.depthWrite = source.depthWrite;
            }
            source = entry.material;
        }
        renderer.renderObject(
            object,
            scene,
            camera,
            geometry,
            source,
            group,
            lights,
            clipping,
            pass
        );
        if (firstDraw) {
            warmup.charged.add(object);
            warmup.remaining -= performance.now() - start;
        }
    };
    renderer.setRenderObjectFunction(draw);
    return {
        contacts,
        aircraft,
        /** @param {any} scene */
        installFog(scene) {
            const distance = N.positionView.length();
            const density = N.reference('density', 'float', scene.fog);
            const haze = oneMinus(N.exp(distance.mul(density).pow(2).negate()));
            scene.fogNode = N.fog(
                N.reference('color', 'color', scene.fog),
                mix(haze, 1, smoothstep(FADE_START, FADE_END, distance))
            );
        },
        /** @param {any} light @param {import('three').Camera} camera */
        attach(light, camera) {
            mainCamera = camera;
            eye.value = camera.position;
            light.shadow.shadowNode = sunShadow(light, raisedReceivers, offset);
            light.shadow.filterNode = (/** @type {any} */ input) => {
                // Fade the last PCF samples inside the light frustum on all six faces.
                const d = input.shadowCoord.sub(0.5).abs().mul(2);
                const edge = N.max(N.max(d.x, d.y), d.z.mul(1.75).sub(0.75));
                return mix(
                    N.PCFShadowFilter(input),
                    1,
                    smoothstep(ramp, 0.991, edge)
                );
            };
        },
        updateSkyline: skyline.update,
        /** @param {import('three').Vector3} sun @param {number} texel @param {number} radius */
        update(sun, texel, radius) {
            ramp.value =
                0.57 + 0.21 * (1 - GPU.MathUtils.smoothstep(texel, 0.32, 1.52));
            const slope = Math.hypot(sun.x, sun.z) / sun.y;
            const bias = Math.min(
                3,
                texel *
                    Math.max(
                        0.1,
                        (radius + 0.68) * slope - 0.65 * Math.hypot(1, slope)
                    )
            );
            offset.value.copy(sun).normalize().multiplyScalar(bias);
        },
        // Three uses the original material for shadow draws. Use the flight
        // eye here so the light camera cannot choose another district LOD.
        /** @param {import('three').Mesh} mesh @param {import('../scenery/geography.js').GeoFeature[]} features */
        register(mesh, features) {
            const material = /** @type {any} */ (mesh.material);
            const data = material.userData;
            if (!material.maskShadowNode) {
                const branch = { maskNode: undefined };
                regionFade(branch, data, mesh.geometry, eye);
                material.maskShadowNode = branch.maskNode;
                material.needsUpdate = true;
            }
            contacts.register(
                mesh,
                features,
                data.districtPixels
                    ? DISTRICT_ARRIVAL_SECONDS
                    : BUILDING_ARRIVAL_SECONDS
            );
        }
    };
}

function contactFade() {
    return oneMinus(smoothstep(165, 325, N.positionView.length()));
}

/** @param {any} xz @param {any} data */
function districtUV(xz, data) {
    return N.floor(xz.div(DISTRICT))
        .sub(live(data.districtOrigin))
        .add(0.5)
        .div(MASK_SIZE);
}

// Match the Lambert districts without adding lights or shadow sampling to
// every skyline fragment. Only the sun bearing varies relative to the viewer.
function skylineLighting() {
    const roof = uniform(new GPU.Color()),
        fill = uniform(new GPU.Color()),
        direct = uniform(new GPU.Color()),
        bearing = uniform(new GPU.Vector2());
    return {
        roof,
        fill,
        direct,
        bearing,
        /** @param {import('three').Vector3} offset
         * @param {import('three').DirectionalLight} sun
         * @param {import('three').HemisphereLight} sky */
        update(offset, sun, sky) {
            const power = sun.intensity / (Math.PI * offset.length());
            const ambient = sky.intensity / Math.PI;
            const horizontal = bearing.value.set(offset.x, offset.z).length();
            bearing.value.normalize();
            fill.value
                .copy(sky.color)
                .add(sky.groundColor)
                .multiplyScalar(ambient * 0.5);
            roof.value
                .copy(sky.color)
                .multiplyScalar(ambient)
                .add(
                    direct.value
                        .copy(sun.color)
                        .multiplyScalar(power * Math.max(0, offset.y))
                );
            direct.value.copy(sun.color).multiplyScalar(power * horizontal);
        }
    };
}

/** @param {any} m @param {any} data @param {ReturnType<typeof skylineLighting>} light */
function farCity(m, data, light) {
    const code = N.round(attribute('edgeCode', 'vec4').mul(65535));
    const offset = N.modelWorldMatrix.element(3).xyz;
    const localXZ = code.xy.div(HORIZONTAL_SCALE);
    const xz = localXZ.add(offset.xz),
        base = code.z.div(HEIGHT_SCALE);
    const w = N.floor(code.w.div(256)),
        h = code.w.sub(w.mul(256));
    const toEye = cameraPosition.xz.sub(xz);
    const dir = toEye.div(N.max(0.001, toEye.length()));
    const local = positionGeometry;
    const p = localXZ
        .add(dir.mul(local.z.mul(w)))
        .add(vec2(dir.y, dir.x.negate()).mul(local.x.mul(w)));
    const y = base.add(mix(float(-3), h, local.y));
    const dist = vec3(
        toEye.x,
        cameraPosition.y.sub(offset.y.add(base)),
        toEye.y
    ).length();
    const available = texture(data.edgeCells, districtUV(xz, data)).level(0).rg;
    const range = live(data.edgeReach);
    const handoff = oneMinus(smoothstep(range.mul(31 / 60), range, dist)).mul(
        available.r
    );
    const reach = oneMinus(smoothstep(range.mul(0.9), range.add(5800), dist));
    // Two RGB565 colours, sampled from the same material as the full mesh.
    const tint = N.round(attribute('edgeTint', 'vec2').mul(65535));
    /** @param {any} v */
    function unpack(v) {
        const r = N.floor(v.div(2048)),
            rg = N.floor(v.div(32));
        return vec3(
            r.div(31),
            rg.sub(r.mul(64)).div(63),
            v.sub(rg.mul(32)).div(31)
        );
    }
    // One camera-facing quad stands in for several differently oriented
    // walls. Approximate their projected-area-weighted diffuse response at
    // opposite, side and frontal light (0, 1/4 and pi/4 respectively).
    const t = dir.dot(light.bearing);
    const diffuse = t
        .mul(t.mul(Math.PI / 8 - 0.25).add(Math.PI / 8))
        .add(0.25)
        .max(0);
    const wallLight = light.fill.add(light.direct.mul(diffuse));
    const roof = N.varying(unpack(tint.x).mul(light.roof)),
        wall = N.varying(
            unpack(tint.y)
                .mul(wallLight)
                .mul(mix(float(data.edgeShade), 1, local.y))
        );
    const stipple = N.fract(
        N.screenCoordinate.xy
            .dot(vec2(0.06711056, 0.00583715))
            .fract()
            .mul(52.9829)
    );
    m.positionNode = vec3(p.x, y, p.y);
    m.colorNode = mix(wall, roof, smoothstep(0.98, 1, positionGeometry.y));
    m.maskNode = stipple
        .greaterThanEqual(N.varying(handoff))
        .and(stipple.lessThan(N.varying(reach.mul(available.g))));
}
