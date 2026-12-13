import * as T from 'three';

// Original artwork based on the 2017 Luxeuil 2-EC. Coordinates are local
// metres except on the fuselage, where the second coordinate wraps in radians.
const mist = 0xbdc7ce,
    blue = 0x91a8b7,
    belly = 0xc6cdd1,
    nose = 0xa7acae;
const ink = '#243343',
    seam = 'rgba(35,55,69,.34)';
const pi = Math.PI;
/** @param {number} color */
const css = (color) => '#' + color.toString(16).padStart(6, '0');
/** Common swept colour bands on the skin, wings and fin.
 * @param {number} y @param {number} z */
function edges(y, z) {
    // Use signed span so the patches flow diagonally across the spine.
    const flank = 0.21 * Math.sin(2 * (y - 1.4));
    return [
        -5.24 - 0.23 * z + 0.54 * Math.sin(1.02 * z + 0.4) + flank,
        -2.72 - 0.3 * z + 0.63 * Math.sin(1.12 * z - 0.7) + flank,
        0.46 - 0.23 * z + 0.61 * Math.sin(1.17 * z + 0.85) - flank,
        3.18 + 0.3 * Math.sin(1.5 * z - 0.45) - flank
    ];
}
/** Simplified colour sampling for parked aircraft.
 * @param {number} x @param {number} y @param {number} z */
export function paintColor(x, y, z) {
    if (x > 6.08) return nose;
    if (y < 0.97) return belly;
    return edges(y, z).filter((b) => x > b).length % 2 ? mist : blue;
}
/** @typedef {CanvasRenderingContext2D} Ctx */
/** @param {Ctx} c @param {number[][]} points @param {string} [color] @param {number} [width] */
function stroke(c, points, color = seam, width = 0.012) {
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
}
/** @param {Ctx} c @param {number[][]} points @param {string} color */
function fill(c, points, color) {
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.closePath();
    c.fillStyle = color;
    c.fill();
}
/** @param {Ctx} c @param {number} x @param {number} y @param {number} r */
function roundel(c, x, y, r) {
    ['#fff1ce', '#d53837', '#f7f7ee', '#2360a1'].forEach((color, i) => {
        c.fillStyle = color;
        c.beginPath();
        c.arc(x, y, r * [1.06, 1, 0.71, 0.37][i], 0, pi * 2);
        c.fill();
    });
}
/** @param {Ctx} c @param {string} text @param {number} x @param {number} y
 * @param {number} size @param {number} side */
function label(c, text, x, y, size, side) {
    c.save();
    c.translate(x, y);
    c.scale((side * size) / 100, -size / 100);
    c.fillStyle = ink;
    c.font = '600 100px Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, 0, 0);
    c.restore();
}
/** Draw smooth boundaries in each UV chart from the same colour field.
 * @param {Ctx} c @param {number} low @param {number} high
 * @param {(v:number)=>number[]} boundaries */
