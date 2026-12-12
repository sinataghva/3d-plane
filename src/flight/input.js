import { isJet } from '../aircraft/capabilities.js';
/**
 * @typedef {'w'|'s'|'a'|'d'|'arrowLeft'|'arrowRight'|'arrowUp'|'arrowDown'|'space'|'boost'|'brake'} ButtonKey
 * @typedef {object} KeyboardState
 * @property {boolean} [brake]
 * @property {boolean} [boost]
 * @property {boolean} w
 * @property {boolean} s
 * @property {boolean} a
 * @property {boolean} d
 * @property {boolean} arrowLeft
 * @property {boolean} arrowRight
 * @property {boolean} arrowUp
 * @property {boolean} arrowDown
 * @property {boolean} space
 * @property {boolean} [smokeOn]
 * @property {number} [formationPresses]
 * @property {number} [bombPresses]
 * @property {number} stickRoll
 * @property {number} stickPitch
 * @property {number} [stickRudder]
 */
/** @type {Record<string, ButtonKey>} */
const KEY_BINDINGS = {
    brake: 'brake',
    boost: 'boost',
    w: 'w',
    s: 's',
    a: 'a',
    d: 'd',
    arrowleft: 'arrowLeft',
    arrowright: 'arrowRight',
    arrowup: 'arrowUp',
    arrowdown: 'arrowDown',
    ' ': 'space'
};
const STICK_DEADZONE = 0.18;
const STICK_ROLL_AUTHORITY = 0.46;
const STICK_PITCH_AUTHORITY = 0.34;

/** @param {number} value @param {number} authority */
export function applyStickCurve(value, authority) {
    const magnitude = Math.min(1, Math.abs(value));
    if (magnitude <= STICK_DEADZONE) return 0;
    const curved = (magnitude - STICK_DEADZONE) / (1 - STICK_DEADZONE);
    return Math.sign(value) * curved * curved * authority;
}

/** Independent input sources prevent one released finger/key cancelling another. */
export function createInputController(aircraft = 'cessna') {
    /** @type {KeyboardState} */
    const state = {
        formationPresses: 0,
        bombPresses: 0,
        brake: false,
        boost: false,
        w: false,
        s: false,
        a: false,
        d: false,
        arrowLeft: false,
        arrowRight: false,
        arrowUp: false,
        arrowDown: false,
        space: false,
        smokeOn: false,
        stickRoll: 0,
        stickPitch: 0
    };
    /** @type {Set<ButtonKey>} */
    const keys = new Set();
    /** @type {Map<number, ButtonKey>} */
    const pointers = new Map();
    /** @type {number | null} */
    let stickPointer = null;
    const sync = () => {
        const wasPressed = state.space;
        for (const key of new Set(Object.values(KEY_BINDINGS)))
            state[key] = keys.has(key) || [...pointers.values()].includes(key);
        if (aircraft === 'rafale' && state.space && !wasPressed)
            state.formationPresses = (state.formationPresses || 0) + 1;
        if (aircraft === 'phantom' && state.space && !wasPressed)
            state.bombPresses = Math.min(6, (state.bombPresses || 0) + 1);
        if (aircraft === 'cessna' && state.space && !wasPressed)
            state.smokeOn = !state.smokeOn;
    };
    return {
        state,
        /** @param {string} key @param {boolean} pressed */
        key(key, pressed) {
            const name = key.toLowerCase();
            const mapped = Object.hasOwn(KEY_BINDINGS, name)
                ? KEY_BINDINGS[name]
                : undefined;
            if (!mapped) return false;
            if (pressed) keys.add(mapped);
            else keys.delete(mapped);
            sync();
            return true;
        },
        /** @param {number} id @param {ButtonKey} key */
        pressPointer(id, key) {
            pointers.set(id, key);
            sync();
        },
        /** @param {number} id */
        releasePointer(id) {
            pointers.delete(id);
            sync();
        },
        /** @param {number} id */
        beginStick(id) {
            if (stickPointer !== null) return false;
            stickPointer = id;
            return true;
        },
        /** @param {number} id @param {number} x @param {number} y */
        moveStick(id, x, y) {
            if (id !== stickPointer) return false;
            state.stickRoll = applyStickCurve(
                x,
                isJet(aircraft) ? 1 : STICK_ROLL_AUTHORITY
            );
            state.stickPitch = applyStickCurve(
                y,
                isJet(aircraft) ? 1 : STICK_PITCH_AUTHORITY
            );
            return true;
        },
        /** @param {number} id */
        releaseStick(id) {
            if (id !== stickPointer) return false;
            stickPointer = null;
            state.stickRoll = state.stickPitch = 0;
            return true;
        },
        reset() {
            state.bombPresses = 0;
            state.formationPresses = 0;
            state.smokeOn = false;
            keys.clear();
            pointers.clear();
            stickPointer = null;
            state.stickRoll = state.stickPitch = 0;
            sync();
        }
    };
}

