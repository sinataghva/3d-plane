import * as THREE from 'three';
import { storeGeometry, storeMarkings } from './storeGeometry.js';

/** Shared by the rack and the released Mk 82. The game's +X axis points forward. */
export function createBombGeometry() {
    const olive = 0x60643e,
        skirt = 0x727553,
        joint = 0x333829,
        band = 0xe6b338,
        metal = 0x918e79;
    return storeGeometry(
        [
            [-0.976, 0, joint],
            [-0.976, 0.037, joint],
            [-1.004, 0.04, metal],
            [-1.004, 0.053, skirt],
            [-0.99, 0.057, skirt],
            [-0.84, 0.067, skirt],
            [-0.58, 0.116, skirt],
            [-0.523, 0.122, skirt],
            [-0.516, 0.121, joint],
            [-0.506, 0.121, joint],
            [-0.5, 0.124, olive],
            [-0.37, 0.135, olive],
            [-0.16, 0.14, olive],
            [0.285, 0.14, olive],
            [0.47, 0.135, olive],
            [0.603, 0.123, olive],
            [0.604, 0.123, band],
            [0.678, 0.111, band],
            [0.679, 0.111, olive],
            [0.79, 0.088, olive],
            [0.91, 0.053, olive],
            [0.946, 0.037, olive],
            [0.95, 0.034, joint],
            [0.956, 0.033, metal],
            [1.01, 0.028, metal],
            [1.041, 0.016, metal],
            [1.047, 0, joint]
        ],
        [
            {
                color: skirt,
                outline: [
                    [-1.023, 0.048],
                    [-0.99, 0.222],
                    [-0.87, 0.222],
                    [-0.555, 0.109],
                    [-0.58, 0.086],
                    [-0.885, 0.048]
                ]
            }
        ]
    );
}

export function createBombModel() {
    const model = new THREE.Mesh(
        createBombGeometry(),
        new THREE.MeshStandardMaterial({
            vertexColors: true,
            map: storeMarkings('MK 82'),
            roughness: 0.68,
            metalness: 0.16
        })
    );
    model.name = 'Mk 82';
    return model;
}