function bands(c, low, high, boundaries) {
    c.fillStyle = css(blue);
    c.fillRect(-6, low, 14, high - low);
    const rows = Array.from({ length: 129 }, (_, i) => {
        const v = low + ((high - low) * i) / 128;
        return boundaries(v).map((x) => [x, v]);
    });
    c.save();
    c.filter = 'blur(2px)';
    for (const index of [0, 2])
        fill(
            c,
            [
                ...rows.map((r) => r[index]),
                ...rows.map((r) => r[index + 1]).reverse()
            ],
            css(mist)
        );
    c.restore();
}
/** @param {Ctx} c */
function fuselage(c) {
    bands(c, -pi / 2, 1.5 * pi, (t) =>
        edges(1.4 + 0.75 * Math.sin(t), 0.7 * Math.cos(t))
    );
    c.fillStyle = css(belly);
    c.fillRect(-6, -pi / 2, 14, pi / 2 - 0.61);
    c.fillRect(-6, pi + 0.61, 14, pi / 2 - 0.61);
    c.fillStyle = css(nose);
    c.fillRect(6.08, -pi / 2, 2, pi * 2);
    for (const x of [
        -5.51, -5.14, -4.33, -2.78, -1.08, 0.24, 1.87, 3.39, 5.68, 6.08
    ])
        stroke(
            c,
            [
                [x, -pi / 2],
                [x, 1.5 * pi]
            ],
            seam,
            x === 6.08 ? 0.022 : 0.01
        );
    for (const side of [-1, 1]) {
        c.save();
        c.translate(0, side === 1 ? 0 : pi);
        c.scale(1, side);
        // Each side reaches the belly UV seam at -pi/2.
        stroke(
            c,
            [
                [4.1, -pi / 2],
                [4.1, -1.23],
                [3.87, -1.06],
                [2.77, -1.06],
                [2.58, -1.28],
                [2.58, -pi / 2]
            ],
            seam,
            0.023
        );
        for (const t of [0.61, 1.12, -0.57])
            stroke(c, [
                [-5.52, t],
                [3.42, t]
            ]);
        for (const [x, t, w, h] of [
            [-3.45, 0.12, 0.37, 0.32],
            [-1.53, 0.48, 0.56, 0.32],
            [-0.46, -0.09, 0.35, 0.29],
            [0.52, 0.91, 0.54, 0.28],
            [1.31, -0.31, 0.4, 0.51],
            [2.07, 0.57, 0.27, 0.36],
            [5.27, 0.09, 0.26, 0.29]
        ]) {
            c.lineWidth = 0.012;
            c.strokeStyle = seam;
            c.strokeRect(x, t, w, h);
            stroke(
                c,
                [
                    [x + w * 0.35, t + 0.06],
                    [x + w * 0.65, t + 0.06]
                ],
                seam,
                0.023
            );
        }
        for (let j = 0; j < 7; j++)
            stroke(
                c,
                [
                    [0.95 + j * 0.06, 0.57],
                    [1.03 + j * 0.06, 0.76]
                ],
                ink,
                0.024
            );
        for (const x of [-3.71, 1.43, 5.4])
            stroke(
                c,
                [
                    [x, -0.12],
                    [x + 0.25, -0.12]
                ],
                '#ddd6ab',
                0.052
            );
        // Convert local decal heights to arc lengths at each side of the body.
        c.save();
        c.scale(1, 1 / 0.67);
        roundel(c, -4.81, 0.09, 0.221);
        c.restore();
        c.scale(1, 1 / 0.56);
        label(c, '2-EC', 4.63, -0.032, 0.247, side);
        fill(
            c,
            [
                [3.91, 0.295],
                [4.14, 0.295],
                [4.025, 0.105]
            ],
            '#fbf4dc'
        );
        fill(
            c,
            [
                [3.945, 0.273],
                [4.105, 0.273],
                [4.025, 0.146]
            ],
            '#c64232'
        );
        stroke(
            c,
            [
                [3.05, 0.44],
                [3.29, 0.44],
                [3.22, 0.49]
            ],
            '#ffd76a',
            0.029
        );
        c.restore();
    }
}
/** The visible shoulders have their own chart so body stencils never repeat.
 * @param {Ctx} c @param {number} side */
