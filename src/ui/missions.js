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
        name: 'Light aircraft',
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
    screen.innerHTML = `<header class="mission-heading"><span class="eyebrow">OPEN SKIES</span><h1>Where will you fly?</h1></header>
        <div class="mission-cards" role="group" aria-label="Choose a flight experience"></div>
        <footer class="mission-footer"><p id="mission-selection" aria-live="polite"></p><button id="fly-button">Fly Saint-Cyr →</button><small>© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · <a href="${import.meta.env.BASE_URL}data/terrain-attribution.md" target="_blank" rel="noreferrer">Elevation credits</a></small></footer>`;
    document.body.append(screen);
    let selected = MISSIONS['saint-cyr'];
    for (const mission of [
        MISSIONS['saint-cyr'],
        MISSIONS.luxeuil,
        MISSIONS.tehran,
        MISSIONS.paris
    ]) {
        const button = document.createElement('button');
        button.className = 'mission-card';
        button.dataset.mission = mission.id;
        button.setAttribute('aria-pressed', String(mission === selected));
        const [destination, region] = mission.title.split(' · ');
        button.innerHTML = `<span class="mission-photo"><img src="${import.meta.env.BASE_URL}previews/${mission.image}" alt=""/></span>
            <span class="mission-copy"><span class="mission-icao">${mission.airfield.split(' · ')[1]}</span><h2>${destination}</h2><span class="mission-region">${region}</span><span class="mission-aircraft">${mission.name}</span></span>`;

        const badge =
            mission.id === 'luxeuil' || mission.id === 'paris'
                ? {
                      file: 'air-forces/french-air-force.svg',
                      label: 'French Air and Space Force'
                  }
                : mission.id === 'tehran'
                  ? {
                        file: 'golden-crown/iiaf-emblem.svg',
                        label: 'Imperial Iranian Air Force'
                    }
                  : null;
        if (badge) {
            const emblem = document.createElement('span');
            emblem.className = 'mission-badge';
            emblem.setAttribute('role', 'img');
            emblem.setAttribute('aria-label', badge.label);
            emblem.style.backgroundImage = `url("${import.meta.env.BASE_URL}textures/${badge.file}")`;
            button.querySelector('.mission-copy')?.append(emblem);
        }
        button.onclick = () => {
            selected = mission;
            screen
                .querySelectorAll('.mission-card')
                .forEach((el) =>
                    el.setAttribute('aria-pressed', String(el === button))
                );
            const label = document.getElementById('mission-selection');
            if (label) label.textContent = mission.description;
            const fly = document.getElementById('fly-button');
            if (fly)
                fly.textContent = `Fly ${mission.id === 'paris' ? 'Paris' : destination} →`;
        };
        screen.querySelector('.mission-cards')?.append(button);
        if (mission === selected) button.click();
    }
    return new Promise((resolve) => {
        const fly = /** @type {HTMLButtonElement} */ (
            document.getElementById('fly-button')
        );
        fly.onclick = () => {
            fly.disabled = true;
            screen.remove();
            document.body.classList.remove('choosing-flight');
            query.set('mission', selected.id);
            history.replaceState(null, '', `?${query}`);
            resolve(selected);
        };
    });
}
