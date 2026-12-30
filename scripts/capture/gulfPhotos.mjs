// The development inspection tool places the player in the shipping scene
// without changing the catalog mission, its aircraft or the streamed terrain.
/* global window, draftFlight, departureTest, gulfGame, planeAutomation, provence */
import { createShipping } from '../../src/scenery/gulfShipping.js';

const ships = createShipping(96);

// Positive angles orbit clockwise from the nose. Width is the horizontal
// field in metres at the jet. x and y place the subject within the crop.
function frame(angle, elevation, range, width, x, y) {
    return { angle, elevation, range, width, x, y };
}

const views = {
    card: frame(-32, 14, 28, 21, 0.53, 0.6),
    apron: frame(163, 9, 43, 28, 0.44, 0.53),
    'apron-portrait': frame(172, 13, 39, 22, 0.46, 0.54),
    departure: frame(228, 4, 29, 34, 0.55, 0.475),
    'departure-portrait': frame(222, 3, 29, 24, 0.5, 0.4),
    contact: frame(40, 18, 25, 36, 0.385, 0.415),
    'contact-portrait': frame(53, 18, 25, 25, 0.46, 0.37),
    'gulf-patrol': frame(210, 14, 28, 41, 0.59, 0.43),
    'gulf-patrol-portrait': frame(218, 13, 28, 25, 0.48, 0.4)
};

const patrols = {
    card: {
        ship: ships[0],
        bearing: 111,
        range: 480,
        cross: 80,
        agl: 150,
        heading: 258,
        roll: 0.25
    },
    departure: {
        ship: ships[0],
        bearing: 57,
        range: 905,
        cross: 60,
        agl: 126,
        heading: 23,
        roll: -0.31
    },
    'gulf-patrol': {
        ship: ships[1],
        bearing: 105,
        range: 666,
        cross: 20,
        agl: 295,
        heading: 64,
        roll: -0.33
    }
};

export async function gulfPhoto(page, origin, shot) {
    const portrait = shot.endsWith('-portrait');
    const name = shot.replace(/-portrait$/, '');
    const view = views[shot];
    if (!view) throw new Error('Unknown Gulf photo: ' + shot);
    const time =
        name === 'departure'
            ? 'sunset'
            : name === 'apron'
              ? 'afternoon'
              : 'day';
    await page.routeWebSocket('**/*', () => {});
    // Start the real mission with the same optional inspection module used
    // by the geography viewer. Only this Playwright page uses this entry.
    await page.route(/\/src\/launch\.js(\?.*)?$/, (route) =>
        route.fulfill({
            contentType: 'text/javascript',
            body: `
            import './ui/styles.css';
            import {beginCityStartup} from './flight/cityStartup.js';
            import {startApp} from './main.js';
            import {missionFor} from './missions/catalog.js';
            import * as inspection from './automation/draftFlight.js';
            const mission = missionFor('al-dhafra');
            await startApp(mission, null, beginCityStartup(mission.id), inspection);
        `
        })
    );
    await page.goto(
        `${origin}/3d-plane/?mission=al-dhafra&seed=2026&automation=1&renderer=webgpu&quality=ultra&weather=scattered&time=${time}`
    );
    await page.waitForFunction(
        () => window.draftFlight && window.gulfGame,
        null,
        { timeout: 60000 }
    );
    await page.addStyleTag({
        content:
            'body * { visibility: hidden !important } #canvas-container canvas[data-backend] { visibility: visible !important }'
    });
    await page.evaluate(
        async ({ name, view, patrol, portrait }) => {
            const { world, camera } = departureTest;
            const rad = Math.PI / 180;
            if (patrol) {
                const { ship, bearing, range, cross, agl, heading, roll } =
                    patrol;
                const a = bearing * rad;
                const { latitude: lat, longitude: lon } =
                    world.frame.geographic({
                        x: ship.x - range * Math.sin(a) + cross * Math.cos(a),
                        z: ship.z + range * Math.cos(a) + cross * Math.sin(a)
                    });
                await draftFlight.move({ lat, lon, agl, heading, speed: 210 });
                planeAutomation.setControls({
                    roll,
                    throttle: 1,
                    boost: name === 'departure'
                });
                await planeAutomation.stepAsync({ seconds: 0.4 });
            } else if (name === 'contact') {
                // Use the first live drone. Keep the simulation paused while the
                // correct height page streams in, then line up for the fly-by.
                await planeAutomation.stepAsync({ seconds: 1 / 60 });
                const d = gulfGame.stats().state.drones[0];
                const heading = 160;
                const a = (heading + view.angle + 180) * rad;
                const cross = portrait ? 3 : 9;
                const x = d.x + 8 * Math.sin(a) - cross * Math.cos(a);
                const z = d.z - 8 * Math.cos(a) - cross * Math.sin(a);
                const { latitude: lat, longitude: lon } =
                    world.frame.geographic({ x, z });
                await world.elevationStream.prepare([{ x, z }], { x, z });
                const agl = d.y - world.height(x, z) + (portrait ? 1.8 : 0);
                await draftFlight.move({
                    lat,
                    lon,
                    agl,
                    heading,
                    speed: 210,
                    track: true
                });
            }
            const { angle, elevation, range, width, x, y } = view;
            provence.inspect({
                angle,
                elevation,
                range,
                height: name === 'apron' ? 0.6 : 0,
                subject: 'pilot'
            });
            const { innerWidth: w, innerHeight: h } = window;
            camera.zoom =
                (2 * range * Math.tan((camera.fov * rad) / 2) * w) / h / width;
            camera.setViewOffset(w, h, w * (0.5 - x), h * (0.5 - y), w, h);
        },
        { name, view, patrol: patrols[name], portrait }
    );
    await page.waitForFunction(
        (name) => {
            if (name === 'contact') return gulfGame.stats().actors.drones > 0;
            if (name === 'departure' || name === 'gulf-patrol')
                return departureTest.shipping?.stats().wakes > 0;
            return provence.stats().pilot;
        },
        name,
        { timeout: 15000 }
    );
    // Let the streamed buildings, ground textures and aircraft fades settle.
    await page.waitForTimeout(2200);
}
