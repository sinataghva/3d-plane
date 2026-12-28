/** @type {Record<string, {image: string, caption: string, detail: string}[]>} */
const SLIDES = {
    'al-dhafra': [
        {
            image: 'apron',
            caption: 'Provence Six · Runway 31L',
            detail: 'Five Rafales ahead. Follow P5 at 13 km/h, then turn left onto 31L toward the Gulf.'
        },
        {
            image: 'departure',
            caption: 'Defend your sector',
            detail: 'Hold M or tap the minimap for L16. Press Q or tap the radar range to zoom.'
        },
        {
            image: 'contact',
            caption: 'Visual contact',
            detail: 'Within 16 km, tap Lock then Launch, or press Space to search and again on lock.'
        }
    ],
    'saint-cyr': [
        {
            image: 'versailles',
            caption: 'Above Versailles',
            detail: 'Discover the palace and its gardens from the air.'
        },
        {
            image: 'cockpit',
            caption: 'Rain over Saint-Cyr',
            detail: 'Choose Rain in the Flight deck for a wet approach.'
        },
        {
            image: 'evening',
            caption: 'An evening at Saint-Cyr',
            detail: 'A quiet airfield, with room to wander.'
        }
    ],
    luxeuil: [
        {
            image: 'mirage-countryside',
            caption: 'Between the clouds',
            detail: 'Trace the rivers of Haute-Saône through gaps in the clouds.'
        },
        {
            image: 'mirage-afterburner',
            caption: 'Light the afterburner',
            detail: 'Start your departure from Luxeuil.'
        },
        {
            image: 'mirage-evening',
            caption: 'The evening flight',
            detail: 'Find your own route through the sunset.'
        }
    ],
    paris: [
        {
            image: 'rafale-display',
            caption: 'Le Bourget',
            detail: 'Depart in the Rafale C during the Paris Air Show.'
        },
        {
            image: 'athos',
            caption: 'Patrouille de France',
            detail: 'Take the lead and call the tricolour Éclatement.'
        },
        {
            image: 'seine',
            caption: 'The Seine at sunset',
            detail: 'Try Broken clouds at sunset for a pink sky over Paris.'
        }
    ],
    tehran: [
        {
            image: 'phantom-azadi',
            caption: 'Above Azadi Square',
            detail: 'Explore Tehran in the F-4 Phantom.'
        },
        {
            image: 'golden-crown',
            caption: 'Fly with Golden Crown',
            detail: 'Take command of the six-aircraft formation.'
        },
        {
            image: 'phantom-mountains',
            caption: 'Haze over the Alborz',
            detail: 'Watch the distant ridges fade into the evening haze.'
        }
    ]
};

/** Local in-game photography for the selected flight.
 * @param {HTMLElement} element
 * @param {{id: string, title: string}} mission
 */
