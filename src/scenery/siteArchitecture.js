import * as THREE from 'three';
import { Batch } from './parisArchitecture.js';
import { inFeature } from './geography.js';

export const limestone = 0xe3d3b6,
    marble = 0xf0e9d8,
    clay = 0xb87557,
    slate = 0x697381,
    glass = 0x355266,
    lead = 0x727d84,
    gold = 0xffcb43,
    tile = 0x157c89,
    shade = 0x26323b,
    gravel = 0xc6b498,
    sandstone = 0xc28b6e;
export const sides = [-1, 1],
    tau = 2 * Math.PI;
/** @typedef {import('./regionalSites.js').Site} Site */
/** @typedef {import('./geography.js').GeoFeature} Feature */

// Local construction coordinates, with the same transform for the renderer,
// planted approaches, source footprints and permanent collision volumes.
export class SiteModel {
    body = new Batch();
    fine = new Batch();
    /** @type {((x:number,z:number,y:number)=>boolean)[]} */
    tests = [];
    /** @param {Site} site @param {(x:number,z:number)=>number} height @param {Map<string,Feature>} features */
    constructor(site, height, features) {
        this.site = site;
        this.sources = site.ids
            .map((id) => features.get(id))
            .filter((f) => !!f);
        this.c = Math.cos(site.angle);
        this.s = Math.sin(site.angle);
        this.height = height;
        this.y = height(site.x, site.z);
    }
    ground(x = 0, z = 0) {
        return (
            this.height(
                this.site.x + x * this.c - z * this.s,
                this.site.z + x * this.s + z * this.c
            ) - this.y
        );
    }
    contains(x = 0, z = 0, y = 0) {
        const dx = x - this.site.x,
            dz = z - this.site.z;
        if (
            Math.abs(dx) + Math.abs(dz) >
            this.site.width + this.site.depth + 80
        )
            return false;
        const u = dx * this.c + dz * this.s,
            v = dz * this.c - dx * this.s;
        return this.tests.some((test) => test(u, v, y - this.y));
    }
    // A foundation descends through the local DEM. Elevated spans instead
    // have an explicit lower surface. Roof ornaments are visual only.
    block(
        x = 0,
        z = 0,
        w = 1,
        d = 1,
        top = 1,
        color = limestone,
        bottom = -12,
        tw = w,
        td = d
    ) {
        const b = this.body;
        b.block({ x, z, w, d, angle: 0 }, bottom, top - bottom, color, tw, td);
        if (bottom > 0)
            b.quad(
                [x - w / 2, bottom, z - d / 2],
                [x + w / 2, bottom, z - d / 2],
                [x + w / 2, bottom, z + d / 2],
                [x - w / 2, bottom, z + d / 2],
                shade
            );
        this.tests.push((u, v, y) => {
            if (y > top || y < bottom) return false;
            const t = (y - bottom) / (top - bottom);
            return (
                2 * Math.abs(u - x) <= w + t * (tw - w) &&
                2 * Math.abs(v - z) <= d + t * (td - d)
            );
        });
    }
    drum(x = 0, z = 0, r = 1, h = 1, color = limestone, y = -8, n = 28) {
        this.body.column(x, y, z, r, h - y, color, n);
        this.tests.push(
            (u, v, t) =>
                t >= y && t <= h && (u - x) ** 2 + (v - z) ** 2 <= r * r
        );
    }
    dome(x = 0, z = 0, y = 0, r = 6, h = 9, color = gold) {
        const b = this.body;
        b.revolve(
            x,
            z,
            [
                [r * 0.83, y],
                [r * 0.98, y + h * 0.24],
                [r, y + h * 0.42],
                [r * 0.9, y + h * 0.62],
                [r * 0.66, y + h * 0.78],
                [r * 0.32, y + h * 0.9],
                [0.16, y + h]
            ],
            color,
            36
        );
        this.tests.push(
            (u, v, t) =>
                t >= y &&
                t <= y + h &&
                ((u - x) ** 2 + (v - z) ** 2) / (r * r) +
                    ((t - y - h * 0.38) / (h * 0.65)) ** 2 <=
                    1
        );
        this.fine.column(x, y + h - 0.2, z, 0.13, 1.8, gold);
        this.fine.revolve(
            x,
            z,
            [
                [0, y + h + 0.6],
                [0.42, y + h + 0.95],
                [0, y + h + 1.5]
            ],
            gold,
            10
        );
    }
    // A row of pane recesses follows a wall, including curved courts.
    facade(
        x = 0,
        z = 0,
        len = 10,
        a = 0,
        base = 0,
        h = 10,
        spacing = 4,
        trim = limestone
    ) {
        const n = Math.floor(len / spacing);
        if (!n) return;
        const b = this.fine,
            c = Math.cos(a),
            s = Math.sin(a);
        const floors = Math.max(1, Math.floor(h / 3.9));
        for (let j = 0; j < floors; j++) {
            const floor = h / floors,
                y = base + (j + 0.21) * floor;
            for (let i = 0; i < n; i++) {
                const k = len * ((i + 0.5) / n - 0.5),
                    u = x + c * k,
                    v = z + s * k;
                const p = {
                    x: u,
                    z: v,
                    w: Math.min(2.15, (len / n) * 0.5),
                    d: 0.27,
                    angle: a
                };
                b.block(p, y, Math.min(3.2, floor * 0.55), glass);
                b.block({ ...p, w: p.w + 0.42, d: 0.48 }, y - 0.19, 0.2, trim);
                b.block(
                    { ...p, w: 0.11, d: 0.32 },
                    y,
                    Math.min(3.2, floor * 0.55),
                    trim
                );
            }
        }
    }
    house(
        x = 0,
        z = 0,
        w = 10,
        d = 8,
        h = 8,
        rise = 4,
        color = limestone,
        roof = slate,
        base = -9
    ) {
        this.block(x, z, w, d, h, color, base);
        const b = this.body;
        b.box(x, h - 0.41, z, w + 0.62, 0.51, d + 0.62, marble);
        if (rise > 3 && w > 17) {
            for (let j = -1; j <= 1; j++)
                for (const s of sides) {
                    const u = x + j * w * 0.26,
                        v = z + s * d * 0.38;
                    this.fine.box(
                        u,
                        h + 0.2,
                        v,
                        1.8,
                        rise * 0.55,
                        1.55,
                        limestone
                    );
                    this.fine.box(
                        u,
                        h + 0.22,
                        v + s * 0.8,
                        1.12,
                        rise * 0.43,
                        0.18,
                        glass
                    );
                    this.fine.box(
                        u,
                        h + 0.2 + rise * 0.55,
                        v,
                        2.1,
                        0.31,
                        1.8,
                        lead
                    );
                }
        }
        if (rise)
            this.block(
                x,
                z,
                w + 0.5,
                d + 0.5,
                h + rise,
                roof,
                h + 0.1,
                Math.max(0.24, w - 1.24 * rise),
                0.24
            );
        for (const s of sides) {
            this.facade(
                x,
                z + (s * d) / 2,
                w,
                0,
                Math.max(0, base),
                h - Math.max(0, base)
            );
            this.facade(
                x + (s * w) / 2,
                z,
                d,
                Math.PI / 2,
                Math.max(0, base),
                h - Math.max(0, base)
            );
        }
    }
    // Extrude the surveyed boundary and each interior ring. Bands on the
    // original edges give complex courtyards eaves without bridging them.
    shell(h = 10, wall = limestone, roof = slate, rise = 3) {
        const b = this.body;
        for (const f of this.sources) {
            const rings = [f.points, ...f.holes].map((r) =>
                r.slice(0, -1).map(([x, z]) => {
                    x -= this.site.x;
                    z -= this.site.z;
                    return new THREE.Vector2(
                        x * this.c + z * this.s,
                        z * this.c - x * this.s
                    );
                })
            );
            const triangles = THREE.ShapeUtils.triangulateShape(
                    rings[0],
                    rings.slice(1)
                ),
                points = rings.flat().map((p) => [p.x, h + rise, p.y]);
            for (const [a, i, j] of triangles)
                b.triangle(points[a], points[i], points[j], roof);
            for (const ring of rings)
                for (let i = 0; i < ring.length; i++) {
                    const { x, y: z } = ring[i],
                        { x: u, y: v } = ring[(i + 1) % ring.length],
                        w = Math.hypot(u - x, v - z);
                    if (w < 0.05) continue;
                    const angle = Math.atan2(v - z, u - x),
                        p = {
                            x: (x + u) / 2,
                            z: (v + z) / 2,
                            w,
                            d: 0.6,
                            angle
                        };
                    b.quad(
                        [x, -14, z],
                        [u, -14, v],
                        [u, h, v],
                        [x, h, z],
                        wall
                    );
                    b.quad(
                        [x, h, z],
                        [u, h, v],
                        [u, h + rise, v],
                        [x, h + rise, z],
                        roof
                    );
                    b.block(p, h - 0.32, 0.45, marble);
                    if (rise > 1)
                        b.block({ ...p, d: 1.55 }, h, rise, roof, w, 0.05);
                    this.facade(p.x, p.z, w, angle, 0, h, 4.25);
                    if (rise > 2 && w > 9) {
                        for (let j = 3; j < w - 2; j += 6) {
                            const u = x + j * Math.cos(angle),
                                v = z + j * Math.sin(angle);
                            this.fine.block(
                                { x: u, z: v, w: 1.75, d: 1.84, angle },
                                h + 0.45,
                                rise * 0.63,
                                limestone
                            );
                            this.fine.block(
                                { x: u, z: v, w: 1.06, d: 1.95, angle },
                                h + 0.62,
                                rise * 0.48,
                                glass
                            );
                            this.fine.block(
                                { x: u, z: v, w: 2.1, d: 2.05, angle },
                                h + 0.45 + rise * 0.63,
                                0.83,
                                lead,
                                0.12,
                                1.83
                            );
                        }
                    }
                }
            const { site, c, s } = this;
            this.tests.push(
                (x, z, y) =>
                    y < h + rise &&
                    inFeature(site.x + c * x - s * z, site.z + s * x + c * z, f)
            );
        }
    }
    // Arch with a real soffit, drawn in the x/y plane at a given depth.
    arch(x = 0, z = 0, y = 0, r = 4, d = 2, color = limestone) {
        const b = this.body;
        for (let i = 0; i < 18; i++) {
            const edge = (j = 0, k = 0) => [
                x + r * Math.cos((j * Math.PI) / 18),
                y + r * Math.sin((j * Math.PI) / 18),
                z + (k * d) / 2
            ];
            const a = edge(i, -1),
                q = edge(i + 1, -1),
                u = edge(i, 1),
                v = edge(i + 1, 1);
            b.quad(a, q, v, u, color);
            for (const [p, t] of [
                [a, q],
                [v, u]
            ])
                b.quad(
                    p,
                    t,
                    [t[0], y + r + 0.25, t[2]],
                    [p[0], y + r + 0.25, p[2]],
                    color
                );
        }
        this.tests.push(
            (u, v, t) =>
                Math.abs(v - z) < d / 2 &&
                Math.abs(u - x) <= r &&
                t >= y &&
                t <= y + r + 0.25 &&
                (u - x) ** 2 + (t - y) ** 2 >= r * r
        );
    }
    tree(x = 0, z = 0, h = 8, narrow = false) {
        const y = this.ground(x, z),
            r = h * (narrow ? 0.135 : 0.32);
        this.fine.column(x, y - 0.4, z, 0.18, h * 0.42, 0x64513c, 5);
        this.fine.revolve(
            x,
            z,
            [
                [0.2, y + h * 0.21],
                [r, y + h * 0.39],
                [r * 0.91, y + h * 0.73],
                [r * 0.5, y + h * 0.93],
                [0, y + h]
            ],
            narrow ? 0x305844 : 0x55713a,
            8
        );
    }
    // Small sections follow the slope independently, with skirts below grade.
    paving(x = 0, z = 0, w = 1, d = 1, color = gravel, lift = 0.14) {
        const nx = Math.ceil(w / 8),
            nz = Math.ceil(d / 8);
        for (let i = 0; i < nx; i++)
            for (let j = 0; j < nz; j++) {
                const u = x + w * ((i + 0.5) / nx - 0.5),
                    v = z + d * ((j + 0.5) / nz - 0.5);
                this.body.box(
                    u,
                    this.ground(u, v) + lift - 2,
                    v,
                    w / nx,
                    2,
                    d / nz,
                    color
                );
            }
    }
    pool(x = 0, z = 0, w = 6, d = 14, y = this.ground(x, z)) {
        this.body.box(x, y - 2, z, w + 1.35, 2.38, d + 1.35, limestone);
        this.body.box(x, y + 0.38, z, w, 0.08, d, 0x388590);
        this.fine.revolve(
            x,
            z,
            [
                [0.48, y + 0.46],
                [0.28, y + 1.1],
                [0.08, y + 2.6],
                [0, y + 2.75]
            ],
            0xb5dde2,
            8
        );
    }
}
