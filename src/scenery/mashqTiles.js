import * as THREE from 'three';

// One small, locally drawn atlas per facade. Use place names on the inscription
// bands rather than attempting to transcribe incomplete historical texts.
/** @param {THREE.Mesh} mesh @param {string} id */
export function addMashqTiles(mesh, id) {
    if (
        typeof document === 'undefined' ||
        !['sardar', 'shahrbani'].includes(id)
    )
        return;
    const canvas = document.createElement('canvas');
    const gate = id === 'sardar';
    canvas.width = 1024;
    canvas.height = gate ? 1024 : 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    /** @type {number[]} */ const vertices = [];
    /** @type {number[]} */ const uv = [];
    const panel = (x = 0, y = 0, z = 0, w = 1, h = 1, row = 0) => {
        const v = 1 - (128 * row) / canvas.height;
        for (const [a, b] of [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 0],
            [1, 1],
            [0, 1]
        ]) {
            vertices.push(x + (a - 0.5) * w, y + b * h, z);
            uv.push(a * 0.996 + 0.002, v - (126 - 124 * b) / canvas.height);
        }
    };
    const rosette = (x = 0, y = 0, r = 1) => {
        ctx.save();
        ctx.translate(x, y);
        for (let i = 0; i < 8; i++) {
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = i % 2 ? '#f8c46b' : '#67cec9';
            ctx.beginPath();
            ctx.ellipse(0, -0.55 * r, r * 0.18, r * 0.44, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.fillStyle = '#be4c47';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    };
    const inscription = (label = '', row = 0) => {
        ctx.save();
        ctx.translate(0, row * 128);
        ctx.fillStyle = '#1b3168';
        ctx.fillRect(0, 0, 1024, 128);
        ctx.strokeStyle = '#e7d5a5';
        ctx.lineWidth = 5;
        ctx.strokeRect(7, 7, 1010, 114);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = 'rtl';
        ctx.font = 'bold 80px serif';
        ctx.fillStyle = '#fff5d4';
        ctx.fillText(label, 512, 60, 662);
        for (const x of [70, 155, 869, 954]) rosette(x, 64, 36);
        ctx.restore();
    };
    if (gate) {
        inscription('سردر باغ ملی');
        inscription('میدان مشق', 1);
        panel(0, 16.04, 3.37, 9.12, 0.84);
        panel(0, 10.39, 3.39, 10.86, 0.63, 1);
        for (const s of [-1, 1]) {
            panel(s * 8.9, 8.32, 3.59, 7.15, 0.85, 4);
            panel(s * 3.93, 11.25, 3.35, 0.76, 4.52, 5);
            panel(s * 2.52, 11.11, 3.51, 1.66, 0.35, 4);
            panel(s * 8.9, 9.17, 3.61, 7.15, 0.96, 2);
            panel(s * 7.4, 6.64, 3.14, 3.57, 1.57, 3);
        }
        // Interlocking floral borders. The narrow pilaster panels use a
        // rotated strip so the blossoms keep their proportions.
        ctx.fillStyle = '#153662';
        ctx.fillRect(0, 512, 1024, 256);
        for (let i = 0; i < 16; i++) {
            const x = i * 64 + 32;
            ctx.strokeStyle = i % 2 ? '#e7d4a0' : '#70c9b0';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.ellipse(x, 576, 54, 45, i % 2 ? 0.55 : -0.55, 0, Math.PI * 2);
            ctx.stroke();
            rosette(x, 576, i % 2 ? 25 : 32);
        }
        ctx.save();
        ctx.translate(512, 640);
        ctx.scale(5, 0.16);
        for (let i = 0; i < 6; i++) rosette(0, 62 + i * 133, 58);
        ctx.restore();
        panel(0, 16.9, 3.53, 9.7, 0.44, 4);
        // Mountain and cypress panels above the smaller arches.
        ctx.fillStyle = '#7bc3cb';
        ctx.fillRect(0, 256, 1024, 256);
        {
            ctx.save();
            ctx.translate(0, 256);
            ctx.fillStyle = '#ffe290';
            ctx.beginPath();
            ctx.arc(512, 48, 35, 0, Math.PI * 2);
            ctx.fill();
            for (let i = 0; i < 9; i++) {
                const x = i * 128;
                ctx.fillStyle = i % 2 ? '#a56a6c' : '#516689';
                ctx.beginPath();
                ctx.moveTo(x - 150, 106);
                ctx.lineTo(x, 18 + (i % 3) * 15);
                ctx.lineTo(x + 150, 106);
                ctx.fill();
            }
            ctx.fillStyle = '#94a351';
            ctx.fillRect(0, 91, 1024, 37);
            for (let j = 0; j < 14; j++) {
                const x = 58 + j * 70;
                ctx.fillStyle = '#155c55';
                ctx.beginPath();
                ctx.ellipse(x, 84, 12, 32, 0, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.lineWidth = 9;
            ctx.strokeStyle = '#f9dfa5';
            ctx.strokeRect(0, 3, 1024, 122);
            for (const x of [50, 974]) rosette(x, 64, 46);
            ctx.restore();
        }
        // Crossed standards above the two side doors.
        ctx.save();
        ctx.translate(512, 384);
        ctx.scale(3.5, 1);
        ctx.fillStyle = '#2e6683';
        ctx.fillRect(-150, 0, 300, 128);
        for (const s of [-1, 1]) {
            ctx.save();
            ctx.translate(s * 3, 98);
            ctx.rotate(s * 0.78);
            ctx.fillStyle = '#edc67f';
            ctx.fillRect(-2, -125, 4, 135);
            ['#39845f', '#f4e3bf', '#ad4546'].forEach((color, i) => {
                ctx.fillStyle = color;
                ctx.fillRect(s > 0 ? 0 : -65, -96 + i * 15, 65, 15);
            });
            ctx.restore();
        }
        rosette(0, 71, 22);
        ctx.restore();
    } else {
        inscription('وزارت امور خارجه');
        panel(0, 17.33, 10.24, 8.1, 1.05);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(vertices, 3)
    );
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.computeVertexNormals();
    const detail = new THREE.Mesh(
        geometry,
        new THREE.MeshLambertMaterial({
            map: texture,
            emissiveMap: texture,
            emissive: 0x888888
        })
    );
    detail.name = 'Mashq Square tile panels';
    mesh.add(detail);
}
