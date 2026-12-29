// Offline assembly for the three flat, static player exports. Keep animation
// bindings, textured materials and the hand-painted insignia in the source GLBs.
import { readFileSync, writeFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import { argv } from 'node:process';
import { join } from 'node:path';
import { BufferGeometry, Float32BufferAttribute, Color } from 'three';

function read(path) {
    const file = readFileSync(path),
        end = 20 + file.readUInt32LE(12);
    const doc = JSON.parse(file.subarray(20, end));
    for (const view of doc.bufferViews) {
        const start = end + 8 + (view.byteOffset || 0);
        view.data = file.subarray(start, start + view.byteLength);
    }
    return doc;
}

// Copy only referenced meshes and buffers. Keep the original local transforms.
function assemble(base, pilot) {
    const out = {
        ...base,
        nodes: [],
        meshes: [],
        accessors: [],
        bufferViews: [],
        scenes: [{ ...base.scenes[0], nodes: [] }]
    };
    for (const src of [base, pilot]) {
        const mats = src === pilot ? out.materials.length : 0;
        const copies = new Map();
        function copy(array, i, fn) {
            const obj = src[array][i];
            if (!copies.has(obj)) copies.set(obj, out[array].push(fn(obj)) - 1);
            return copies.get(obj);
        }
        const view = (i) => copy('bufferViews', i, (v) => v);
        const accessor = (i) =>
            copy('accessors', i, (a) => ({
                ...a,
                bufferView: view(a.bufferView)
            }));
        if (src === base)
            out.images = base.images.map((i) => ({
                ...i,
                bufferView: view(i.bufferView)
            }));
        else {
            const s = out.samplers.length,
                t = out.textures.length,
                j = out.images.length;
            out.samplers.push(...(src.samplers || []));
            for (const image of src.images || [])
                out.images.push({
                    ...image,
                    bufferView: view(image.bufferView)
                });
            for (const tex of src.textures || [])
                out.textures.push({
                    sampler: tex.sampler + s,
                    source: tex.source + j
                });
            for (const mat of src.materials) {
                const color = mat.pbrMetallicRoughness.baseColorTexture;
                if (color) color.index += t;
                out.materials.push(mat);
            }
        }
        for (const i of src.scenes[0].nodes) {
            const node = src.nodes[i];
            if (node.children || node.mesh == null)
                throw Error('Expect a flat, static export');
            if (
                src === base &&
                /^(Glove|Harness|Headset|Helmet|Oxygen|Pilot|Sun visor|Upper arm|Feather|Nozzle rib)/.test(
                    node.name
                )
            )
                continue;
            const mesh = copy('meshes', node.mesh, (m) => ({
                ...m,
                primitives: m.primitives.map((p) => ({
                    ...p,
                    material: p.material + mats,
                    indices: accessor(p.indices),
                    attributes: Object.fromEntries(
                        Object.entries(p.attributes).map(([k, a]) => [
                            k,
                            accessor(a)
                        ])
                    )
                }))
            }));
            out.scenes[0].nodes.push(out.nodes.push({ ...node, mesh }) - 1);
        }
    }
    return out;
}

function save(doc, path) {
    let offset = 0;
    const bin = [];
    for (const view of doc.bufferViews) {
        const { data } = view;
        view.byteOffset = offset;
        view.byteLength = data.length;
        delete view.data;
        const pad = -data.length & 3;
        bin.push(data, Buffer.alloc(pad));
        offset += data.length + pad;
    }
    doc.buffers = [{ byteLength: offset }];
    const json = Buffer.from(JSON.stringify(doc)),
        pad = -json.length & 3;
    const header = Buffer.alloc(20),
        chunk = Buffer.alloc(8);
    header.write('glTF');
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(28 + json.length + pad + offset, 8);
    header.writeUInt32LE(json.length + pad, 12);
    header.write('JSON', 16);
    chunk.writeUInt32LE(offset);
    chunk.write('BIN', 4);
    writeFileSync(
        path,
        Buffer.concat([header, json, Buffer.alloc(pad, 32), chunk, ...bin])
    );
}

// Build indexed strips with independent crease normals, one draw per finish.
function surface(doc, name, metallicFactor, roughnessFactor, build) {
    const xyz = [],
        rgba = [],
        indices = [];
    function strip(rows) {
        for (const [j, row] of rows.entries()) {
            for (const [i, [point, tint, gain = 1]] of row.entries()) {
                const k = xyz.length / 3;
                xyz.push(...point);
                const c = new Color(tint).multiplyScalar(gain);
                rgba.push(
                    ...c
                        .toArray()
                        .map((x) => Math.min(255, Math.round(255 * x))),
                    255
                );
                if (i && j) {
                    const a = k - row.length;
                    indices.push(a - 1, a, k, k, k - 1, a - 1);
                }
            }
        }
    }
    build(strip);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(xyz, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    g.computeBoundingBox();
    function add(array, type, componentType, extra = {}) {
        const bufferView =
            doc.bufferViews.push({
                buffer: 0,
                data: Buffer.from(array.buffer)
            }) - 1;
        return (
            doc.accessors.push({
                bufferView,
                type,
                componentType,
                count: type === 'SCALAR' ? array.length : xyz.length / 3,
                ...extra
            }) - 1
        );
    }
    const attributes = {
        POSITION: add(g.attributes.position.array, 'VEC3', 5126, {
            min: g.boundingBox.min.toArray(),
            max: g.boundingBox.max.toArray()
        }),
        NORMAL: add(g.attributes.normal.array, 'VEC3', 5126),
        COLOR_0: add(new Uint8Array(rgba), 'VEC4', 5121, { normalized: true })
    };
    const material =
        doc.materials.push({
            name,
            doubleSided: true,
            pbrMetallicRoughness: { metallicFactor, roughnessFactor }
        }) - 1;
    const mesh =
        doc.meshes.push({
            name,
            primitives: [
                {
                    material,
                    attributes,
                    indices: add(new Uint16Array(indices), 'SCALAR', 5123)
                }
            ]
        }) - 1;
    doc.scenes[0].nodes.push(
        doc.nodes.push({
            name,
            mesh,
            extras: {
                airframe: 'rafale',
                joint: name.startsWith('Canopy') ? 'Cockpit' : 'Body'
            }
        }) - 1
    );
}

const steps = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);
function engines(strip) {
    for (const z of [-0.72, 0.72]) {
        // Twenty petals per engine. Keep the original radius, pitch and exit
        // station. A folded lip turns into a dark, scalloped ceramic lining.
        for (let i = 0; i < 20; i++) {
            const phase = (i * 17 + (z > 0 ? 7 : 0)) % 11,
                gain = 0.83 + phase * 0.033;
            const pos = (u, x, r) => [
                x,
                1.46 + r * Math.cos(((i + u) * Math.PI) / 10),
                z + r * Math.sin(((i + u) * Math.PI) / 10)
            ];
            const blade = (rows, width) =>
                strip(
                    rows.map(([x, r, tint]) =>
                        width.map((u) => [
                            pos(u, x + 0.032 * Math.pow(2 * u, 8), r),
                            tint,
                            gain
                        ])
                    )
                );
            blade(
                [
                    [-5.957, 0.529, 0x64666a],
                    [-6.018, 0.528, 0x99938c],
                    [-6.09, 0.523, 0x807367],
                    [-6.24, 0.504, 0x685954],
                    [-6.35, 0.485, 0x48536a],
                    [-6.42, 0.473, 0x67636a],
                    [-6.47, 0.464, 0x454448],
                    [-6.487, 0.461, 0x9b9186],
                    [-6.49, 0.446, 0x6f6360],
                    [-6.46, 0.435, 0x28272a]
                ],
                [-0.493, -0.31, 0, 0.31, 0.493]
            );
            blade(
                [
                    [-6.032, 0.528, 0x655f59],
                    [-6.045, 0.539, 0xb4a99e],
                    [-6.351, 0.494, 0x776b66],
                    [-6.423, 0.476, 0x877970]
                ],
                [-0.076, -0.045, 0.045, 0.076]
            );
            strip(
                [
                    [-6.486, 0.443, 0x655d55],
                    [-6.427, 0.427, 0x373239],
                    [-6.27, 0.392, 0x49444a],
                    [-6.23, 0.371, 0x232127]
                ].map(([x, r, c]) =>
                    [-0.49, -0.41, 0.41, 0.49].map((u) => [
                        pos(u, x, r + (0.4 < Math.abs(u) ? 0.01 : 0)),
                        c,
                        gain
                    ])
                )
            );
            // The throat backplate sits at x = -6.2. Keep the flame socket clear.
            strip(
                [
                    [-6.242, 0.35, 0x343032],
                    [-6.25, 0.335, 0x554d49],
                    [-6.24, 0.325, 0x282531],
                    [-6.22, 0.13, 0x16171b]
                ].map(([x, r, c]) =>
                    [-0.5, 0, 0.5].map((u) => [pos(u, x, r), c])
                )
            );
        }
    }
}

function seal(doc, strip) {
    const node = doc.nodes.find((n) => n.name === 'Canopy');
    const a =
        doc.accessors[doc.meshes[node.mesh].primitives[0].attributes.POSITION];
    if (a.count !== 1275) throw Error('Unexpected canopy layout');
    const data = doc.bufferViews[a.bufferView].data;
    // Follow both sides of the actual 51 x 25 half-canopy. The line of
    // recessed fixings sits just above the original round sill.
    for (const side of [-1, 1]) {
        const edge = steps(50)
            .slice(3, -3)
            .map((_, k) => {
                const offset = (k + 3) * 25 * 12;
                return [
                    data.readFloatLE(offset),
                    data.readFloatLE(offset + 4),
                    side * Math.abs(data.readFloatLE(offset + 8))
                ];
            });
        strip(
            edge.map(([x, y, z]) =>
                [
                    [0.009, 0.019, 0x23282d],
                    [0.023, 0.022, 0x797d80],
                    [0.051, 0.019, 0x565960],
                    [0.057, 0.005, 0x161b22],
                    [0.061, -0.008, 0x23272b]
                ].map(([dy, dz, c]) => [[x, y + dy, z + side * dz], c])
            )
        );
        for (let k = 4; k < edge.length - 4; k += 2) {
            const [x, y, z] = edge[k];
            strip(
                [
                    [0.009, 0.021, 0x25282b],
                    [0.006, 0.024, 0xbab9b6],
                    [0.003, 0.024, 0x868887],
                    [0.0007, 0.023, 0x2d3135]
                ].map(([r, dz, c]) =>
                    steps(8).map((t) => [
                        [
                            x + r * Math.cos(2 * Math.PI * t),
                            y + 0.036 + r * Math.sin(2 * Math.PI * t),
                            z + side * dz
                        ],
                        c
                    ])
                )
            );
        }
    }
}

const [, , input, output, provencePaint] = argv;
for (const key of ['rafale', 'b-full', 'b-compact']) {
    const base = read(join(input, 'baseline', key + '.glb'));
    if (!base.nodes.some((n) => n.name === 'Feather'))
        throw Error('Use an unmodified Rafale export');
    for (const i of [0, 2, 6, 8]) {
        const img = base.images[i];
        base.bufferViews[img.bufferView].data = readFileSync(
            join(
                input,
                'paint',
                key + '-' + i + '.' + img.mimeType.split('/')[1]
            )
        );
    }
    // The hand-finished shoulder and fin maps postdate the unweathered exports.
    if (provencePaint && key !== 'rafale') {
        const source = read(join(provencePaint, key + '.glb'));
        for (const name of ['b-finLeft', 'b-fin', 'b-body-relief', 'b-body']) {
            const from = source.images.find((i) => i.name === name);
            const to = base.images.find((i) => i.name === name);
            if (!from || !to || from.mimeType !== to.mimeType)
                throw Error(`Incompatible ${name} map for ${key}`);
            base.bufferViews[to.bufferView].data =
                source.bufferViews[from.bufferView].data;
        }
    }
    const doc = assemble(
        base,
        read(
            join(input, key === 'rafale' ? 'pilot-paris.glb' : 'pilot-gulf.glb')
        )
    );
    // The old raised cockpit floor cut through the new crew's forearms.
    doc.nodes.find((n) => n.name === 'Tub').translation[1] = 1.81;
    const glass = doc.materials.find((m) => m.name === 'Solar glazing');
    glass.pbrMetallicRoughness.baseColorFactor = [0.046, 0.072, 0.077, 0.46];
    glass.pbrMetallicRoughness.metallicFactor = 0.22;
    glass.extensions.KHR_materials_clearcoat = {
        clearcoatFactor: 0.69,
        clearcoatRoughnessFactor: 0.13
    };
    surface(doc, 'Tempered petals', 0.68, 0.42, engines);
    surface(doc, 'Canopy seal', 0.38, 0.46, (strip) => seal(doc, strip));
    save(
        doc,
        join(output, key === 'rafale' ? '' : 'provence/rafale', key + '.glb')
    );
}
