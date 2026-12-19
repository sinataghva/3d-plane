// Pointer lock delivers relative motion even after the physical mouse has
// crossed a screen edge. Esc always leaves the cursor free until a click.
/** @param {HTMLCanvasElement} canvas @param {AbortSignal} signal
 * @param {()=>void} clearEdge */
export function createMouseLook(canvas, signal, clearEdge) {
    const fine = window.matchMedia('(pointer: fine)');
    let active = false,
        captured = false,
        free = false;
    const locked = () => document.pointerLockElement === canvas;
    const hideCursor = (/** @type {boolean} */ hide) =>
        document.body.classList.toggle('range-mouse-look', hide);
    const release = () => {
        hideCursor(false);
        if (locked()) document.exitPointerLock();
        clearEdge();
    };
    function capture() {
        if (!active || !fine.matches) return;
        free = false;
        hideCursor(true);
        if (locked() || !canvas.requestPointerLock) return;
        // Sandboxed embeds and older browsers can deny lock. Keep ordinary
        // motion and edge panning available in that case.
        try {
            void canvas.requestPointerLock()?.catch(() => {});
        } catch {
            /* Legacy synchronous denial. */
        }
    }
    document.addEventListener(
        'pointerlockchange',
        () => {
            clearEdge();
            if (captured && !locked() && active) {
                free = true;
                hideCursor(false);
            }
            captured = locked();
            // The browser may finish a pending request after Esc or a view change.
            if (captured && (!active || free)) release();
        },
        { signal }
    );
    canvas.addEventListener(
        'pointerdown',
        (e) => {
            if (e.pointerType === 'mouse' && e.button === 0) capture();
        },
        { signal }
    );
    window.addEventListener(
        'keydown',
        (e) => {
            if (active && e.key === 'Escape' && fine.matches) {
                free = true;
                release();
            }
        },
        { signal }
    );
    signal.addEventListener('abort', release, { once: true });
    return {
        locked,
        get panning() {
            return active && fine.matches && !free;
        },
        get free() {
            return free;
        },
        /** @param {boolean} enabled */
        update(enabled) {
            if (active === enabled) return;
            active = enabled;
            free = false;
            if (enabled) capture();
            else release();
        }
    };
}
