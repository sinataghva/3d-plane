import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
    cpSync,
    createReadStream,
    existsSync,
    globSync,
    readFileSync
} from 'node:fs';

// The dev server and Pages build consume the same immutable output. Cache
// outside public/ so previous builds never accumulate in the deployment.
export function cityPlugin() {
    const hash = createHash('sha256').update(
        process.env.TEHRAN_LAYERS ?? 'default'
    );
    for (const file of globSync([
        'scripts/scenery/{rural.mjs,citySources.js,tehranLayers.mjs,prepare-cities.mjs,mobile-aircraft.mjs}',
        'src/{map,scenery}/*.js',
        'data/{paris,tehran,luxeuil,saint-cyr}/*.{json,png,gz}',
        'public/aircraft/{rafale.glb,day.webp}'
    ]).sort()) {
        hash.update(file).update(readFileSync(file));
    }
    const version = hash.digest('hex').slice(0, 16);
    const dir = 'node_modules/.cache/open-skies/' + version + '/';
    const prefix = 'cities/' + version + '/';
    return {
        name: 'streamed-cities',
        config() {
            return {
                define: {
                    'import.meta.env.VITE_CITY_PATH': JSON.stringify(prefix)
                }
            };
        },
        buildStart() {
            if (!existsSync(dir + 'version'))
                execFileSync(
                    process.execPath,
                    ['scripts/scenery/prepare-cities.mjs', version],
                    { stdio: 'inherit' }
                );
        },
        configureServer(server) {
            server.middlewares.use('/3d-plane/' + prefix, (req, res, next) => {
                const name = req.url.slice(1).split('?')[0];
                if (
                    !/^(?:(?:paris|tehran|luxeuil|saint-cyr)\/[a-z\d,-]+\.(?:gz|webp)|grain\.gz|rafale\.glb|day\.png)$/.test(
                        name
                    ) ||
                    !existsSync(dir + name)
                )
                    return next();
                res.setHeader(
                    'Content-Type',
                    name.endsWith('.webp')
                        ? 'image/webp'
                        : name.endsWith('.png')
                          ? 'image/png'
                          : 'application/octet-stream'
                );
                createReadStream(dir + name)
                    .on('error', next)
                    .pipe(res);
            });
        },
        writeBundle({ dir: output }) {
            cpSync(dir, output + '/' + prefix, { recursive: true });
        }
    };
}
