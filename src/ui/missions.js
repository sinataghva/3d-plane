import {
    audioSettings,
    saveAudioSettings,
    bindMenuSounds,
    prepareLaunchSound,
    previewMusic,
    playMenuSound,
    launchCue
} from '../audio/menuAudio.js';
import { MISSIONS } from '../regions.js';
export { MISSIONS };
const missions = Object.values(MISSIONS).sort(
    (a, b) => (a.order ?? Infinity) - (b.order ?? Infinity)
);
/** @param {string|null} id */
export function missionFor(id) {
    return id && Object.hasOwn(MISSIONS, id)
        ? MISSIONS[/** @type {keyof typeof MISSIONS} */ (id)]
        : missions[0];
}
/** A navigation boundary releases WebGL, listeners, textures and pending flight tasks. */
export function selectFlight() {
    const query = new URLSearchParams(location.search);
    const requested = query.get('mission');
    if (requested && Object.hasOwn(MISSIONS, requested))
        return Promise.resolve(missionFor(requested));
    // Existing opt-in tooling and regression URLs retain their default experience.
    if (query.has('automation') || query.has('visual'))
        return Promise.resolve(missions[0]);
    document.body.classList.add('choosing-flight');
    const screen = document.createElement('main');
    screen.id = 'mission-select';
    const base = import.meta.env.BASE_URL;
    screen.innerHTML = `<div class="mission-scenes" aria-hidden="true"></div>
        <header class="mission-heading">
            <span class="game-wordmark"><img src="${base}icons/icon-192.png" alt="">Open Skies</span>
            <div class="mission-audio">
                <button id="menu-music" type="button"></button>
                <button id="menu-mute" type="button"></button>
            </div>
        </header>
        <section class="mission-brief" aria-live="polite"><span class="mission-kicker">Choose a flight</span><h1></h1><p class="mission-airfield"></p><p class="mission-aircraft"></p><button id="fly-button"></button></section>
        <div class="mission-cards" role="group" aria-label="Choose a flight experience"></div>
        <footer class="mission-footer">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · <a href="${base}data/terrain-attribution.md" target="_blank" rel="noreferrer">Elevation credits</a></footer>`;
    document.body.append(screen);
    bindMenuSounds(screen);
    /** The selector is part of the static picker template above. @param {string} selector */
    const part = (selector) =>
        /** @type {HTMLElement} */ (screen.querySelector(selector));
    const mute = part('#menu-mute');
    const music = part('#menu-music');
    const preferences = audioSettings();
    function showAudio() {
        music.textContent = preferences.music ? 'Music on' : 'Music off';
        music.setAttribute('aria-pressed', String(preferences.music));
        mute.textContent = preferences.muted ? 'Sound off' : 'Sound on';
        mute.setAttribute('aria-pressed', String(!preferences.muted));
    }
    showAudio();
    music.addEventListener('click', () => {
        preferences.music = !preferences.music;
        saveAudioSettings();
        showAudio();
        previewMusic(selected);
    });
    mute.addEventListener('click', () => {
        preferences.muted = !preferences.muted;
        saveAudioSettings();
        showAudio();
        previewMusic(selected);
        if (!preferences.muted) void playMenuSound('switch-click');
    });

    const pictures = part('.mission-scenes');
    const cards = part('.mission-cards');
    const fly = /** @type {HTMLButtonElement} */ (
        screen.querySelector('#fly-button')
    );
    let selected = missions[0];
    /** @param {number} index */
    function select(index) {
        selected = missions[index];
        const destination = selected.title.split(' · ')[0];
        part('h1').textContent = destination;
        part('.mission-airfield').textContent = selected.airfield;
        part('.mission-aircraft').textContent = selected.name;
        fly.textContent = 'Play ' + (selected.playLabel ?? destination);
        Array.from(cards.children).forEach((el, i) =>
            el.setAttribute('aria-pressed', String(i === index))
        );
        Array.from(pictures.children).forEach((el, i) =>
            el.classList.toggle('selected', i === index)
        );
        prepareLaunchSound(selected.aircraft);
        previewMusic(selected);
    }
    missions.forEach((mission, index) => {
        const picture = document.createElement('picture');
        const directory = `${base}previews/${mission.id}-loading/`;
        if ('portraitPreview' in mission) {
            const source = document.createElement('source');
            source.media = '(max-width: 600px) and (orientation: portrait)';
            source.srcset = directory + mission.portraitPreview + '.webp';
            picture.append(source);
        }
        const image = new Image();
        image.alt = '';
        picture.append(image);
        image.src = mission.preview
            ? directory + mission.preview + '.webp'
            : base + 'icons/icon-192.png';
        pictures.append(picture);
        const button = document.createElement('button');
        button.className = 'mission-card';
        button.dataset.mission = mission.id;
        button.setAttribute(
            'aria-description',
            mission.description ?? mission.name
        );
        const photo = new Image();
        photo.alt = '';
        photo.className = 'mission-photo';
        photo.src = mission.image
            ? base + 'previews/' + mission.image
            : image.src;
        const copy = document.createElement('span');
        copy.className = 'mission-copy';
        const code = document.createElement('small'),
            title = document.createElement('strong'),
            aircraft = document.createElement('span');
        code.textContent = mission.region.icao;
        title.textContent = mission.title.split(' · ')[0];
        aircraft.textContent = mission.name.split(' · ')[0];
        copy.append(title, aircraft, code);
        button.append(photo, copy);
        if (mission.badge) {
            const iran = mission.badge === 'iiaf';
            const emblem = new Image();
            emblem.className = 'mission-badge';
            emblem.alt = iran
                ? 'Imperial Iranian Air Force'
                : 'French Air and Space Force';
            emblem.src =
                base +
                'textures/' +
                (iran
                    ? 'golden-crown/iiaf-emblem.svg'
                    : 'air-forces/french-air-force.svg');
            button.append(emblem);
        }
        button.onclick = () => select(index);
        button.onkeydown = (e) => {
            if (e.altKey || e.ctrlKey || e.metaKey) return;
            const count = missions.length;
            let next;
            if (e.key === 'Home') next = 0;
            else if (e.key === 'End') next = count - 1;
            else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft')
                next = (index + count - 1) % count;
            else if (e.key === 'ArrowDown' || e.key === 'ArrowRight')
                next = (index + 1) % count;
            else return;
            e.preventDefault();
            select(next);
            const card = cards.children[next];
            if (card instanceof HTMLElement) card.focus();
        };
        cards.append(button);
    });
    select(0);
    // Audio can only start after a gesture, including on the default card.
    screen.addEventListener('keydown', () => previewMusic(selected), {
        once: true
    });
    screen.addEventListener('pointerdown', (event) => {
        if (event.target instanceof Element && !event.target.closest('button'))
            previewMusic(selected);
    });
    return new Promise((resolve) => {
        fly.onclick = () => {
            fly.disabled = true;
            previewMusic(selected, true);
            void playMenuSound(launchCue(selected.aircraft), true);
            screen.remove();
            document.body.classList.remove('choosing-flight');
            query.set('mission', selected.id);
            history.replaceState(null, '', `?${query}`);
            resolve(selected);
        };
    });
}
