// Import one reviewed revision, with the original normalized local inputs.
import { basename, dirname, join } from 'node:path';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { argv } from 'node:process';
import { gunzipSync } from 'node:zlib';
import { saveChart } from '../chartArchive.mjs';

const source = realpathSync(argv[2] ?? 'note/adhafra/pack');
const version = basename(dirname(source));
if (basename(source) !== 'gulf' || !/^[a-f0-9]{64}$/.test(version))
    throw Error('Expected <version>/gulf chart directory');
const root = 'data/gulf';
mkdirSync(root, { recursive: true });
saveChart(source, join(root, 'cache'), version);
for (const [name, file] of [
    ['map', 'map'],
    ['overview', 'elevation']
]) {
    writeFileSync(
        join(root, file + '.json'),
        gunzipSync(readFileSync(join(source, name + '.gz')))
    );
}
