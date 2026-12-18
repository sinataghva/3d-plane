import * as T from 'three';

const green = '#005939',
    red = '#bf192b',
    white = '#f6f6f3';
const seam = 'rgba(42,57,59,.52)';

/** All artwork uses local metres. The body unwraps from keel to spine on
 * each side, while the ducts, fin and airfoils use planar projections.
 * @param {T.Group} airplane */
export function goldenCrownPaint(airplane) {
    /** @type {Promise<void>[]} */
    const pending = [];
    /** @param {number[]} rect @param {(c:CanvasRenderingContext2D)=>void} draw
     * @param {number} resolution */
    function paint([x, y, w, h], draw, resolution) {
        const mat = new T.MeshStandardMaterial({
            color: 0xfaf9f2,
            side: T.DoubleSide,
            roughness: 0.43,
            metalness: 0.09
        });
        if (typeof document === 'undefined') return mat;
        const canvas = document.createElement('canvas');
        canvas.width = resolution;
        canvas.height = Math.round((resolution * h) / w);
        const c = canvas.getContext('2d');
        if (!c) throw Error('Missing F-5 paint canvas');
        c.setTransform(
            canvas.width / w,
            0,
            0,
            -canvas.height / h,
            (-x * canvas.width) / w,
            canvas.height * (1 + y / h)
        );
        c.fillStyle = white;
        c.fillRect(x, y, w, h);
        draw(c);
        mat.color.setHex(0xffffff);
        const map = new T.CanvasTexture(canvas);
        map.colorSpace = T.SRGBColorSpace;
        map.anisotropy = 8;
        mat.map = map;
        return mat;
    }
    /** @param {T.MeshStandardMaterial} mat @param {string} name
     * @param {(c:CanvasRenderingContext2D,im:HTMLImageElement)=>void} draw */
    function imprint(mat, name, draw) {
        if (!mat.map) return;
        const map = mat.map;
        const im = new Image();
        im.src =
            import.meta.env.BASE_URL + 'textures/golden-crown/' + name + '.png';
        pending.push(
            im.decode().then(() => {
                const c = /** @type {HTMLCanvasElement} */ (
                    map.image
                ).getContext('2d');
                if (!c) throw Error('Missing marking canvas');
                c.save();
                draw(c, im);
                c.restore();
                map.needsUpdate = true;
            })
        );
    }
    /** @param {CanvasRenderingContext2D} c @param {number[][]} points @param {string} [fill] @param {number} [width] */
    function path(c, points, fill = '', width = 0.009) {
        c.beginPath();
        for (const [x, y] of points) c.lineTo(x, y);
        if (fill) {
            c.fillStyle = fill;
            c.fill();
        } else {
            c.strokeStyle = seam;
            c.lineWidth = width;
            c.stroke();
        }
    }
    /** @param {CanvasRenderingContext2D} c @param {number} x @param {number} y @param {number} w @param {number} h */
    function hatch(c, x, y, w, h) {
        c.beginPath();
        c.roundRect(x, y, w, h, 0.025);
        c.lineWidth = 0.009;
        c.strokeStyle = seam;
        c.stroke();
        c.fillStyle = seam;
        c.fillRect(x + w * 0.38, y + 0.025, w * 0.24, 0.013);
    }
    const body = paint(
        [-7, 0, 15, 2],
        (c) => {
            // On the cheeks both markings point aft. Across the crown
            // of the nose the red band is round, separated from the green
            // by white. The underside has a different, scalloped pattern.
            c.fillStyle = green;
            c.beginPath();
            c.moveTo(6, 0);
            c.lineTo(4.96, 0);
            c.bezierCurveTo(5.67, 0.21, 5.85, 0.62, 4.83, 1);
            c.bezierCurveTo(5.26, 1.32, 5.36, 1.61, 5.36, 2);
            c.lineTo(6, 2);
            c.fill();
            c.fillStyle = '#11191e';
            c.fillRect(5.92, 0, 2.1, 2);
            // Wider black radome on the upper surface.
            c.fillStyle = green;
            c.beginPath();
            c.moveTo(6.07, 0);
            c.quadraticCurveTo(6.04, 0.7, 5.91, 1);
            c.lineTo(5.91, 0);
            c.fill();
            c.fillStyle = red;
            c.beginPath();
            c.moveTo(3.83, 0);
            c.bezierCurveTo(4.16, 0.12, 4.53, 0.59, 4.41, 0.74);
            c.lineTo(3.8, 1);
            c.bezierCurveTo(4.41, 1.26, 4.54, 1.62, 4.54, 2);
            c.lineTo(3.71, 2);
            c.bezierCurveTo(3.71, 1.54, 3.04, 1.31, 2.67, 1);
            c.bezierCurveTo(3.7, 0.64, 3.76, 0.21, 2.73, 0);
            c.fill();
            // The spear starts below the forward gear bay, ahead of the
            // planar underside map. Join both maps at station 1.26.
            path(
                c,
                [
                    [2.06, 0],
                    [1.26, 0.018],
                    [1.19, 0]
                ],
                red
            );
            path(
                c,
                [
                    [1.81, 2],
                    [1.74, 1.385],
                    [0.24, 1.59],
                    [-0.95, 1.73],
                    [-2.49, 2]
                ],
                green
            );
            c.beginPath();
            c.moveTo(1.59, 1.44);
            c.bezierCurveTo(1.2, 1.54, 1.19, 1.81, 1.19, 2);
            c.lineWidth = 0.019;
            c.strokeStyle = seam;
            c.stroke();
            c.fillStyle = red;
            c.fillRect(-5.28, 0, 0.227, 2);
            c.fillStyle = green;
            c.fillRect(-5.735, 0, 0.228, 2);
            c.fillStyle = '#8a857a';
            c.fillRect(-6.16, 0, 0.425, 2);
            for (const x of [
                -5.735, -5.5, -5.05, -4.12, -3.74, -2.62, -1.7, -0.15, 1.02,
                1.56, 2.51, 3.8, 4.18, 5.04, 5.63, 5.92
            ])
                path(c, [
                    [x, 0],
                    [x, 2]
                ]);
            for (const y of [0.42, 0.81, 1.42])
                path(c, [
                    [-6.12, y],
                    [4.94, y]
                ]);
            hatch(c, 2.6, 0.6, 0.51, 0.47);
            hatch(c, 3.19, 0.86, 0.43, 0.39);
            hatch(c, 1.66, 0.58, 0.36, 0.33);
            hatch(c, 4.28, 0.88, 0.38, 0.38);
            hatch(c, -4.11, 0.81, 0.24, 0.49);
            hatch(c, -2, 0.05, 1.14, 0.33);
            hatch(c, 2.6, 0, 1.16, 0.22);
            for (const x of [3.05, 3.44, -1.85, -0.68])
                hatch(c, x, 1.46, 0.21, 0.18);
            for (let i = 0; i < 8; i++)
                path(
                    c,
                    [
                        [-4.34 + i * 0.028, 0.8],
                        [-4.34 + i * 0.028, 1.21]
                    ],
                    '',
                    0.014
                );
            c.fillStyle = '#263337';
            c.beginPath();
            c.ellipse(5.15, 1.61, 0.15, 0.026, 0, 0, 2 * Math.PI);
            c.fill();
            c.fillStyle = white;
            for (let i = 0; i < 7; i++)
                c.fillRect(3.84, 0.85 + i * 0.046, 0.018, 0.018);
        },
        4096
    );
    // Multiply the original paper-backed emblem into the albedo. White paper
    // leaves the paint intact, and every gold detail shares the skin normals.
    imprint(body, 'pahlavi-crown', (c, im) => {
        c.globalCompositeOperation = 'multiply';
        c.globalAlpha = 0.85;
        c.translate(2.07, 1.17);
        c.scale(1, -1);
        c.drawImage(im, -0.246, -0.228, 0.492, 0.456);
    });
    const ducts = [-1, 1].map((side) =>
        paint(
            [-5, 1, 7, 1.4],
            (c) => {
                for (const x of [
                    -3.75, -3.42, -3.27, -2.85, -1.85, -0.46, 0.64, 1.18
                ])
                    path(c, [
                        [x, 1],
                        [x, 2.39]
                    ]);
                for (const y of [1.32, 1.48, 1.95, 2.09])
                    path(c, [
                        [-4.85, y],
                        [1.28, y]
                    ]);
                hatch(c, -3.22, 1.51, 0.3, 0.39);
                hatch(c, 0.76, 1.54, 0.32, 0.36);
                for (let i = 0; i < 8; i++)
                    path(
                        c,
                        [
                            [-3.69, 1.49 + i * 0.066],
                            [-3.48, 1.49 + i * 0.066]
                        ],
                        '',
                        0.022
                    );
                path(
                    c,
                    [
                        [0.27, 1.53],
                        [0.5, 1.53],
                        [0.5, 1.57]
                    ],
                    red
                );
                if (side < 0) {
                    c.save();
                    c.translate(-1.18, 1.735);
                    c.scale(-1, -1);
                    c.textAlign = 'center';
                    c.textBaseline = 'middle';
                    c.fillStyle = '#182328';
                    c.font = '600 200px Arial';
                    c.scale(0.00127, 0.00137);
                    c.fillText('IIAF GOLDEN CROWN', 0, 0, 2250);
                    c.restore();
                }
            },
            2048
        )
    );
    imprint(ducts[1], 'nastaliq', (c, im) => {
        c.translate(-1.14, 1.74);
        c.scale(1, -1);
        c.drawImage(im, -1.49, -0.208, 2.98, 0.416);
    });
    airplane.userData.markingsReady = !pending.length;
    if (pending.length)
        Promise.all(pending)
            .then(() => {
                airplane.userData.markingsReady = true;
            })
            .catch((e) => console.warn('F-5 markings unavailable', e));

    const fin = paint(
        [-6.6, 1.8, 3.6, 2.6],
        (c) => {
            c.fillStyle = green;
            c.beginPath();
            c.moveTo(-5.93, 4.2);
            c.lineTo(-4.84, 4.2);
            c.lineTo(-4.45, 3.58);
            c.quadraticCurveTo(-5.21, 4, -5.93, 4.05);
            c.fill();
            c.fillStyle = red;
            c.beginPath();
            c.moveTo(-3.1, 2.01);
            c.lineTo(-4.76, 3.72);
            c.quadraticCurveTo(-5.21, 3.93, -5.65, 3.98);
            c.bezierCurveTo(-5.3, 3.86, -5.16, 3.64, -5.61, 3.54);
            c.bezierCurveTo(-4.82, 3.48, -4.38, 2.45, -5.6, 2.12);
            c.lineTo(-6.3, 2);
            c.fill();
            // Narrow unpainted strip along the fin leading edge.
            path(
                c,
                [
                    [-3.04, 1.97],
                    [-3.43, 2.17],
                    [-3.69, 2.29],
                    [-3.89, 2.48],
                    [-4.88, 3.79],
                    [-4.925, 3.78],
                    [-3.94, 2.46],
                    [-3.74, 2.27],
                    [-3.48, 2.15],
                    [-3.09, 1.95]
                ],
                white
            );
            path(c, [
                [-5.96, 2],
                [-5.71, 3.84],
                [-4.6, 3.84]
            ]);
            path(c, [
                [-5.9, 3.47],
                [-4.54, 3.47],
                [-3.73, 2.3]
            ]);
            path(c, [
                [-5.96, 3.92],
                [-4.65, 3.92]
            ]);
            hatch(c, -5.95, 2.23, 0.17, 0.1);
            hatch(c, -5.26, 3.57, 0.18, 0.08);
        },
        1024
    );
    // Separate atlas halves for dorsal and ventral paint. The tailplanes
    // share the projection with the wings so all markings follow deflection.
    const wings = paint(
        [-7, -4.25, 9, 8.5],
        (c) => {
            for (const [x, w, tip] of [
                [-3.54, 5.3, 4.02],
                [-6.55, 2.95, 2.15]
            ]) {
                c.fillStyle = green;
                c.fillRect(x, tip - (tip < 3 ? 0.22 : 0.32), w, 0.4);
                c.fillStyle = red;
                c.fillRect(x, tip - (tip < 3 ? 0.66 : 0.76), w, 0.22);
                if (tip > 3) {
                    // Flap and aileron outlines follow the tapered trailing edge.
                    path(
                        c,
                        [
                            [-2.18, 0.91],
                            [-2.34, 3.98]
                        ],
                        '',
                        0.018
                    );
                    path(c, [
                        [-2.32, 1.02],
                        [-2.59, 3.25],
                        [-2.34, 3.25]
                    ]);
                    path(
                        c,
                        [
                            [-2.08, 0.98],
                            [-2.86, 0.98]
                        ],
                        '',
                        0.016
                    );
                    path(
                        c,
                        [
                            [0.44, 0.95],
                            [-0.14, 0.95],
                            [-0.14, 0.58]
                        ],
                        '',
                        0.018
                    );
                }
                for (const sign of [-1, 1]) {
                    c.save();
                    c.scale(1, sign);
                    const tail = tip < 3;
                    const end = tail ? -5.4 : -1.96;
                    const start = tail ? -4.42 : 0.14;
                    path(
                        c,
                        [
                            [start, 0.69],
                            [end, tip],
                            [end - 0.26, tip],
                            [start - 0.42, 0.69]
                        ],
                        '',
                        0.012
                    );
                    path(
                        c,
                        [
                            [tail ? -5.79 : -2.1, 0.68],
                            [tail ? -5.77 : -2.31, tip]
                        ],
                        '',
                        0.015
                    );
                    for (const z of tail ? [1.32, 1.94] : [1.32, 2.17, 3.2]) {
                        const ix =
                            start + ((end - start) * (z - 0.69)) / (tip - 0.69);
                        path(c, [
                            [ix, z],
                            [tail ? -6.1 : -2.95, z]
                        ]);
                        hatch(c, ix - 0.38, z + 0.04, 0.18, 0.12);
                    }
                    c.restore();
                }
            }
            // Viewed from below, each pair of stripes sweeps across the
            // duct and curves forward into the narrow white central channel.
            // Draw one side in metres and mirror it in the mesh UVs.
            c.save();
            c.scale(1, -1);
            c.fillStyle = green;
            c.beginPath();
            c.moveTo(1.17, 0.095);
            c.bezierCurveTo(0.35, 0.35, 0.16, 0.76, -0.29, 1.47);
            c.lineTo(-1.91, 4.08);
            c.lineTo(-2.68, 4.08);
            c.lineTo(-0.52, 0.53);
            c.bezierCurveTo(-0.21, 0.1, 0.33, 0.11, 1.17, 0.095);
            c.fill();
            c.beginPath();
            c.moveTo(-0.005, 0.124);
            c.bezierCurveTo(-0.91, 0.146, -0.95, 0.17, -1.07, 0.375);
            c.lineTo(-2.94, 3.39);
            c.lineTo(-2.83, 3.84);
            c.lineTo(-0.76, 0.41);
            c.quadraticCurveTo(-0.65, 0.19, -0.005, 0.124);
            c.fill();
            // The red centre spear opens near the trailing edge and forks
            // around the white area between the engines. Bleed across the
            // mirror line to keep filtering from tracing a pale seam.
            c.fillStyle = red;
            c.beginPath();
            c.moveTo(1.26, 0.018);
            c.lineTo(-1.85, 0.098);
            c.bezierCurveTo(-2.51, 0.135, -3.03, 0.34, -3.03, 0.88);
            c.lineTo(-4.33, 0.78);
            c.bezierCurveTo(-3.97, 0.24, -3.74, 0.15, -3.11, 0.1);
            c.lineTo(-3.11, -0.035);
            c.lineTo(1.26, -0.035);
            c.fill();
            // The two stabilator stripes curve inward under the engines,
            // leaving a slim white border around the red fork.
            c.fillStyle = green;
            c.beginPath();
            c.moveTo(-3.38, 0.067);
            c.bezierCurveTo(-4.08, 0.13, -4.21, 0.43, -4.52, 0.85);
            c.lineTo(-5.36, 2.18);
            c.lineTo(-5.68, 2.18);
            c.lineTo(-4.68, 0.43);
            c.bezierCurveTo(-4.48, 0.07, -4.25, 0.06, -3.38, 0.067);
            c.fill();
            c.beginPath();
            c.moveTo(-4.44, 0.07);
            c.quadraticCurveTo(-4.67, 0.1, -4.82, 0.37);
            c.lineTo(-5.87, 2.18);
            c.lineTo(-6.19, 2.18);
            c.lineTo(-5.03, 0.24);
            c.quadraticCurveTo(-4.95, 0.07, -4.44, 0.07);
            c.fill();
            for (const x of [-4.5, -3.74, -2.62, -1.7, -0.15, 1.02])
                path(
                    c,
                    [
                        [x, 0],
                        [x, 0.69]
                    ],
                    '',
                    0.007
                );
            hatch(c, -2, 0.17, 1.14, 0.29);
            path(
                c,
                [
                    [-2.25, 0.77],
                    [-2.45, 3.24]
                ],
                '',
                0.016
            );
            path(
                c,
                [
                    [-1.95, 0.76],
                    [-2.18, 3.88]
                ],
                '',
                0.014
            );
            c.fillStyle = '#81786d';
            c.fillRect(-6.19, -0.015, 0.44, 0.68);
            c.restore();
        },
        1536
    );
    return { body, fin, wings, ducts };
}
