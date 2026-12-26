import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
    cpSync,
    createReadStream,
    existsSync,
    globSync,
    readFileSync
} from 'node:fs';
import { readRegions, regionSources } from './regions.mjs';

// Each region owns its cache key. Flight descriptions and preview choices
// are bundled in the picker but do not invalidate immutable geographic assets.
function digest(patterns, settings = '') {
    const hash = createHash('sha256').update(settings);
    for (const file of globSync(patterns).sort())
        hash.update(file).update(readFileSync(file));
    return hash.digest('hex').slice(0, 16);
}

export function cityPlugin() {
    const common = digest([
        'scripts/scenery/{rural.mjs,roads.mjs,buildings.mjs,citySources.js,regions.mjs,prepare-cities.mjs,collisionPages.mjs,featureDirectory.mjs,groundPages.mjs}',
        'src/{map,scenery}/*.js'
    ]);
    const shared = digest([
        'scripts/scenery/{rural.mjs,mobile-aircraft.mjs}',
        'public/aircraft/{rafale.glb,day.webp}'
    ]);
    const regions = readRegions().map(({ flights, ...region }) => {
        if (region.delivery)
            return { ...region, flights, version: region.delivery.version };
        const inputs = regionSources(region).map(
            (name) => 'data/' + region.id + '/' + name
        );
        const layers = region.provider === 'overture';
        if (region.provider === 'seine')
            inputs.push('public/paris-detail/{buildings.json,b-*.gz}');
        if (layers)
            inputs.push(
                'scripts/scenery/tehranLayers.mjs',
                'data/' + region.id + '/*.{gz,png}',
                'data/' +
                    region.id +
                    '/{relief,sports,building-style,bus-platforms,portal-junctions,structure-access}.json'
            );
        const version = digest(
            inputs,
            common +
                JSON.stringify(region) +
                (layers ? (process.env.TEHRAN_LAYERS ?? 'default') : '')
        );
        return { ...region, flights, version };
    });
    const jobs = [
        { id: '@shared', version: shared },
        ...regions.filter((r) => !r.delivery)
    ];
    const dir = (version) => 'node_modules/.cache/open-skies/' + version + '/';
    const prefix = (version) => 'cities/' + version + '/';
    const assets = new Map();
    return {
        name: 'streamed-cities',
        config() {
            return {
                define: {
                    'import.meta.env.VITE_CITY_PATH': JSON.stringify(
                        prefix(shared)
                    ),
                    'import.meta.env.VITE_REGION_CATALOG': JSON.stringify(
                        JSON.stringify(regions)
                    )
                }
            };
        },
        buildStart() {
            for (const { id, version } of jobs) {
                const folder = dir(version);
                if (
                    !existsSync(folder + 'version') ||
                    readFileSync(folder + 'version', 'utf8') !== version
                )
                    execFileSync(
                        process.execPath,
                        ['scripts/scenery/prepare-cities.mjs', version, id],
                        { stdio: 'inherit' }
                    );
                const pattern =
                    id === '@shared'
                        ? '{grain.gz,day.png,rafale.glb}'
                        : id + '/*.{gz,webp}';
                for (const name of globSync(pattern, { cwd: folder }))
                    assets.set(prefix(version) + name, folder + name);
            }
        },
        configureServer(server) {
            server.middlewares.use('/3d-plane/cities/', (req, res, next) => {
                const name = 'cities/' + req.url.slice(1).split('?')[0];
                const path = assets.get(name);
                if (!path) return next();
                res.setHeader(
                    'Content-Type',
                    name.endsWith('.webp')
                        ? 'image/webp'
                        : name.endsWith('.png')
                          ? 'image/png'
                          : 'application/octet-stream'
                );
                createReadStream(path).on('error', next).pipe(res);
            });
        },
        generateBundle() {
            const files = ['terrain-attribution.md'];
            for (const region of regions)
                for (const name of region.delivery?.terrain
                    ? [region.sources.credits]
                    : regionSources(region))
                    files.push(region.id + '/' + name);
            for (const name of files)
                this.emitFile({
                    type: 'asset',
                    fileName: 'data/' + name,
                    source: readFileSync('data/' + name)
                });
        },
        writeBundle({ dir: output }) {
            for (const [name, path] of assets)
                cpSync(path, output + '/' + name);
        }
    };
}