/** @param {EventTarget | null} target */
export function isEditableTarget(target) {
    return (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
            ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName))
    );
}

/** @returns {KeyboardState} */
export function createKeyboardState(aircraft = 'cessna') {
    const input = createInputController(aircraft);
    const buttons = [
        ...document.querySelectorAll('#touch-controls [data-key]')
    ].filter((node) => node instanceof HTMLElement);
    const stick = document.querySelector('[data-stick]');
    const knob = stick?.querySelector('.stick-knob');
    const resetStickVisual = () => {
        if (stick instanceof HTMLElement) {
            stick.dataset.active = 'false';
            stick.dataset.x = stick.dataset.y = '0';
        }
        if (knob instanceof HTMLElement) knob.style.translate = '0 0';
    };
    const refreshButtons = () => {
        for (const button of buttons) {
            const key = /** @type {ButtonKey} */ (button.dataset.key);
            const active =
                aircraft === 'cessna' && key === 'space'
                    ? input.state.smokeOn
                    : input.state[key];
            button.dataset.active = active ? 'true' : 'false';
            if (aircraft === 'cessna' && key === 'space')
                button.setAttribute('aria-pressed', String(active));
        }
    };
    const clear = () => {
        input.reset();
        refreshButtons();
        resetStickVisual();
    };
    window.addEventListener('jet-brake', (event) => {
        input.key('brake', Boolean(Reflect.get(event, 'detail')));
    });
    window.addEventListener('jet-boost', (event) => {
        input.key('boost', Boolean(Reflect.get(event, 'detail')));
    });
    window.addEventListener('flight-input-clear', clear);
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) clear();
    });
    // Pointer clicks operate game buttons without leaving keyboard focus behind.
    // Keep normal focus/navigation for actual form inputs and keyboard users.
    document.addEventListener('mousedown', (event) => {
        if (event.button !== 0 || !(event.target instanceof Element)) return;
        const button = event.target.closest('button, [role="button"]');
        if (!(button instanceof HTMLElement)) return;
        event.preventDefault();
        if (document.activeElement instanceof HTMLElement)
            document.activeElement.blur();
    });
    document.addEventListener('click', (event) => {
        if (!event.detail || !(event.target instanceof Element)) return;
        const button = event.target.closest('button, [role="button"]');
        if (button instanceof HTMLElement) {
            button.blur();
            // showModal() can autofocus another button during the same click.
            const active = document.activeElement;
            if (
                active instanceof HTMLElement &&
                active.matches('button, [role="button"]')
            )
                active.blur();
        }
    });
    // Space belongs to flight, even if a toolbar button was focused previously.
    // Capture it before the minimap's keyboard handler or native button activation.
    for (const type of ['keydown', 'keyup']) {
        window.addEventListener(
            type,
            (event) => {
                if (
                    !(event instanceof KeyboardEvent) ||
                    event.code !== 'Space' ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.altKey ||
                    document.querySelector('dialog[open]') ||
                    document.body.classList.contains('choosing-flight') ||
                    document.body.classList.contains('photo-mode')
                )
                    return;
                const target = event.target;
                if (
                    target instanceof HTMLElement &&
                    (target.isContentEditable ||
                        /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
                )
                    return;
                event.preventDefault();
                event.stopPropagation();
                if (
                    target instanceof HTMLElement &&
                    target.closest('button, [role="button"]')
                )
                    target.blur();
                if (
                    !event.repeat ||
                    (aircraft !== 'phantom' && aircraft !== 'rafale')
                )
                    input.key(' ', type === 'keydown');
                refreshButtons();
            },
            { capture: true }
        );
    }
    window.addEventListener('keydown', (event) => {
        if (
            document.body.classList.contains('settings-open') ||
            isEditableTarget(event.target) ||
            event.metaKey ||
            event.ctrlKey ||
            event.altKey ||
            ((aircraft === 'phantom' || aircraft === 'rafale') &&
                event.code === 'Space' &&
                event.repeat)
        )
            return;
        if (input.key(event.code === 'Space' ? ' ' : event.key, true))
            event.preventDefault();
        refreshButtons();
    });
    window.addEventListener('keyup', (event) => {
        if (
            input.key(event.code === 'Space' ? ' ' : event.key, false) &&
            !isEditableTarget(event.target)
        )
            event.preventDefault();
        refreshButtons();
    });
    for (const button of buttons) {
        const key = button.dataset.key;
        if (
            !key ||
            !Object.values(KEY_BINDINGS).includes(
                /** @type {ButtonKey} */ (key)
            )
        )
            continue;
        button.addEventListener('pointerdown', (event) => {
            event.preventDefault();
            button.setPointerCapture(event.pointerId);
            input.pressPointer(event.pointerId, /** @type {ButtonKey} */ (key));
            refreshButtons();
        });
        const release = (/** @type {PointerEvent} */ event) => {
            input.releasePointer(event.pointerId);
            refreshButtons();
        };
        button.addEventListener('pointerup', release);
        button.addEventListener('pointercancel', release);
        button.addEventListener('lostpointercapture', release);
    }
    if (stick instanceof HTMLElement) {
        // iOS can recognize double-tap page zoom despite pointer-event
        // preventDefault and touch-action. Cancel native touch defaults on
        // this pointer-driven control, including the final tap release.
        for (const type of [
            'touchstart',
            'touchmove',
            'touchend',
            'dblclick'
        ]) {
            stick.addEventListener(
                type,
                (event) => {
                    event.preventDefault();
                },
                {
                    passive: false
                }
            );
        }
        const move = (/** @type {PointerEvent} */ event) => {
            const rect = stick.getBoundingClientRect();
            const radius = rect.width / 2;
            const maxTravel = radius * 0.62;
            if (!maxTravel) return;
            const rawX = event.clientX - rect.left - radius;
            const rawY = event.clientY - rect.top - radius;
            const scale = Math.min(
                1,
                maxTravel / (Math.hypot(rawX, rawY) || 1)
            );
            const x = rawX * scale,
                y = rawY * scale;
            if (!input.moveStick(event.pointerId, x / maxTravel, y / maxTravel))
                return;
            event.preventDefault();
            stick.dataset.active = 'true';
            stick.dataset.x = (x / maxTravel).toFixed(2);
            stick.dataset.y = (y / maxTravel).toFixed(2);
            if (knob instanceof HTMLElement)
                knob.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
        };
        stick.addEventListener('pointerdown', (event) => {
            event.preventDefault();
            if (!input.beginStick(event.pointerId)) return;
            stick.setPointerCapture(event.pointerId);
            move(event);
        });
        stick.addEventListener('pointermove', move);
        const release = (/** @type {PointerEvent} */ event) => {
            if (input.releaseStick(event.pointerId)) resetStickVisual();
        };
        stick.addEventListener('pointerup', release);
        stick.addEventListener('pointercancel', release);
        stick.addEventListener('lostpointercapture', release);
    }
    return input.state;
}