function ducts(c, side) {
    bands(c, -pi / 2, pi / 2, (t) =>
        edges(1.26 + 0.52 * Math.sin(t), side * (0.58 + 0.59 * Math.cos(t)))
    );
    c.fillStyle = css(belly);
    c.fillRect(-2, -pi / 2, 5.6, 0.96);
    for (const x of [-0.73, 0.28, 1.89, 3.38])
        stroke(c, [
            [x, -pi / 2],
            [x, pi / 2]
        ]);
    stroke(
        c,
        [
            [2.55, 0.84],
            [2.55, 0.6],
            [2.77, 0.6],
            [2.77, 0.84]
        ],
        '#c34a39',
        0.018
    );
    // Yellow rescue arrow on the shoulder below the rear of the canopy.
    fill(
        c,
        [
            [2.57, 1.07],
            [3.05, 1.07],
            [3.05, 1.17],
            [3.21, 1.02],
            [3.05, 0.88],
            [3.05, 0.98],
            [2.57, 0.98]
        ],
        '#d9ac42'
    );
    stroke(c, [
        [0.08, 0.48],
        [1.86, 0.48]
    ]);
    stroke(c, [
        [0.08, -0.34],
        [1.86, -0.34]
    ]);
}
/** @param {Ctx} c @param {number} side */
function wings(c, side) {
    bands(c, 0, 5, (z) => edges(1.07, side * z));
    c.fillStyle = css(belly);
    c.fillRect(-5, -5, 8, 5);
    for (const sign of [1, -1]) {
        c.save();
        c.scale(1, sign);
        stroke(
            c,
            [
                [-3.45, 1.1],
                [-3.45, 4.56]
            ],
            ink,
            0.018
        );
        stroke(
            c,
            [
                [-4.36, 2.78],
                [-3.45, 2.78]
            ],
            ink,
            0.019
        );
        stroke(
            c,
            [
                [1.52, 1.22],
                [-3.33, 4.42]
            ],
            seam,
            0.021
        );
        stroke(c, [
            [0.97, 1.28],
            [-2.9, 3.91],
            [-3.45, 3.91]
        ]);
        stroke(c, [
            [-2, 1.06],
            [-2, 3.51]
        ]);
        for (const z of [1.56, 2.46, 3.85]) {
            stroke(c, [
                [-3.44, z],
                [z === 1.56 ? -0.92 : 3.5 - 1.57 * z, z]
            ]);
            stroke(
                c,
                [
                    [-3.49, z],
                    [-3.37, z]
                ],
                ink,
                0.031
            );
        }
        if (sign === 1) {
            stroke(
                c,
                [
                    [-0.81, 1.25],
                    [0.02, 1.25],
                    [-0.12, 1.66],
                    [-0.76, 1.66],
                    [-0.81, 1.25]
                ],
                seam,
                0.02
            );
            // Faded red broken walkway border visible in the banking photograph.
            c.save();
            c.setLineDash([0.075, 0.054]);
            stroke(
                c,
                [
                    [1.5, 1.14],
                    [0.64, 1.74],
                    [0.46, 1.74],
                    [0.46, 2.01],
                    [0.12, 2.23],
                    [-0.86, 2.23],
                    [-1.03, 2.04],
                    [-1.03, 1.13]
                ],
                'rgba(161,60,55,.75)',
                0.022
            );
            stroke(
                c,
                [
                    [-3.45, 1.1],
                    [-3.45, 4.45]
                ],
                'rgba(161,60,55,.65)',
                0.022
            );
            c.restore();
        } else {
            const door = [
                [-2.32, 0.81],
                [-2.23, 1.36],
                [-1.97, 1.68],
                [-1.36, 1.73],
                [-0.84, 1.41],
                [-0.55, 1.08],
                [-0.64, 0.81],
                [-2.32, 0.81]
            ];
            fill(c, door, '#c0c8cc');
            stroke(c, door, 'rgba(54,65,68,.65)', 0.023);
            for (const z of [1.38, 2.46, 2.8, 3.83]) {
                // Outlines of the narrow hinge covers on the grey lower wings.
                const cover = [
                    [-3.34, z],
                    [-3.48, z + 0.055],
                    [-3.94, z + 0.045],
                    [-4.06, z],
                    [-3.88, z - 0.045],
                    [-3.46, z - 0.055],
                    [-3.34, z]
                ];
                fill(c, cover, '#b4bec3');
                stroke(c, cover, seam, 0.015);
            }
        }
        for (const z of [2.15, 3.36, 4.32]) {
            const x = 3.78 - 1.51 * z;
            stroke(
                c,
                [
                    [x, z],
                    [x - 0.52, z]
                ],
                seam,
                0.022
            );
        }
        c.strokeStyle = seam;
        c.lineWidth = 0.01;
        for (const [x, z] of [
            [-1.55, 1.77],
            [-3.05, 2],
            [-3.1, 3.36]
        ])
            c.strokeRect(x, z, 0.21, 0.165);
        roundel(c, -2.65, 2.86, 0.223);
        c.restore();
    }
}
/** One original stork outline with three wing positions.
 * @param {Ctx} c @param {number} pose */
