import * as THREE from 'three';

// Artwork is drawn in aircraft coordinates. Wing and fin panels use orthographic
// UVs; the fuselage sheet wraps once around its longitudinal axis.
const chalk = '#f1f0e9',
    navy = '#193952',
    blue = '#1267a2',
    red = '#bc293c';
const seam = 'rgba(25,36,45,.32)';
/** @typedef {CanvasRenderingContext2D} Brush */
/** @param {Brush} c @param {number[][]} points @param {string} color */
function fill(c, points, color) {
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fillStyle = color;
    c.fill();
}
/** @param {Brush} c @param {number[][]} points @param {number} [width] @param {string} [color] */
function line(c, points, width = 0.018, color = seam) {
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
}
/** @param {Brush} c @param {number} x @param {number} y @param {number} r */
function roundel(c, x, y, r) {
    for (const [i, tint] of [
        '#dcb965',
        '#b32b37',
        chalk,
        '#21447e'
    ].entries()) {
        c.beginPath();
        c.arc(x, y, r * [1, 0.9, 0.61, 0.31][i], 0, Math.PI * 2);
        c.fillStyle = tint;
        c.fill();
    }
}
/** @param {Brush} c @param {number} x @param {number} y @param {string} text @param {number} size @param {number} flip @param {string} color */
function label(c, x, y, text, size, flip, color) {
    c.save();
    c.translate(x, y);
    c.scale((flip * size) / 100, -size / 100);
    c.fillStyle = color;
    c.font = 'bold 100px Arial';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, 0, 0);
    c.restore();
}
/** @param {Brush} c @param {boolean} alpha @param {boolean} underside */
function wings(c, alpha, underside) {
    c.fillStyle = alpha ? '#008ed1' : chalk;
    c.fillRect(-8, -6, 16, 12);
    for (const side of [-1, 1]) {
        c.save();
        c.scale(1, side);
        if (alpha) {
            if (underside) {
                c.save();
                c.translate(-0.9, 2.4);
                c.rotate(-1.05);
                label(
                    c,
                    0,
                    0,
                    side < 0 ? 'ARMÉE' : 'DE L’AIR',
                    0.39,
                    side,
                    chalk
                );
                c.restore();
            } else {
                // Three chordwise fields follow the sweep along the span.
                fill(
                    c,
                    [
                        [0.24, 0],
                        [-1.28, 4.7],
                        [-2.8, 4.7],
                        [-2.8, 0]
                    ],
                    '#faf9f2'
                );
                fill(
                    c,
                    [
                        [-1.02, 0],
                        [-1.55, 4.7],
                        [-2.8, 4.7],
                        [-2.8, 0]
                    ],
                    '#e71e43'
                );
            }
            line(c, [
                [-1.78, 0.65],
                [-1.37, 2.58],
                [-1.09, 4.52]
            ]);
            line(c, [
                [-0.02, 2.25],
                [-1.66, 2.25]
            ]);
        } else {
            const field = side < 0 ? blue : red,
                dark = side < 0 ? '#194d77' : '#772a3b';
            fill(
                c,
                [
                    [-8, 1.05],
                    [5, 0.25],
                    [2, 5.8],
                    [-8, 5.8]
                ],
                underside ? '#626976' : field
            );
            fill(
                c,
                [
                    [-5.92, 1.01],
                    [-3.4, 1.38],
                    [-2.65, 2.1],
                    [-0.1, 1.45],
                    [2, 0.75],
                    [0.56, 1.54],
                    [-2.58, 2.92],
                    [-3.64, 2.1],
                    [-5.8, 2.45]
                ],
                underside ? navy : dark
            );
            fill(
                c,
                [
                    [-5.65, 1.02],
                    [-3.65, 1.5],
                    [-2.6, 2.32],
                    [0.55, 1.35],
                    [1.25, 1.04],
                    [-2.56, 2.55],
                    [-3.8, 1.75],
                    [-5.74, 2.05]
                ],
                underside ? field : '#253844'
            );
            if (!underside) {
                line(
                    c,
                    [
                        [0.28, 1.86],
                        [-2.72, 3.19],
                        [-3.54, 4.52],
                        [-0.5, 2.77]
                    ],
                    0.103,
                    chalk
                );
                line(
                    c,
                    [
                        [-2.92, 3.54],
                        [-4.82, 3.16]
                    ],
                    0.075,
                    chalk
                );
            }
            line(
                c,
                [
                    [-4.98, 1.55],
                    [-4.15, 3.77],
                    [-4.07, 5.39]
                ],
                0.023
            );
            line(
                c,
                [
                    [0.93, 1.31],
                    [-3.87, 5.42]
                ],
                0.034
            );
            for (const z of [1.71, 2.93, 4.2])
                line(c, [
                    [-5.6 + 0.3 * z, z],
                    [-4.4 + 0.12 * z, z]
                ]);
            roundel(c, -3.96, 4.81, 0.2);
        }
        c.restore();
    }
}
/** @param {Brush} c @param {boolean} alpha @param {boolean} duct */
function skin(c, alpha, duct) {
    const pi = Math.PI;
    c.fillStyle = alpha ? '#087ab9' : chalk;
    c.fillRect(-8, -pi, 16, 2 * pi);
    for (const side of [-1, 1]) {
        c.save();
        c.scale(1, side);
        if (alpha) {
            fill(
                c,
                [
                    [-8, 2.1],
                    [-2, 1.7],
                    [1.6, 1.72],
                    [1.43, 2.05],
                    [6, 2.24],
                    [8, 2.36],
                    [8, 3.2],
                    [-8, 3.2]
                ],
                chalk
            );
            fill(
                c,
                [
                    [-8, 2.32],
                    [-2, 1.92],
                    [1.35, 1.91],
                    [1.18, 2.22],
                    [6, 2.46],
                    [8, 2.47],
                    [8, 3.2],
                    [-8, 3.2]
                ],
                '#cd293a'
            );
            if (!duct) {
                fill(
                    c,
                    [
                        [-5, 0],
                        [0.65, 0],
                        [-0.3, 0.57],
                        [-4.5, 0.3]
                    ],
                    chalk
                );
            } else {
                // Both outward faces read left to right with the nose in either direction.
                c.save();
                c.scale(1, -1);
                label(
                    c,
                    -1.32,
                    -1.39,
                    'PATROUILLE DE FRANCE',
                    0.16,
                    side,
                    '#f4f4ef'
                );
                c.restore();
            }
        } else {
            fill(
                c,
                [
                    [-8, 1.54],
                    [-3, 0.82],
                    [-2.54, 1.06],
                    [0.24, 0.65],
                    [1.75, 0.65],
                    [4.3, 0.9],
                    [5.3, 0.79],
                    [8, 0.66],
                    [8, 3.2],
                    [-8, 3.2]
                ],
                side < 0 ? blue : red
            );
            fill(
                c,
                [
                    [-7.9, 1.87],
                    [-3.8, 1.48],
                    [-2.95, 1.71],
                    [-0.4, 1.26],
                    [1.52, 1.19],
                    [4.52, 1.48],
                    [5.18, 1.14],
                    [6.3, 1.1],
                    [4.5, 1.65],
                    [-0.6, 1.5],
                    [-2.84, 1.96],
                    [-3.82, 1.75],
                    [-7.9, 2.15]
                ],
                navy
            );
            fill(
                c,
                [
                    [-8, 2.41],
                    [-4.74, 2.18],
                    [-3.0, 2.39],
                    [-0.39, 2.06],
                    [4, 2.49],
                    [8, 2.35],
                    [8, 3.2],
                    [-8, 3.2]
                ],
                chalk
            );
            if (!duct) {
                fill(
                    c,
                    [
                        [1.83, 1.35],
                        [4.63, 1.29],
                        [4.63, 2.36],
                        [1.84, 2.04]
                    ],
                    '#a4acb5'
                );
                c.save();
                c.translate(2.88, 1.74);
                c.scale(1, -1);
                label(c, 0, 0, '4-IU', 0.22, side, '#263742');
                c.restore();
            }
        }
        for (const x of duct
            ? [-6, -4.8, -2.5, -1]
            : [-5.6, -4.25, -2.85, -1.3, 1, 3.8, 4.55]) {
            line(
                c,
                [
                    [x, 0.12],
                    [x - 0.06, 0.75],
                    [x - 0.2, 1.3],
                    [x - 0.18, 2.08],
                    [x, 2.83]
                ],
                0.014
            );
            if (!duct)
                line(
                    c,
                    [
                        [x + 0.08, 1.18],
                        [x + 0.48, 1.18],
                        [x + 0.56, 1.48],
                        [x + 0.06, 1.48],
                        [x + 0.08, 1.18]
                    ],
                    0.014
                );
        }
        c.restore();
    }
}
/** @param {Brush} c @param {boolean} alpha */
function tail(c, alpha) {
    c.fillStyle = alpha ? chalk : navy;
    c.fillRect(-8, 0, 8, 6);
    if (alpha) {
        // Curves follow the fin outline. Leave a white field around each Athos number.
        c.fillStyle = '#125388';
        c.fill(
            new Path2D(
                'M -2.85 1.45 Q -3.72 2.10 -4.10 2.80 L -4.68 3.67 L -5.23 3.67 Q -4.55 3.24 -4.25 2.73 Q -3.65 1.82 -3.35 1.45 Z'
            )
        );
        c.fillStyle = '#ce223c';
        c.fill(
            new Path2D(
                'M -3.31 1.52 Q -4.05 2.39 -5.24 2.70 L -5.24 2.25 Q -4.17 2.14 -3.44 1.52 Z'
            )
        );
        c.fillStyle = '#a72137';
        c.fill(
            new Path2D(
                'M -3.54 1.54 Q -4.22 1.97 -5.14 2.09 L -5.09 1.72 Q -4.32 1.79 -3.72 1.54 Z'
            )
        );
        fill(
            c,
            [
                [-5.4, 3.54],
                [-4.42, 3.54],
                [-4.45, 3.78],
                [-5.4, 3.78]
            ],
            '#123f67'
        );
    } else {
        c.fillStyle = '#182e70';
        c.fillRect(-8, 0, 8, 6);
        fill(
            c,
            [
                [-7.5, 1.35],
                [-4.8, 1.55],
                [-3.73, 2.05],
                [-5.91, 4.76],
                [-6.62, 4.6]
            ],
            chalk
        );
        fill(
            c,
            [
                [-7.5, 1.35],
                [-5.24, 1.56],
                [-4.28, 1.92],
                [-6.07, 4.3],
                [-6.65, 4.5]
            ],
            red
        );
        fill(
            c,
            [
                [-6.8, 1.56],
                [-5.45, 1.56],
                [-6.27, 3.95],
                [-6.55, 4.37]
            ],
            '#89243b'
        );
        c.fillStyle = '#747d82';
        c.fillRect(-8, 4.44, 8, 1.56);
        line(
            c,
            [
                [-3.23, 1.98],
                [-5.44, 4.61],
                [-5.82, 4.64]
            ],
            0.056,
            chalk
        );
    }
    line(
        c,
        alpha
            ? [
                  [-4.89, 3.51],
                  [-5.08, 1.68]
              ]
            : [
                  [-6.17, 4.37],
                  [-5.88, 2.23]
              ],
        0.027
    );
}
/** Sample the insignia at its own resolution on the curved fuselage UVs.
 * The sign of the wrap angle keeps the lettering upright on both flanks.
 * @param {THREE.MeshStandardMaterial} material */
