import { fileURLToPath, URL } from 'node:url';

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
