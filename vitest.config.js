import { configDefaults, defineConfig } from 'vitest/config';

import { readCatalog } from './scripts/missions.mjs';

const { regions, missions } = readCatalog();
export default defineConfig({
    define: {
        'import.meta.env.VITE_MISSION_CATALOG': JSON.stringify(
            JSON.stringify(missions)
        ),
        'import.meta.env.VITE_REGION_CATALOG': JSON.stringify(
            JSON.stringify(regions)
        )
    },
    test: { exclude: [...configDefaults.exclude, 'note/**'] }
});
