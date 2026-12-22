import { fileURLToPath, URL } from 'node:url';

import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

import { cityPlugin } from './scripts/scenery/cityPlugin.js';
import { defineConfig } from 'vite';

const buildId =
    process.env.GITHUB_SHA ||
    execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

export default defineConfig({
    base: '/3d-plane/',
    build: {
        rolldownOptions: {
            input: {
                main: fileURLToPath(new URL('./index.html', import.meta.url)),
                goldenCrown: fileURLToPath(
                    new URL('./golden-crown.html', import.meta.url)
                )
            }
        }
    },
    plugins: [
        cityPlugin(),
        {
            name: 'build-version',
            transformIndexHtml(html) {
                return html.replace(
                    '</head>',
                    `    <meta name="open-skies-build" content="${buildId}" />\n    </head>`
                );
            }
        },
        {
            name: 'local-scenery-data',
            generateBundle() {
                // Keep the original downloadable maps at their published URLs.
                // Large-city flights request the versioned cityPlugin assets.
                for (const file of [
                    'paris/map.json',
                    'paris/seine.json',
                    'paris/life.json',
                    'tehran/life.json',
                    'luxeuil/life.json',
                    'saint-cyr/life.json',
                    'paris/elevation.json',
                    'paris/fabric.png',
                    'tehran/map.json',
                    'tehran/README.md',
                    'tehran/elevation.json',
                    'tehran/map-pois.json',
                    'luxeuil/map.json',
                    'luxeuil/elevation.json',
                    'saint-cyr/map.json',
                    'saint-cyr/elevation.json',
                    'terrain-attribution.md'
                ]) {
                    this.emitFile({
                        type: 'asset',
                        fileName: `data/${file}`,
                        source: readFileSync(
                            new URL(`./data/${file}`, import.meta.url)
                        )
                    });
                }
            }
        }
    ],
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url))
        }
    },
    server: {
        host: '127.0.0.1',
        port: 5173,
        strictPort: true
    },
    preview: {
        host: '127.0.0.1',
        port: 4173,
        strictPort: true
    }
});
