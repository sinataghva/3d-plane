import './ui/styles.css';
import './ui/missionPicker.css';
import { selectFlight } from './ui/missions.js';
import { useCurrentBuild } from './ui/buildUpdate.js';
import { setupMobileViewport } from './ui/mobileViewport.js';
import {
    isWebGLAvailable,
    showRuntimeFallback
} from './rendering/runtimeFallback.js';

setupMobileViewport();
async function launch() {
    if (!(await useCurrentBuild())) return;
    if (!isWebGLAvailable()) {
        showRuntimeFallback('WebGL is not available in this browser.');
        return;
    }
    const mission = await selectFlight();
    const { startApp, reportRuntimeError } = await import('./main.js');
    await startApp(mission).catch(reportRuntimeError);
}
launch().catch((error) => {
    console.error(error);
    showRuntimeFallback('The flight could not be opened.');
});
