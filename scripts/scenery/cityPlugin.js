import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
    compress,
    publishChart,
    publishMap,
    publishPublic,
    publishRegion
} from './productionAssets.mjs';
import { openChart } from './chartArchive.mjs';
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
    let root = 'cities',
        publicDir;
    const assets = new Map();
    const filesByRegion = new Map();
    const charts = new Map();
    for (const { id, delivery } of regions) {
        if (delivery?.root !== 'cities') continue;
        charts.set(
            prefix(delivery.version) + id + '/',
            openChart('data/' + id + '/cache', delivery.version)
        );
    }
    return {
        name: 'streamed-cities',
        config(_, { command }) {
            // Keep the source chart ID (also used by lane data), with a
            // separate namespace for the production encoding and indexes.
            if (command === 'build')
                root =
                    'cities/' +
                    digest(
                        ['scripts/scenery/production*.mjs'],
                        process.versions.zlib
                    );
            return {
                build: { copyPublicDir: false },
                define: {
                    'import.meta.env.VITE_SCENERY_ROOT': JSON.stringify(root),
                    'import.meta.env.VITE_CITY_PATH': JSON.stringify(
                        root + '/' + shared + '/'
                    ),
                    'import.meta.env.VITE_REGION_CATALOG': JSON.stringify(
                        JSON.stringify(regions)
                    )
                }
            };
        },
        configResolved(config) {
            publicDir = config.publicDir;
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
                const files = globSync(pattern, { cwd: folder });
                filesByRegion.set(
                    id,
                    files.map((name) => name.split('/').at(-1))
                );
                for (const name of files)
                    assets.set(prefix(version) + name, folder + name);
            }
        },
        configureServer(server) {
            server.middlewares.use('/3d-plane/cities/', (req, res, next) => {
                const name = 'cities/' + req.url.slice(1).split('?')[0];
                for (const [root, archive] of charts)
                    if (name.startsWith(root))
                        return archive.response(name.slice(root.length), res);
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
            // Keep the compiler inputs in the source tree. Production always
            // uses the packed life layers. Overture and paged terrain also
            // supply their own elevation and downloadable ODbL database.
            for (const region of regions) {
                const { id, provider, sources, delivery } = region;
                files.push(id + '/' + sources.credits);
                if (delivery?.terrain || provider === 'overture') continue;
                files.push(id + '/' + sources.elevation);
                if (provider === 'seine') files.push(id + '/seine.json');
            }
            for (const name of files) {
                const json = name.endsWith('.json');
                const bytes = readFileSync('data/' + name);
                this.emitFile({
                    type: 'asset',
                    fileName: 'data/' + name + (json ? '.gz' : ''),
                    source: json ? compress(bytes) : bytes
                });
            }
        },
        writeBundle({ dir: output }) {
            publishPublic(publicDir, output);
            for (const { id, version } of jobs) {
                const subdir = id === '@shared' ? '' : id + '/';
                publishRegion(
                    id,
                    dir(version) + subdir,
                    join(output, root, version, subdir),
                    filesByRegion.get(id)
                );
            }
            for (const { id, delivery } of regions) {
                if (delivery?.root !== 'cities') continue;
                const archive = charts.get(prefix(delivery.version) + id + '/');
                publishChart(
                    id,
                    archive,
                    join(output, root, delivery.version, id)
                );
            }
            for (const region of regions) {
                publishMap(
                    region,
                    join(output, root, region.version, region.id)
                );
            }
        }
    };
}
