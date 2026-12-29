// Local chart reference points (latitude, longitude), projected once into the
// active scenery frame. Positions refer to port areas rather than individual berths.
/** @type {[string, number, number][]} */
export const gulfPorts = [
    ['Khalifa Port', 24.81203, 54.65176],
    ['Jebel Ali Port', 25.02053, 55.05876],
    ['Khor Fakkan Port', 25.35156, 56.36873],
    ['Shahid Rajaee Port', 27.10911, 56.06328],
    ['Sohar Port', 24.49637, 56.6256],
    ['Saqr Port', 25.97984, 56.0567],
    ['Port Zayed', 24.52853, 54.38173]
];

// Leave room for contacts at map fit. Retain regional context from both shores.
export const overviewNames = new Set([
    'Abu Dhabi',
    'Dubai',
    'Sharjah',
    'Umm Al Quwain',
    'Ras Al Khaimah',
    'Fujairah',
    'Al Ain',
    'Sohar',
    'Kish',
    'Bandar Abbas',
    'Bandar-e Jask',
    'Khasab'
]);

export const coastal = [
    'Qeshm',
    'Bandar-e Lengeh',
    'Sirik',
    'Minab',
    'Dibba',
    'Bastak',
    'Saham',
    'Hatta',
    'Bandar Khamir',
    'Bandar Charak',
    'Al Madam',
    'Shinas',
    'Al Dhaid',
    'Khor Fakkan',
    'Kalba',
    'Roudan',
    'Sweihan',
    'Hormuz'
];
