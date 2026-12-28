import { sources } from './tiles.mjs';
import { openRaster, bakeTerrain } from '../terrainPack.mjs';
import { argv } from 'node:process';
import { log } from 'node:console';
const base = argv[2] ?? 'note/adhafra';
const { grid, shoreline } = sources(base);
const source = openRaster(base + '/terrain/ground.f32', grid);
try {
    log(bakeTerrain(base + '/work', grid, source.sample, { shoreline }));
} finally {
    source.close();
}
