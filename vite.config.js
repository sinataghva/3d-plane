import { fileURLToPath, URL } from 'node:url';

import { execFileSync } from 'node:child_process';

import { readCatalog } from './scripts/missions.mjs';
import { cityPlugin } from './scripts/scenery/cityPlugin.js';
import { defineConfig } from 'vite';

const { regions, missions } = readCatalog();
const buildId =
    process.env.GITHUB_SHA ||
    execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

export default defineConfig({
    base: '/3d-plane/',
    define: {
        'import.meta.env.VITE_MISSION_CATALOG': JSON.stringify(
            JSON.stringify(missions)
        )
    },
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
        cityPlugin(regions),
        {
            name: 'local-flight-draft',
            apply: 'serve',
            configureServer(server) {
                // Use the ordinary Vite static file checks. Missing pages must
                // return 404 rather than the SPA entry point.
                const prefix = server.config.base + '__draft/local/gulf/';
                server.middlewares.use((req, res, next) => {
                    if (!req.url?.startsWith(prefix)) return next();
                    const name = req.url.slice(prefix.length);
                    if (
                        !/^(?:[\w-]+\/)*[\w,.-]+\.(?:json|webp|gz|bin)$/.test(
                            name
                        )
                    ) {
                        res.writeHead(404).end();
                        return;
                    }
                    req.url = server.config.base + 'note/adhafra/pack/' + name;
                    req.headers.accept = 'application/octet-stream';
                    res.setHeader('Cache-Control', 'no-store');
                    next();
                });
            }
        },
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
        strictPort: true,
        // Generated drafts can contain hundreds of thousands of pages.
        // Requests bypass the cache, so no watcher or HMR work is needed.
        watch: {
            ignored: ['**/note/adhafra/{work,pack,revisions,previous-*}/**']
        }
    },
    preview: {
        host: '127.0.0.1',
        port: 4173,
        strictPort: true
    }
});
