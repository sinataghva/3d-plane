// Plan coordinates in metres east and south of each mission origin.
// Angle is measured from east toward south. See data/*/README.md for sources.
/** @param {string} id @param {string} name @param {number} x @param {number} z @param {number} angle
 * @param {number} width @param {number} depth @param {number} height @param {string} sources */
function site(id, name, x, z, angle, width, depth, height, sources = '') {
    const ids = sources ? sources.split(' ').map((s) => s + '-0') : [];
    return { id, name, x, z, angle, width, depth, height, ids };
}
/** @typedef {ReturnType<typeof site>} Site */
const shared = [
    site('grande', 'Grande Écurie', 3148, 685, 0.39, 178, 162, 20, 'r1172410'),
    site('petite', 'Petite Écurie', 3068, 893, 0.39, 178, 162, 20, 'r1148863'),
    site('orange', 'Orangerie', 2483, 820, 0.39, 220, 144, 16, 'r6697710'),
    site('grand', 'Grand Trianon', 1456, -550, 0.52, 138, 220, 10, 'r12426409'),
    site('petit', 'Petit Trianon', 1804, -624, -0.28, 41, 37, 14, 'r11724480'),
    site(
        'hamlet',
        'Maison de la Reine',
        2088,
        -993,
        -1.25,
        28,
        16,
        13,
        'w74634949'
    ),
    site(
        'temple',
        'Temple de l’Amour',
        1987,
        -680,
        0.42,
        15,
        15,
        12,
        'w63855314'
    ),
    site('armes', 'Place d’Armes', 2860, 691, 0.39, 26, 22, 10)
];
const saint = [
    ...shared,
    site('lfpz', 'Saint-Cyr · Tour', -1227, -64, 0.62, 11, 8, 11, 'w56070344'),
    site(
        'lycee',
        'Maison royale de Saint-Louis',
        -1374,
        1019,
        0.27,
        186,
        117,
        23,
        'r1711841'
    ),
    site(
        'chapel',
        'Saint-Cyr · Pavillons',
        -1185,
        1089,
        0.27,
        136,
        55,
        18,
        'r1711844'
    ),
    site(
        'louis',
        'Cathédrale Saint-Louis',
        2878,
        1304,
        1.37,
        85,
        76,
        53,
        'w74627467'
    ),
    site(
        'notre',
        'Notre-Dame de Versailles',
        3232,
        225,
        -0.98,
        95,
        47,
        38,
        'w74624822'
    ),
    site('hotel', 'Hôtel de Ville', 3303, 980, 0.4, 52, 56, 28, 'w74630181'),
    site(
        'velo',
        'Vélodrome national',
        -3670,
        2445,
        0.85,
        130,
        104,
        23,
        'w112525618'
    ),
    site(
        'montreuil',
        'Montreuil · Passerelle',
        4841,
        383,
        -1.06,
        24,
        4,
        9,
        'w1004406929'
    ),
    site(
        'chantiers',
        'Versailles-Chantiers',
        3690,
        1630,
        -0.26,
        164,
        92,
        18,
        'w334780815'
    ),
    site('cyr', 'Gare de Saint-Cyr', -855, 1226, 0, 45, 8, 11, 'w246149588'),
    site(
        'quentin',
        'Saint-Quentin-en-Yvelines',
        -2957,
        2521,
        0.92,
        99,
        7,
        10,
        'w246165315'
    ),
    site(
        'gauche',
        'Versailles Château Rive Gauche',
        3229,
        1081,
        0.4,
        36,
        49,
        15,
        'w415315300'
    ),
    site(
        'droite',
        'Versailles Rive Droite',
        3657,
        40,
        0.13,
        25,
        56,
        14,
        'w422390690'
    )
];
const luxeuil = [
    site(
        'pierre',
        'Basilique Saint-Pierre',
        858,
        -2979,
        -0.15,
        131,
        42,
        44,
        'w128525382 w128533926'
    ),
    site(
        'abbey',
        'Abbaye Saint-Colomban',
        848,
        -2929,
        -0.1,
        59,
        72,
        17,
        'r4823010'
    ),
    site(
        'tour',
        'Tour des Échevins',
        777,
        -3094,
        -0.13,
        17,
        10,
        33,
        'w335285044'
    ),
    site(
        'spa',
        'Thermes de Luxeuil',
        512,
        -3413,
        -0.07,
        80,
        90,
        16,
        'r9849039'
    ),
    site(
        'piscine',
        'Piscine thermale',
        531,
        -3442,
        -1.48,
        30,
        21,
        14,
        'w1054042323'
    ),
    site('ecclesia', 'L’Ecclésia', 803, -3066, -0.14, 48, 26, 10, 'w914407153'),
    site(
        'jouffroy',
        'Maison du Cardinal Jouffroy',
        741,
        -3086,
        -0.27,
        29,
        29,
        16,
        'w335287088'
    ),
    site(
        'francois',
        'Maison François Ier',
        769,
        -2989,
        -0.26,
        31,
        15,
        16,
        'w335315612'
    ),
    site(
        'trinite',
        'Sainte-Trinité',
        1095,
        -1874,
        -0.23,
        44,
        25,
        33,
        'w710423731'
    ),
    site('eau', 'Château d’eau', 1643, -1827, 0, 9, 9, 23, 'w710424846'),
    site('lfsx', 'Luxeuil · Tour', -385, 299, 1.46, 20, 11, 17, 'w996880041'),
    site(
        'brottes',
        'Château de Brotte',
        -1788,
        3704,
        -0.81,
        36,
        9,
        16,
        'w690752520'
    ),
    site(
        'martin',
        'Église Saint-Martin',
        -1741,
        3748,
        -0.46,
        34,
        18,
        29,
        'w690752428'
    ),
    site(
        'bithaine',
        'Abbaye de Bithaine',
        -574,
        10507,
        0.16,
        53,
        27,
        17,
        'w188228860'
    ),
    site(
        'bains',
        'Gare de Luxeuil-les-Bains',
        199,
        -2767,
        0.49,
        44,
        10,
        12,
        'w128522504'
    )
];
const tehran = [
    site(
        'theatre',
        'تئاتر شهر · City Theatre',
        2316,
        -2799,
        0,
        55,
        55,
        19,
        'w118574379'
    ),
    site(
        'moca',
        'موزه هنرهای معاصر · TMoCA',
        948,
        -4035,
        -0.11,
        68,
        114,
        14,
        'w601652789'
    ),
    site(
        'bastan',
        'موزه ایران باستان · National Museum',
        3130,
        -1349,
        0.01,
        42,
        101,
        17,
        'r5581508'
    ),
    site('malek', 'موزه ملک · Malek', 3283, -1337, 0, 49, 92, 18, 'w211028560'),
    site(
        'shahrbani',
        'کاخ شهربانی · Shahrbani Palace',
        3357,
        -1400,
        Math.PI / 2 - 0.02,
        201,
        101,
        22.58,
        'w211028634'
    ),
    site(
        'ministry',
        'ساختمان شماره دو وزارت امور خارجه · Foreign Affairs No. 2',
        3244,
        -1482,
        0.024,
        131,
        48,
        18.31,
        'r2828938'
    ),
    site(
        'sardar',
        'سردر باغ ملی · National Garden',
        3337,
        -1232,
        -0.01,
        25,
        7,
        22.32,
        'w322472990'
    ),
    site(
        'golestan',
        'کاخ گلستان · Golestan',
        3672,
        -606,
        -0.04,
        131,
        25,
        16,
        'w312398800'
    ),
    site(
        'marble',
        'تخت مرمر · Marble Throne',
        3560,
        -591,
        0.14,
        51,
        12,
        11,
        'w312398799'
    ),
    site(
        'shams',
        'شمس‌العماره · Shams-ol-Emareh',
        3809,
        -495,
        1.53,
        69,
        21,
        35,
        'w312398797'
    ),
    site(
        'saadabad',
        'کاخ ملت · Saadabad',
        3990,
        -15424,
        0.34,
        44,
        47,
        17,
        'w375114161'
    ),
    site(
        'niavaran',
        'کاخ نیاوران · Niavaran',
        8436,
        -15227,
        0.22,
        51,
        72,
        15,
        'w330356348'
    ),
    site('sarband', 'میدان سربند · Sarband', 4215, -17037, 0, 9, 9, 7),
    site(
        'book',
        'باغ کتاب · Book Garden',
        4681,
        -8619,
        1.11,
        488,
        89,
        23,
        'w843754146'
    ),
    site(
        'library',
        'کتابخانه ملی · National Library',
        4887,
        -8638,
        0.83,
        66,
        30,
        21,
        'r2064918'
    ),
    site(
        'rey',
        'حرم شاه عبدالعظیم · Shah Abdol-Azim',
        5029,
        9968,
        0.5,
        177,
        211,
        38,
        'w168091064'
    ),
    site(
        'reza',
        'آرامگاه رضاشاه · Reza Shah (historical)',
        4906,
        9938,
        0.5 + Math.PI / 2,
        56,
        43,
        28.14
    ),
    site(
        'toghrol',
        'برج طغرل · Toghrol',
        5933,
        8277,
        0,
        17,
        17,
        20,
        'r8048810'
    ),
    site(
        'majlis',
        'مجلس · Baharestan',
        4913,
        -1878,
        0.15,
        192,
        82,
        50,
        'w1010175473 w182083850 w609221561'
    ),
    site(
        'mellat',
        'پردیس سینما ملت · Mellat',
        2487,
        -11300,
        0.95,
        121,
        34,
        23,
        'w39962666'
    ),
    site(
        'conference',
        'مرکز همایش‌های میلاد · Milad',
        -347,
        -8021,
        -1.05,
        87,
        84,
        24,
        'r10592441'
    ),
    site(
        'mall',
        'ایران مال · Iran Mall',
        -16928,
        -8772,
        -0.19,
        626,
        326,
        40,
        'r8129683'
    ),
    site(
        'ahan',
        'راه‌آهن تهران · Rah Ahan',
        1612,
        1880,
        0.13,
        122,
        22,
        22,
        'w668952837'
    ),
    site(
        'rey-platform',
        'Rey · Rail canopy',
        3819,
        8906,
        1.423,
        150,
        22,
        9,
        'w849775214'
    ),
    site(
        'west',
        'ایستگاه غرب · West station',
        -8909,
        -4634,
        -0.05,
        106,
        87,
        14,
        'w525549094'
    ),
    ...[
        [4650, 1529, 1894, 196, 10],
        [4651, 1526, 1912, 197, 9],
        [4653, 1532, 1932, 429, 10],
        [4654, 1516, 1950, 404, 13],
        [4656, 1485, 1964, 344, 13],
        [4673, 1637, 2017, 402, 8],
        [4674, 1634, 2034, 401, 7]
    ].map(([n, x, z, w, d]) =>
        site('shed' + n, 'Rah Ahan', x, z, 0.137, w, d, 8, 'w145855' + n)
    )
];
// Both extracts use a local equirectangular projection.
const paris = shared.map((s) => ({
    ...s,
    x:
        (s.x / (111320 * Math.cos((48.81 * Math.PI) / 180)) - 0.24) *
        111320 *
        Math.cos((48.87 * Math.PI) / 180),
    z: s.z + 6679.2
}));
/** @param {import('./geography.js').GeoData} data */
export function sitesFor(data) {
    if (!data.regionalSites) return [];
    const code = data.airfield || '';
    return code.includes('LFPB')
        ? paris
        : code.includes('LFPZ')
          ? saint
          : code.includes('OIII')
            ? tehran
            : code.includes('LFSX')
              ? luxeuil
              : [];
}
