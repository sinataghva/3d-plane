import { configDefaults, defineConfig } from 'vitest/config';

import { readRegions } from './scripts/scenery/regions.mjs';
export default defineConfig({
    define: {
        'import.meta.env.VITE_REGION_CATALOG': JSON.stringify(
            JSON.stringify(readRegions())
        )
    },
    test: { exclude: [...configDefaults.exclude, 'note/**'] }
});