export function createSceneryLoading(element, mission) {
    element.classList.add('flight-loading');
    element.setAttribute('role', 'region');
    const destination = mission.title.split(' · ')[0];
    element.setAttribute('aria-label', `Preparing ${destination} flight`);
    element.innerHTML = `<div class="flight-loading-slides" aria-hidden="true"></div>
        <header class="flight-loading-heading"><span>OPEN SKIES / FLIGHT EXPERIENCES</span><h1></h1></header>
        <button class="flight-loading-pause" type="button" aria-label="Pause slideshow" hidden>Pause slideshow</button>
        <footer class="flight-loading-footer"><div class="flight-loading-track" aria-hidden="true"><span></span></div><p role="status" aria-atomic="true"></p>
        <small>In-game views · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · <a href="${import.meta.env.BASE_URL}data/terrain-attribution.md" target="_blank" rel="noreferrer">Elevation credits</a></small></footer>`;
    const slides = /** @type {HTMLElement} */ (
        element.querySelector('.flight-loading-slides')
    );
    const status = /** @type {HTMLElement} */ (
        element.querySelector('[role="status"]')
    );
    const pause = /** @type {HTMLButtonElement} */ (
        element.querySelector('button')
    );
    const heading = /** @type {HTMLHeadingElement} */ (
        element.querySelector('h1')
    );
    heading.textContent = mission.title;
    status.textContent = `Loading ${destination} scenery…`;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    /** @type {Animation[]} */
    let animations = [];
    let disposed = false;
    let paused = false;
    const photographs = SLIDES[mission.id] || [];
    const start = photographs.length
        ? Math.floor(Math.random() * photographs.length)
        : 0;
    const ordered = [
        ...photographs.slice(start),
        ...photographs.slice(0, start)
    ];

    function updateMotion() {
        const still = reducedMotion.matches || paused;
        element.classList.toggle('is-still', reducedMotion.matches);
        for (const animation of animations) {
            if (still) animation.pause();
            else animation.play();
        }
        pause.hidden = reducedMotion.matches || animations.length === 0;
        pause.textContent = paused ? 'Play slideshow' : 'Pause slideshow';
        pause.setAttribute('aria-label', pause.textContent);
    }
    pause.onclick = () => {
        paused = !paused;
        updateMotion();
    };
    reducedMotion.addEventListener('change', updateMotion);
    updateMotion();

    // Load the opening photograph first; later images never block flight setup.
    async function loadSlides() {
        /** @type {HTMLElement[]} */
        const ready = [];
        for (const slide of ordered) {
            if (disposed) return;
            const frame = document.createElement('figure');
            frame.className = 'flight-loading-slide';
            const image = new Image();
            image.alt = '';
            image.decoding = 'async';
            image.fetchPriority = ready.length ? 'low' : 'high';
            const path = `${import.meta.env.BASE_URL}previews/${mission.id}-loading/${slide.image}`;
            const picture = document.createElement('picture');
            const portrait = document.createElement('source');
            portrait.media = '(orientation: portrait)';
            portrait.srcset = path + '-portrait.webp';
            // Keep phone-sized landscape views on the compact image, even at 3×.
            const wide = document.createElement('source');
            wide.media =
                '(min-width: 1921px), (min-width: 1024px) and (min-resolution: 1.5dppx)';
            wide.srcset = path + '-wide.webp';
            picture.append(portrait, wide, image);
            frame.append(picture);
            if (slide.image === 'golden-crown')
                image.style.objectPosition = 'center';
            image.src = path + '.webp';
            const caption = document.createElement('figcaption');
            const title = document.createElement('h2');
            title.textContent = slide.caption;
            const detail = document.createElement('p');
            detail.textContent = slide.detail;
            caption.append(title, detail);
            frame.append(caption);
            slides.append(frame);
            try {
                await image.decode();
            } catch {
                frame.remove();
                continue;
            }
            if (disposed) return;
            if (!ready.length) frame.classList.add('is-first');
            ready.push(frame);
            if (reducedMotion.matches) return;
        }
        if (disposed || ready.length < 2 || reducedMotion.matches) return;
        const duration = ready.length * 3000;
        const fade = 400 / duration;
        animations = ready.map((frame, index) =>
            frame.animate(
                [
                    { opacity: 0, offset: 0 },
                    { opacity: 1, offset: fade },
                    { opacity: 1, offset: 1 / ready.length },
                    { opacity: 0, offset: 1 / ready.length + fade },
                    { opacity: 0, offset: 1 }
                ],
                {
                    duration,
                    delay: index * 3000 - 400,
                    iterations: Infinity,
                    fill: 'both'
                }
            )
        );
        updateMotion();
    }
    void loadSlides();

    return {
        /** Let the browser paint the current stage before the next setup task.
         * @param {string} [message]
         */
        async paint(message) {
            if (message) status.textContent = message;
            await new Promise((resolve) => {
                let frame = 0;
                const finish = () => {
                    clearTimeout(fallback);
                    cancelAnimationFrame(frame);
                    resolve(undefined);
                };
                // A backgrounded page may stop receiving animation frames.
                const fallback = setTimeout(finish, document.hidden ? 0 : 50);
                if (!document.hidden)
                    frame = requestAnimationFrame(() => setTimeout(finish, 0));
            });
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            for (const animation of animations) animation.cancel();
            reducedMotion.removeEventListener('change', updateMotion);
            element.remove();
        }
    };
}