function addPatrouilleBadge(material) {
    const badge = new THREE.TextureLoader().load(
        import.meta.env.BASE_URL + 'textures/paris/patrouille.png'
    );
    badge.colorSpace = THREE.SRGBColorSpace;
    badge.anisotropy = 4;
    material.onBeforeCompile = (shader) => {
        shader.uniforms.patrouilleBadge = { value: badge };
        shader.fragmentShader =
            'uniform sampler2D patrouilleBadge;\n' +
            shader.fragmentShader.replace(
                '#include <map_fragment>',
                `#include <map_fragment>
            float angle=(vMapUv.y-.5)*6.2831853;
            vec2 badgeUv=vec2(.5+sign(angle)*(vMapUv.x*16.-8.-2.82)/.40,
                              .5+(1.68-abs(angle))/1.18);
            vec4 ink=texture2D(patrouilleBadge,badgeUv);
            diffuseColor.rgb=mix(diffuseColor.rgb,ink.rgb,ink.a);`
            );
    };
    material.customProgramCacheKey = () => 'alpha-jet-fuselage-badge';
}
/** @type {Map<string, THREE.MeshStandardMaterial>} */
const paints = new Map();
/** @param {boolean} alpha @param {'wing'|'belly'|'body'|'duct'|'fin'} panel */
export function parisPaint(alpha, panel) {
    const key = [alpha, panel].join('/');
    if (paints.has(key))
        return /** @type {THREE.MeshStandardMaterial} */ (paints.get(key));
    const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.48,
        metalness: 0.1,
        side: THREE.DoubleSide
    });
    if (typeof document !== 'undefined') {
        const canvas = document.createElement('canvas');
        canvas.width = 1024;
        canvas.height = panel === 'fin' ? 512 : 768;
        const c = canvas.getContext('2d');
        if (c) {
            const [x, y, w, h] = paintBounds(panel);
            c.scale(canvas.width / w, -canvas.height / h);
            c.translate(-x, -y - h);
            if (panel === 'wing' || panel === 'belly')
                wings(c, alpha, panel === 'belly');
            else if (panel === 'fin') tail(c, alpha);
            else skin(c, alpha, panel === 'duct');
            mat.map = new THREE.CanvasTexture(canvas);
            mat.map.colorSpace = THREE.SRGBColorSpace;
            mat.map.anisotropy = 4;
            if (alpha && panel === 'body') addPatrouilleBadge(mat);
        }
    }
    paints.set(key, mat);
    return mat;
}
/** @param {string} panel */
export function paintBounds(panel) {
    if (panel === 'fin') return [-8, 0, 8, 6];
    if (panel === 'wing' || panel === 'belly') return [-8, -6, 16, 12];
    return [-8, -Math.PI, 16, Math.PI * 2];
}
