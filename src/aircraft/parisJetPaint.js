import * as THREE from 'three';

// Artwork is drawn in aircraft coordinates. Wing and fin panels use orthographic
// UVs; the fuselage sheet wraps once around its longitudinal axis.
const chalk = '#f1f0e9',
    navy = '#182e50',
    blue = '#164995',
    red = '#cc263b';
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
    for (const [i, tint] of ['#b32b37', chalk, '#21447e'].entries()) {
        c.beginPath();
        c.arc(x, y, r * [1, 0.67, 0.34][i], 0, Math.PI * 2);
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
    c.fillStyle = alpha ? (underside ? '#184a91' : '#0c82c7') : chalk;
    c.fillRect(-8, -6, 16, 12);
    for (const side of [-1, 1]) {
        c.save();
        c.scale(1, side);
        if (alpha) {
            if (underside) {
                c.save();
                // Read across both wings with the aircraft viewed nose-up from below.
                c.translate(-0.78, 2.64);
                c.rotate(-1.32);
                c.font = 'bold 100px Arial';
                const word = side > 0 ? 'ARMÉE' : 'DE L’AIR';
                c.scale((side * 2.95) / c.measureText(word).width, -0.0065);
                c.fillStyle = chalk;
                c.textAlign = 'center';
                c.textBaseline = 'middle';
                c.fillText(word, 0, 0);
                c.restore();
            } else {
                // Three chordwise fields follow the sweep along the span.
                fill(
                    c,
                    [
                        [0.71, 0],
                        [-1.14, 4.7],
                        [-2.8, 4.7],
                        [-2.8, 0]
                    ],
                    '#faf9f2'
                );
                fill(
                    c,
                    [
                        [-0.68, 0],
                        [-1.44, 4.7],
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
            const field = side < 0 ? blue : red;
            c.fillStyle = underside ? '#a4a8aa' : field;
            c.fillRect(-8, 0, 16, 6);
            if (underside) {
                // Grey faceted panels and a narrow tricolour border along the sweep.
                fill(
                    c,
                    [
                        [0.9, 1.15],
                        [-3.8, 5.45],
                        [-5.25, 2.85],
                        [-2.05, 2.1]
                    ],
                    '#8b9094'
                );
                fill(
                    c,
                    [
                        [0.8, 1.13],
                        [-5.15, 2.8],
                        [-5.25, 1.2]
                    ],
                    '#707981'
                );
                fill(
                    c,
                    [
                        [2.3, 0.6],
                        [-3.64, 5.53],
                        [-3.97, 4.91],
                        [0.92, 1.13]
                    ],
                    chalk
                );
                fill(
                    c,
                    [
                        [2.3, 0.6],
                        [-3.64, 5.53],
                        [-3.82, 4.9],
                        [1.05, 1.11]
                    ],
                    field
                );
            } else {
                // Trace the upper-wing artwork in aircraft coordinates. The port
                // outline forks; two separate open outlines cross the starboard wing.
                if (side < 0) {
                    fill(
                        c,
                        [
                            [0.04, 1.86],
                            [-3.61, 3.81],
                            [-2.62, 2.25],
                            [-5.17, 2.81],
                            [-3.76, 1.56],
                            [-5.28, 0.78],
                            [-3.34, 1.04],
                            [-2.37, 1.43]
                        ],
                        '#102f55'
                    );
                    fill(
                        c,
                        [
                            [0.04, 1.9],
                            [-2.62, 2.29],
                            [-3.57, 3.81],
                            [-0.55, 2.55]
                        ],
                        '#24374a'
                    );
                    line(
                        c,
                        [
                            [0.18, 1.38],
                            [-2.62, 2.25],
                            [-3.57, 3.81],
                            [-0.49, 2.47]
                        ],
                        0.135,
                        chalk
                    );
                    line(
                        c,
                        [
                            [-2.6, 3.33],
                            [-2.71, 4.76]
                        ],
                        0.145,
                        chalk
                    );
                } else {
                    fill(
                        c,
                        [
                            [1.27, 0.99],
                            [-1.71, 2.98],
                            [-3.66, 2.65],
                            [-4.73, 2.73],
                            [-4.7, 1.8],
                            [-5.17, 1.91],
                            [-5.2, 1.29],
                            [-2.45, 1.66],
                            [0.23, 0.7]
                        ],
                        '#292e37'
                    );
                    line(
                        c,
                        [
                            [0.58, 1.4],
                            [-1.71, 2.98],
                            [-3.7, 2.65]
                        ],
                        0.15,
                        chalk
                    );
                    line(
                        c,
                        [
                            [-1.61, 3.54],
                            [-3.73, 3.09],
                            [-4.66, 3.9],
                            [-2.69, 4.53]
                        ],
                        0.15,
                        chalk
                    );
                }
                fill(
                    c,
                    [
                        [1.3, 0],
                        [1.15, 0.95],
                        [-1.42, 1.27],
                        [-2.27, 1.74],
                        [-2.95, 1.25],
                        [-3.92, 1.49],
                        [-4.24, 1.18],
                        [-5.35, 1.18],
                        [-5.35, 0]
                    ],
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
            // The canards sit ahead of the delta leading edge in these UVs.
            c.save();
            c.beginPath();
            c.moveTo(2.62, 0.67);
            c.lineTo(3, 2.56);
            c.lineTo(0.52, 2.56);
            c.lineTo(0.85, 0.66);
            c.closePath();
            c.clip();
            c.fillStyle = field;
            c.fillRect(0.5, 0.6, 2.6, 2);
            if (!underside) {
                fill(
                    c,
                    [
                        [2.72, 0.65],
                        [2.28, 1.21],
                        [0.59, 2.42],
                        [0.62, 1.71]
                    ],
                    side < 0 ? red : navy
                );
                line(
                    c,
                    [
                        [2.35, 0.91],
                        [0.56, 2.13]
                    ],
                    0.1,
                    chalk
                );
            } else if (side < 0) {
                fill(
                    c,
                    [
                        [0.88, 2.23],
                        [1.05, 1.91],
                        [1.39, 1.65],
                        [1.18, 1.96],
                        [1.13, 2.15],
                        [1.1, 2.0]
                    ],
                    chalk
                );
            } else {
                c.translate(1.44, 1.79);
                c.rotate(-0.74);
                label(c, 0, 0, 'ARMÉE DE L’AIR', 0.117, 1, chalk);
            }
            c.restore();
        }
        c.restore();
    }
}
/** Paint the markings that cross the fuselage and the two separate engine housings
 * in one underside projection. Coordinates are metres forward and starboard.
 * @param {Brush} c */
function bellyArrow(c) {
    fill(
        c,
        [
            [6.0, 0],
            [2, -0.5],
            [0.5, -1.08],
            [-6.4, -1.36],
            [-6.4, 1.36],
            [0.5, 1.08],
            [2, 0.5]
        ],
        chalk
    );
    fill(
        c,
        [
            [5.2, 0],
            [1.8, -0.69],
            [0.25, -1.35],
            [-6.45, -1.43],
            [-6.45, -1.06],
            [-2.0, -0.87],
            [-1.4, -0.57],
            [-5.95, -0.84],
            [-5.2, -0.4],
            [-2.69, -0.18],
            [-1.19, -0.85]
        ],
        red
    );
    fill(
        c,
        [
            [5.2, 0],
            [1.5, 0.59],
            [-0.48, 0.64],
            [0.55, 0.23],
            [-1.16, 0.21],
            [-2.24, 0.41],
            [-6.4, 0.22],
            [-6.45, 1.43],
            [0.36, 1.34],
            [2.28, 0.65]
        ],
        blue
    );
    line(
        c,
        [
            [-0.7, -1.16],
            [-2.32, -0.13],
            [-1.65, 0.35]
        ],
        0.12,
        '#45494d'
    );
}
/** @param {Brush} c @param {boolean} alpha @param {boolean} duct */
function skin(c, alpha, duct) {
    const pi = Math.PI;
    c.fillStyle = alpha ? '#1169b4' : chalk;
    c.fillRect(-8, -pi, 16, 2 * pi);
    for (const side of [-1, 1]) {
        c.save();
        c.scale(1, side);
        if (alpha) {
            fill(
                c,
                [
                    [-2.85, 3.2],
                    [-2.65, 1.68],
                    [1.73, 1.7],
                    [1.65, 2.07],
                    [5.98, 2.13],
                    [6.0, 3.2]
                ],
                chalk
            );
            fill(
                c,
                [
                    [-2.83, 3.2],
                    [-2.65, 1.87],
                    [1.49, 1.89],
                    [1.42, 2.29],
                    [5.98, 2.35],
                    [6.0, 3.2]
                ],
                '#cc243d'
            );
            if (!duct) {
                // The white spine follows the rear canopy into the fin root.
                fill(
                    c,
                    [
                        [-4.9, 0],
                        [-4.05, 0.46],
                        [-1.1, 0.75],
                        [-0.38, 0.67],
                        [0.08, 0.25],
                        [0.08, 0]
                    ],
                    chalk
                );
                // Seen from below, white follows the centreline between red housings.
                fill(
                    c,
                    [
                        [5.87, pi],
                        [5.52, 2.73],
                        [2.28, 2.42],
                        [0.2, 2.22],
                        [-1.95, 2.32],
                        [-2.45, 2.58],
                        [-2.76, 2.56],
                        [-2.4, pi]
                    ],
                    chalk
                );
                fill(
                    c,
                    [
                        [-5.98, 1.77],
                        [-2.74, 2.45],
                        [-2.4, pi],
                        [-5.98, pi]
                    ],
                    '#1169b4'
                );
                c.fillStyle = '#7d858a';
                c.fillRect(5.89, 0, 0.11, pi);
            } else {
                // Both outward faces read left to right with the nose in either direction.
                c.save();
                c.scale(1, -1);
                label(c, -2.1, -1.78, 'ARMÉE DE L’AIR', 0.105, side, '#243953');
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
            if (duct) {
                // The white back wraps over both intake housings and joins the
                // wing-root flashes at the height of the delta.
                fill(
                    c,
                    [
                        [-6.1, 0],
                        [1.8, 0],
                        [1.8, 0.61],
                        [0.2, 0.86],
                        [-1.4, 1.43],
                        [-2.27, 1.67],
                        [-2.95, 1.28],
                        [-3.92, 1.59],
                        [-4.24, 1.33],
                        [-5.4, 1.54],
                        [-6.1, 1.58]
                    ],
                    chalk
                );
            }
            if (!duct) {
                fill(
                    c,
                    [
                        [1.83, 1.35],
                        [5.9, 1.29],
                        [5.9, 2.36],
                        [1.84, 2.04]
                    ],
                    '#a4acb5'
                );
                c.save();
                c.translate(-0.02, 1.31);
                c.scale(1, 1.42);
                roundel(c, 0, 0, 0.22);
                c.restore();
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
/** @param {Brush} c @param {boolean} alpha @param {number} side */
function tail(c, alpha, side) {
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
        c.fillStyle = '#223d80';
        c.fillRect(-8, 0, 8, 6);
        fill(
            c,
            [
                [-8, 1.75],
                [-4.21, 1.75],
                [-6.16, 4.48],
                [-8, 4.48]
            ],
            chalk
        );
        fill(
            c,
            [
                [-8, 1.75],
                [-4.7, 1.75],
                [-6.48, 4.48],
                [-8, 4.48]
            ],
            red
        );
        line(
            c,
            [
                [-5.22, 2.11],
                [-6.57, 4.36]
            ],
            0.045,
            chalk
        );
        fill(
            c,
            [
                [-8, 1.9],
                [-5.45, 1.9],
                [-6.86, 4.5],
                [-8, 4.5]
            ],
            '#9b2135'
        );
        c.fillStyle = red;
        c.fillRect(-8, 4.4, 8, 1.6);
        line(
            c,
            [
                [-5.95, 4.41],
                [-5.98, 4.83]
            ],
            0.04,
            chalk
        );
        label(c, -3.64, 2.69, 'ARMÉE DE L’AIR', 0.128, side, chalk);
        label(c, -3.64, 2.56, '& DE L’ESPACE', 0.123, side, chalk);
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
    material.userData.patrouilleBadge = badge;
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
            diffuseColor.rgb=mix(diffuseColor.rgb,ink.rgb,ink.a);
            // The cockpit opening reveals the inner wall of the double-sided skin.
            if (!gl_FrontFacing) diffuseColor.rgb = vec3(.027, .036, .043);`
            );
    };
    material.customProgramCacheKey = () => 'alpha-jet-fuselage-badge';
}
/** Blend the same plan artwork onto each curved lower surface, including across
 * the split between the intake housings. uv1 contains their airframe coordinates.
 * @param {THREE.MeshStandardMaterial} material */
function addRafaleBelly(material) {
    const belly = parisPaint(false, 'belly').map;
    material.userData.rafaleBelly = belly;
    material.defines = { ...material.defines, USE_UV1: '' };
    material.onBeforeCompile = (shader) => {
        shader.uniforms.rafaleBelly = { value: belly };
        shader.vertexShader =
            'varying vec2 bellyUv;\n' +
            shader.vertexShader.replace(
                '#include <uv_vertex>',
                '#include <uv_vertex>\n bellyUv = uv1;'
            );
        shader.fragmentShader =
            'uniform sampler2D rafaleBelly; varying vec2 bellyUv;\n' +
            shader.fragmentShader.replace(
                '#include <map_fragment>',
                `#include <map_fragment>
            float lowerSkin = smoothstep(.26, .36, abs(vMapUv.y - .5));
            diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(rafaleBelly, bellyUv).rgb, lowerSkin);`
            );
    };
    material.customProgramCacheKey = () => 'rafale-belly';
}
/** @type {Map<string, THREE.MeshStandardMaterial>} */
const paints = new Map();
/** @param {boolean} alpha @param {'wing'|'belly'|'body'|'duct'|'fin'} panel @param {number} [side] */
export function parisPaint(alpha, panel, side = 1) {
    const key = [alpha, panel, side].join('/');
    if (paints.has(key))
        return /** @type {THREE.MeshStandardMaterial} */ (paints.get(key));
    const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.48,
        metalness: 0.1,
        // Each wing face has its own paint. Cull the reverse at the thin trailing edge.
        side:
            alpha && (panel === 'wing' || panel === 'belly')
                ? THREE.FrontSide
                : THREE.DoubleSide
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
            else if (panel === 'fin') tail(c, alpha, side);
            else skin(c, alpha, panel === 'duct');
            if (!alpha && panel === 'belly') bellyArrow(c);
            mat.map = new THREE.CanvasTexture(canvas);
            mat.map.colorSpace = THREE.SRGBColorSpace;
            mat.map.anisotropy = 4;
            if (!alpha && (panel === 'body' || panel === 'duct'))
                addRafaleBelly(mat);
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
