import { PerspectiveCamera, Vector4 } from 'three';
import { createTV } from './maverick.js';

// An independent, passive repeater. Showing the picture must never pan, zoom
// or lock the full-screen camera. Copy only a small viewport before the normal
// scene draw replaces it, so there is no full-size second framebuffer.
/** @param {(x:number,z:number)=>number} height */
export function createCockpitTV(height) {
    const tv = createTV(height);
    const camera = new PerspectiveCamera(27, 1, 0.1, 150000);
    const viewport = new Vector4(),
        scissor = new Vector4();
    const screen = document.createElement('canvas');
    screen.width = screen.height = 192;
    const c = screen.getContext('2d');
    let next = 0;
    /** @param {import('three').WebGLRenderer} renderer @param {import('three').Scene} scene @param {import('three').Object3D} airplane @param {boolean} enabled */
    return function preview(renderer, scene, airplane, enabled) {
        if (!c || !enabled) {
            next = 0;
            return null;
        }
        const now = performance.now();
        if (now < next) return screen;
        next = now + 125;
        // Show the same initial field of view as opening the TV at this instant.
        tv.reset();
        tv.update(camera, airplane, 0);
        renderer.getViewport(viewport);
        renderer.getScissor(scissor);
        const clipped = renderer.getScissorTest();
        const shadows = renderer.shadowMap.autoUpdate;
        const size = Math.min(
            screen.width,
            renderer.domElement.width,
            renderer.domElement.height
        );
        const side = size / renderer.getPixelRatio();
        try {
            renderer.shadowMap.autoUpdate = false;
            renderer.setViewport(0, 0, side, side);
            renderer.setScissor(0, 0, side, side);
            renderer.setScissorTest(true);
            tv.render(renderer, scene, camera);
            // The native WebGPU viewport starts at the top of the canvas.
            // WebGL's origin is at the bottom. Copy only the rendered square.
            c.filter = 'grayscale(1) contrast(1.35) brightness(0.85)';
            c.drawImage(
                renderer.domElement,
                0,
                scene.userData.gpu ? 0 : renderer.domElement.height - size,
                size,
                size,
                0,
                0,
                192,
                192
            );
            c.filter = 'none';
            c.globalCompositeOperation = 'multiply';
            c.fillStyle = '#78ffab';
            c.fillRect(0, 0, 192, 192);
            c.globalCompositeOperation = 'source-over';
        } finally {
            renderer.setViewport(viewport);
            renderer.setScissor(scissor);
            renderer.setScissorTest(clipped);
            renderer.shadowMap.autoUpdate = shadows;
        }
        return screen;
    };
}
