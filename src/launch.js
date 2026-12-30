import { beginCityStartup } from './flight/cityStartup.js';
import './ui/styles.css';
import './ui/missionPicker.css';
import './ui/flightDeck.css';
import './ui/mobileHud.css';
import { createSceneryLoading } from './ui/sceneryLoading.js';
import { finishLaunchSound, stopMenuMusic } from './audio/menuAudio.js';
import { selectFlight } from './ui/missionPicker.js';
import { useCurrentBuild } from './ui/buildUpdate.js';
import { setupMobileViewport } from './ui/mobileViewport.js';
import {
    isWebGLAvailable,
    showRuntimeFallback
} from './rendering/runtimeFallback.js';

setupMobileViewport();
async function launch() {
    if (!(await useCurrentBuild())) return;
    if (!(isSecureContext && 'gpu' in navigator) && !isWebGLAvailable()) {
        showRuntimeFallback(
            'WebGPU and WebGL 2 are unavailable in this browser.'
        );
        return;
    }
    const draft =
        import.meta.env.DEV &&
        new URLSearchParams(location.search).get('draft') === 'gulf'
            ? await import('./automation/draftFlight.js')
            : null;
    const mission = draft ? await draft.draftMission() : await selectFlight();
    const startup = beginCityStartup(mission.id, mission.region);
    if (startup.menu) {
        location.replace(import.meta.env.BASE_URL);
        return;
    }
    const element = document.getElementById('scenery-loading');
    const loading = element ? createSceneryLoading(element, mission) : null;
    try {
        const { startApp, reportRuntimeError } = await import('./main.js');
        await startApp(mission, loading, startup, draft).catch(
            reportRuntimeError
        );
    } catch (error) {
        startup.finish();
        loading?.dispose();
        finishLaunchSound();
        throw error;
    }
}
launch().catch((error) => {
    stopMenuMusic();
    console.error(error);
    showRuntimeFallback('The flight could not be opened.');
});
