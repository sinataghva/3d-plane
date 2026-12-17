import {
    audioSettings,
    saveAudioSettings,
    bindMenuSounds,
    prepareLaunchSound,
    previewMusic,
    playMenuSound,
    launchCue
} from '../audio/menuAudio.js';
/** Shared mission metadata; only the selected scenery is fetched. */
export const MISSIONS = {
    'saint-cyr': {
        id: 'saint-cyr',
        aircraft: 'cessna',
        title: 'Saint-Cyr · Versailles',
        airfield: 'Saint-Cyr · LFPZ',
        map: 'saint-cyr/map.json',
        elevation: 'saint-cyr/elevation.json',
        image: 'saint-cyr.png',
        preview: 'sunset-approach',
        name: 'Robin DR400',
        description: 'A quiet departure, royal gardens, and room to wander.',
        traits: ['Relaxed pace', 'Gentle handling', 'Sightseeing']
    },
    paris: {
        id: 'paris',
        aircraft: 'rafale',
        title: 'Paris Air Show · Le Bourget',
        airfield: 'Le Bourget · LFPB',
        map: 'paris/map.json',
        elevation: 'paris/elevation.json',
        image: 'paris.png',
        preview: 'rafale-eiffel',
        portraitPreview: 'rafale-eiffel-portrait',
        name: 'Rafale · Patrouille de France Alpha Jets',
        description: 'Take off in the Rafale or lead the Patrouille de France.',
        traits: ['Air show', 'Formation flying', 'Sightseeing']
    },
    tehran: {
        id: 'tehran',
        aircraft: 'phantom',
        title: 'Tehran · Mehrabad',
        airfield: 'Mehrabad · OIII',
        map: 'tehran/map.json',
        elevation: 'tehran/elevation.json',
        image: 'tehran.png',
        preview: 'phantom-stadium',
        portraitPreview: 'phantom-stadium-portrait',
        name: 'F-4 Phantom · Golden Crown F-5s',
        description:
            'Depart Mehrabad in the F-4, or take command of the Golden Crown F-5 formation.',
        traits: ['Twin-engine jet', 'Imperial Iranian livery', 'Free flight']
    },
    luxeuil: {
        id: 'luxeuil',
        aircraft: 'mirage',
        title: 'Luxeuil · Haute-Saône',
        airfield: 'Luxeuil · LFSX',
        map: 'luxeuil/map.json',
        elevation: 'luxeuil/elevation.json',
        image: 'luxeuil.png',
        preview: 'mirage-evening',
        name: 'Mirage 2000',
        description:
            'Light the afterburner and explore the foothills of the Vosges.',
        traits: ['Jet speed', 'Responsive handling', 'Navigation']
    }
};
/** @param {string|null} id */
export function missionFor(id) {
    return id && Object.hasOwn(MISSIONS, id)
        ? MISSIONS[/** @type {keyof typeof MISSIONS} */ (id)]
        : MISSIONS['saint-cyr'];
}
/** A navigation boundary releases WebGL, listeners, textures and pending flight tasks. */
export function selectFlight() {
    const query = new URLSearchParams(location.search);
    const requested = query.get('mission');
    if (requested && Object.hasOwn(MISSIONS, requested))
        return Promise.resolve(missionFor(requested));
    // Existing opt-in tooling and regression URLs retain their default experience.
    if (query.has('automation') || query.has('visual'))
        return Promise.resolve(MISSIONS['saint-cyr']);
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
        previewMusic(selected.aircraft);
    });
    mute.addEventListener('click', () => {
        preferences.muted = !preferences.muted;
        saveAudioSettings();
        showAudio();
        previewMusic(selected.aircraft);
        if (!preferences.muted) void playMenuSound('switch-click');
    });

    const missions = [
        MISSIONS['saint-cyr'],
        MISSIONS.luxeuil,
        MISSIONS.tehran,
        MISSIONS.paris
    ];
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
        fly.textContent =
            'Play ' + (selected.id === 'paris' ? 'Paris' : destination);
        Array.from(cards.children).forEach((el, i) =>
            el.setAttribute('aria-pressed', String(i === index))
        );
        Array.from(pictures.children).forEach((el, i) =>
            el.classList.toggle('selected', i === index)
        );
        prepareLaunchSound(selected.aircraft);
        previewMusic(selected.aircraft);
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
        image.src = directory + mission.preview + '.webp';
        pictures.append(picture);
        const button = document.createElement('button');
        button.className = 'mission-card';
        button.dataset.mission = mission.id;
        button.setAttribute('aria-description', mission.description);
        button.innerHTML = `<img class="mission-photo" src="${base}previews/${mission.image}" alt=""><span class="mission-copy"><small>${mission.airfield.split(' · ')[1]}</small><strong>${mission.title.split(' · ')[0]}</strong></span>`;
        if (mission.id !== 'saint-cyr') {
            const iran = mission.id === 'tehran';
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
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const next =
                (index + (e.key === 'ArrowRight' ? 1 : -1) + missions.length) %
                missions.length;
            select(next);
            const card = cards.children[next];
            if (card instanceof HTMLElement) card.focus();
        };
        cards.append(button);
    });
    select(0);
    // Audio can only start after a gesture, including on the default card.
    screen.addEventListener('keydown', () => previewMusic(selected.aircraft), {
        once: true
    });
    screen.addEventListener('pointerdown', (event) => {
        if (event.target instanceof Element && !event.target.closest('button'))
            previewMusic(selected.aircraft);
    });
    return new Promise((resolve) => {
        fly.onclick = () => {
            fly.disabled = true;
            previewMusic(selected.aircraft, true);
            void playMenuSound(launchCue(selected.aircraft), true);
            screen.remove();
            document.body.classList.remove('choosing-flight');
            query.set('mission', selected.id);
            history.replaceState(null, '', `?${query}`);
            resolve(selected);
        };
    });
}
