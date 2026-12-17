import { MathUtils } from 'three';

// Shared arcade Mach reference; this is not an altitude-dependent atmosphere.
export const MACH_REFERENCE_SPEED = 343;

/** Smooth drag acceleration in m/s². Clean afterburning level flight naturally
 * approaches Mach 1.8 for the Rafale and Mach 2 for the other jets.
 * Dives can exceed that equilibrium without a speed clamp.
 * Coefficients are gameplay tuning, not a measured Mirage performance curve.
 * @param {number} speed speed in m/s
 * @param {{gear:number,gForce:number,rudder:number,airborne:boolean,rafale?:import('./physics.js').PlaneState['rafale']}} configuration */
export function jetDrag(speed, { gear, gForce, rudder, airborne, rafale }) {
    const mach = Math.max(0, speed) / MACH_REFERENCE_SPEED;
    const transonic = Math.max(0, Math.min(1, (mach - 0.8) / 0.25));
    const waveDrag = 7 * transonic * transonic * (3 - 2 * transonic);
    const supersonicDrag = 4 * Math.max(0, mach - 1.6) ** 2;
    const extension = Math.max(0, Math.min(1, gear));
    // Leave approach speeds alone. Above 324 km/h the extended gear
    // quickly consumes thrust, with bounded drag even in a fast dive.
    const surfaceDrag = rafale
        ? 0.000018 * speed * speed +
          extension *
              MathUtils.lerp(
                  0.00015 * speed * speed,
                  24,
                  MathUtils.smoothstep(speed, 90, 175)
              )
        : (0.000018 + extension * 0.00015) * speed * speed;
    // Keep ordinary turns agile, but make sustained maximum pulls costly.
    const extraDrag = rafale
        ? 10 * Math.max(0, mach - 1) ** 2 +
          0.6 * Math.max(0, gForce - 5) ** 2 +
          0.5 *
              (rafale.canard ** 2 +
                  rafale.leftElevon ** 2 +
                  rafale.rightElevon ** 2)
        : 0;
    return (
        extraDrag +
        surfaceDrag +
        waveDrag +
        supersonicDrag +
        (airborne
            ? 0.9 +
              Math.max(0, gForce * gForce - 1) * (rafale ? 0.187 : 0.22) +
              Math.abs(rudder) * speed * 0.025
            : 1.8)
    );
}