function stork(c, pose) {
    const white = '#fffdf3',
        black = '#202b36',
        red = '#d23a2d';
    stroke(
        c,
        [
            [-0.15, -0.015],
            [-0.4, -0.06],
            [-0.44, -0.04]
        ],
        red,
        0.016
    );
    stroke(
        c,
        [
            [-0.12, -0.033],
            [-0.37, -0.08]
        ],
        red,
        0.014
    );
    fill(
        c,
        [
            [-0.29, -0.036],
            [-0.14, 0.042],
            [-0.04, 0.054],
            [0.08, 0.024],
            [0.27, 0.028],
            [0.31, 0.044],
            [0.35, 0.038],
            [0.36, 0.009],
            [0.1, -0.003],
            [-0.04, -0.05]
        ],
        white
    );
    fill(
        c,
        [
            [0.34, 0.03],
            [0.475, 0.001],
            [0.34, 0.009]
        ],
        red
    );
    const h = [0.09, 0.185, -0.32][pose];
    fill(
        c,
        [
            [0.04, 0],
            [0.001, h * 0.75],
            [-0.25, h],
            [-0.34, h * 0.88],
            [-0.15, 0.035]
        ],
        white
    );
    fill(
        c,
        [
            [-0.075, h * 0.8],
            [-0.22, h],
            [-0.36, h * 0.88],
            [-0.22, h * 0.48],
            [-0.15, h * 0.32]
        ],
        black
    );
    for (let i = 0; i < 3; i++)
        stroke(
            c,
            [
                [-0.28 + i * 0.032, h * 0.91],
                [-0.15 + i * 0.026, h * 0.57]
            ],
            '#adb5b6',
            0.008
        );
}
/** @param {Ctx} c @param {number} side */
function fin(c, side) {
    bands(c, 1.9, 4.9, (y) => edges(y, 0));
    stroke(
        c,
        [
            [-4.79, 2.18],
            [-5.16, 4.03],
            [-5.71, 4.03]
        ],
        ink,
        0.014
    );
    stroke(c, [
        [-5.72, 4.4],
        [-4.4, 4.4]
    ]);
    stroke(c, [
        [-5.26, 2.34],
        [-2.65, 2.34],
        [-2.65, 3.14]
    ]);
    stroke(
        c,
        [
            [-3.87, 3.8],
            [-3.64, 3.59]
        ],
        '#d6c89e',
        0.043
    );
    for (const [i, color] of ['#c43435', '#f9faf4', '#174887'].entries()) {
        const shift = i * 0.074;
        stroke(
            c,
            [
                [-5.03 + shift, 4],
                [-3.91 + shift, 2.57]
            ],
            color,
            0.061
        );
    }
    for (let i = 0; i < 3; i++) {
        c.save();
        c.translate(-4.78 + i * 0.276, 3.74 - i * 0.348);
        stork(c, i);
        c.restore();
    }
    label(c, 'GC   01.002   “Cigognes”', -3.95, 2.448, 0.109, side);
    label(c, 'MIRAGE', -5.34, 3.8, 0.082, side);
    label(c, '2000', -5.34, 3.711, 0.078, side);
}

/** @param {string} name @param {number[]} box @param {number} width
 * @param {number} height @param {(c:Ctx)=>void} draw */
function sheet(name, box, width, height, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const c = canvas.getContext('2d');
    if (!c) throw new Error('Cannot draw Mirage paint');
    const [x, y, w, h] = box;
    c.scale(width / w, -height / h);
    c.translate(-x, -y - h);
    draw(c);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return new T.MeshStandardMaterial({
        name,
        map,
        emissive: 0xffffff,
        emissiveMap: map,
        emissiveIntensity: 0.038,
        side: T.DoubleSide,
        roughness: 0.64,
        metalness: 0.08
    });
}

export function miragePaint(parked = false) {
    const glass = new T.MeshPhysicalMaterial({
        name: 'Canopy glazing',
        color: 0x7298ac,
        roughness: 0.13,
        metalness: 0.12,
        clearcoat: 1,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        side: T.DoubleSide
    });
    glass.forceSinglePass = true;
    if (parked || typeof document === 'undefined') {
        const base = new T.MeshStandardMaterial({
            color: parked ? 0xffffff : mist,
            vertexColors: parked,
            side: T.DoubleSide
        });
        return {
            body: base,
            wings: [base, base],
            ducts: [base, base],
            fin: base,
            finLeft: base,
            glass
        };
    }
    const body = sheet(
        'Mirage skin',
        [-6, -pi / 2, 14, 2 * pi],
        2048,
        768,
        fuselage
    );
    const wingPanels = [-1, 1].map((side) =>
        sheet('Delta panels', [-5, -5, 8, 10], 1024, 1024, (c) =>
            wings(c, side)
        )
    );
    const shoulders = [-1, 1].map((side) =>
        sheet('Intake shoulders', [-2, -pi / 2, 5.6, pi], 512, 256, (c) =>
            ducts(c, side)
        )
    );
    const sides = [1, -1].map((side) =>
        sheet('Cigognes fin', [-6, 1.9, 7, 3], 1024, 512, (c) => fin(c, side))
    );
    return {
        body,
        ducts: shoulders,
        wings: wingPanels,
        fin: sides[0],
        finLeft: sides[1],
        glass
    };
}
