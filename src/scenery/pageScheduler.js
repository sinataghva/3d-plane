// Admit requests until their response bodies finish. Flight and map clients
// share this queue but cannot occupy the last two safety slots. Client caches
// own their AbortControllers, retries and memory reservations.
/** @typedef {'safety'|'flight'|'detail'|'map'} Priority */
/** @typedef {{priority: Priority, start:()=>void, cancel:()=>void}} Task */
const order = ['safety', 'flight', 'detail', 'map'];
const slots = 10,
    limit = 48;

export function createPageScheduler() {
    /** @type {Task[]} */
    const queue = [];
    let active = 0,
        maps = 0;
    function pump() {
        while (active < slots && queue.length) {
            const job = queue[0];
            if (job.priority !== 'safety' && active >= slots - 2) break;
            if (job.priority === 'map' && maps >= 2) break;
            queue.shift();
            job.start();
        }
    }
    /** @template T
     * @param {Priority} priority
     * @param {AbortSignal|undefined} signal
     * @param {()=>Promise<T>} run
     * @returns {Promise<T>} */
    function schedule(priority, signal, run) {
        return new Promise((resolve, reject) => {
            if (signal?.aborted) return reject(signal.reason);
            const task = {
                priority,
                cancel() {
                    signal?.removeEventListener('abort', task.cancel);
                    const i = queue.indexOf(task);
                    if (i !== -1) queue.splice(i, 1);
                    reject(
                        signal?.reason ?? Error('Scenery request queue full')
                    );
                },
                async start() {
                    signal?.removeEventListener('abort', task.cancel);
                    active++;
                    if (priority === 'map') maps++;
                    try {
                        resolve(await run());
                    } catch (error) {
                        reject(error);
                    } finally {
                        active--;
                        if (priority === 'map') maps--;
                        pump();
                    }
                }
            };
            signal?.addEventListener('abort', task.cancel, { once: true });
            const rank = order.indexOf(priority);
            const i = queue.findIndex(
                (job) => order.indexOf(job.priority) > rank
            );
            if (i < 0) queue.push(task);
            else queue.splice(i, 0, task);
            if (queue.length > limit) queue[limit].cancel();
            pump();
        });
    }
    return {
        schedule,
        stats: () => ({
            pageActive: active,
            pageQueued: queue.length,
            mapActive: maps
        })
    };
}
const shared = createPageScheduler();
export const schedulePage = shared.schedule;
export const pageStats = shared.stats;
