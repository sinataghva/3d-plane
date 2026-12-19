import { expect, test, vi } from 'vitest';
import { createMouseLook } from './mouseLook.js';

test('Mouse capture respects escape, click to resume, and TV exit', () => {
    const page = new globalThis.EventTarget(),
        canvas = new globalThis.EventTarget(),
        keyboard = new globalThis.EventTarget();
    page.body = { classList: { toggle: vi.fn() } };
    const events = new globalThis.AbortController();
    const lock = (target) => {
        page.pointerLockElement = target;
        page.dispatchEvent(new globalThis.Event('pointerlockchange'));
    };
    canvas.requestPointerLock = vi.fn(async () => lock(canvas));
    page.exitPointerLock = () => lock(null);
    keyboard.matchMedia = () => ({ matches: true });
    vi.stubGlobal('document', page);
    vi.stubGlobal('window', keyboard);
    try {
        const mouse = createMouseLook(canvas, events.signal, vi.fn());
        mouse.update(true);
        expect(mouse.locked()).toBe(true);
        page.exitPointerLock();
        mouse.update(true);
        expect(mouse.free).toBe(true);
        expect(mouse.panning).toBe(false);
        expect(page.body.classList.toggle).toHaveBeenLastCalledWith(
            'range-mouse-look',
            false
        );
        expect(mouse.locked()).toBe(false);
        canvas.dispatchEvent(
            Object.assign(new globalThis.Event('pointerdown'), {
                pointerType: 'mouse',
                button: 0
            })
        );
        expect(mouse.locked()).toBe(true);
        expect(mouse.free).toBe(false);
        expect(mouse.panning).toBe(true);
        expect(page.body.classList.toggle).toHaveBeenLastCalledWith(
            'range-mouse-look',
            true
        );
        mouse.update(false);
        expect(mouse.locked()).toBe(false);
        mouse.update(true);
        expect(mouse.locked()).toBe(true);
        events.abort();
        expect(mouse.locked()).toBe(false);
    } finally {
        vi.unstubAllGlobals();
    }
});

test.each(['missing', 'denied', 'delayed'])(
    'Mouse fallback handles %s capture and restores the cursor on Esc',
    (mode) => {
        const page = new globalThis.EventTarget();
        const canvas = new globalThis.EventTarget();
        const keyboard = new globalThis.EventTarget();
        const events = new globalThis.AbortController();
        page.body = { classList: { toggle: vi.fn() } };
        keyboard.matchMedia = () => ({ matches: true });
        page.exitPointerLock = vi.fn(() => {
            page.pointerLockElement = null;
            page.dispatchEvent(new globalThis.Event('pointerlockchange'));
        });
        if (mode === 'denied')
            canvas.requestPointerLock = () =>
                Promise.reject(new Error('denied'));
        if (mode === 'delayed') canvas.requestPointerLock = vi.fn();
        vi.stubGlobal('document', page);
        vi.stubGlobal('window', keyboard);
        try {
            const mouse = createMouseLook(canvas, events.signal, vi.fn());
            mouse.update(true);
            expect(mouse.panning).toBe(true);
            expect(mouse.locked()).toBe(false);
            keyboard.dispatchEvent(
                Object.assign(new globalThis.Event('keydown'), {
                    key: 'Escape'
                })
            );
            if (mode === 'delayed') {
                page.pointerLockElement = canvas;
                page.dispatchEvent(new globalThis.Event('pointerlockchange'));
                expect(page.exitPointerLock).toHaveBeenCalledOnce();
            }
            expect(mouse.free).toBe(true);
            expect(mouse.panning).toBe(false);
            canvas.dispatchEvent(
                Object.assign(new globalThis.Event('pointerdown'), {
                    pointerType: 'mouse',
                    button: 0
                })
            );
            expect(mouse.panning).toBe(true);
            expect(mouse.free).toBe(false);
            events.abort();
            expect(page.body.classList.toggle).toHaveBeenLastCalledWith(
                'range-mouse-look',
                false
            );
        } finally {
            vi.unstubAllGlobals();
        }
    }
);
