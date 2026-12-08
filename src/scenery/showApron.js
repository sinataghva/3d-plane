import { exhibitBuilder } from '../aircraft/exhibitGeometry.js';
// Scale the temporary stanchions and visitors in metres so the cargo door and
// walking lane retain a believable scale beside a 53 m transport.
export function visitorLane() {
    const b = exhibitBuilder();
    const people = [
        [-2, 0.3],
        [0.2, 0],
        [1.2, -0.6],
        [3.3, 0.3],
        [5.3, -0.35],
        [6.3, -0.1],
        [8.7, 0.3],
        [10.1, 0.4],
        [12.4, 0],
        [14.5, -0.4]
    ];
    for (let i = 0; i < people.length; i++) {
        const [x, z] = people[i],
            h = i % 4 === 0 ? 1.54 : 1.75,
            shirt = [0x495869, 0xb55a45, 0xd3c6a9, 0x557972, 0x5c698f][i % 5];
        for (const s of [-1, 1]) {
            b.box(
                [x + s * 0.095, h * 0.23, z],
                [0.14, h * 0.43, 0.18],
                0x414955
            );
            b.box([x + s * 0.21, h * 0.57, z], [0.09, h * 0.32, 0.12], shirt);
        }
        b.oval([x, h * 0.61, z], [0.2, h * 0.23, 0.13], shirt);
        b.oval(
            [x, h * 0.91, z],
            [0.13, 0.16, 0.13],
            [0xb88b6d, 0xcba080, 0x986f58][i % 3]
        );
    }
    for (const z of [-1.4, 1.4]) {
        for (let x = -3; x <= 15; x += 3)
            b.cylinder([x, 0.53, z], 0.05, 0.045, 1.06, 0x939ca0);
        b.box([6, 0.87, z], [18, 0.05, 0.05], 0x344964);
    }
    return b.finish('Apron visitor queue');
}
