import {
    accor,
    radio,
    tokyo,
    chappe,
    additionContains
} from './parisAdditions.js';
import { civic, civicContains, isCivic } from './parisCivic.js';
import { isStation, station, stationContains } from './parisStations.js';
import { vincennes, versailles, chateauContains } from './parisChateaux.js';
import { tower, towerContains } from './parisTowers.js';
import { arena, parc, venueContains } from './parisVenues.js';
import {
    fondation,
    library,
    philharmonie,
    geode,
    mirrorPaint,
    modernContains
} from './parisModern.js';
import { orsay, pompidou, museumContains } from './parisMuseums.js';
import { concorde, bastille, squareContains } from './parisSquares.js';
import { chapelle, chapelContains } from './sainteChapelle.js';
import * as THREE from 'three';
import { chaillotContains, trocadero } from './chaillot.js';

// Metres east and south of the Paris map origin. Dimensions include roof
// ornaments. Each source is replaced in both the skyline and local stream.
export const architecture = [
    site(
        'accor',
        'Accor Arena',
        3921,
        3495,
        -0.88,
        240,
        280,
        40,
        'w252506849-0'
    ),
    site(
        'radio',
        'Maison de la Radio',
        -3425,
        1945,
        0,
        184,
        184,
        71,
        'r1255782-0',
        ['r3071867-0', 'r3071868-0']
    ),
    site(
        'tokyo',
        'Palais de Tokyo',
        -2038,
        647,
        0.3,
        185,
        145,
        23,
        'w79219351-0',
        ['w79219308-0', 'w79219265-0']
    ),
    site(
        'chappe',
        'Tour du télégraphe Chappe',
        -455,
        1482,
        -0.444,
        64,
        96,
        41,
        'r1076765-0'
    ),
    site(
        'bourbon',
        'Palais Bourbon · Assemblée nationale',
        -469,
        900,
        -0.38,
        270,
        300,
        32,
        'r1019368-0',
        ['w175448743-0']
    ),
    site(
        'quai-orsay',
        'Ministère de l’Europe et des Affaires étrangères',
        -672,
        931,
        -0.086,
        120,
        190,
        26,
        'r1019367-0',
        ['w448794899-0', 'w64959933-0']
    ),
    site(
        'luxembourg',
        'Palais du Luxembourg · Sénat',
        887,
        2387,
        -0.036,
        220,
        550,
        39,
        'r975955-0',
        []
    ),
    site(
        'elysee',
        'Palais de l’Élysée',
        -609,
        -30,
        -0.45,
        130,
        398,
        27,
        'r1060803-0',
        []
    ),
    site(
        'matignon',
        'Hôtel de Matignon',
        -316,
        1734,
        -0.198,
        76,
        308,
        22,
        'r1076880-0',
        []
    ),
    site(
        'ville',
        'Hôtel de Ville',
        2016,
        1511,
        -0.348,
        220,
        154,
        56,
        'r284089-0',
        []
    ),
    site(
        'palais-royal',
        'Palais-Royal',
        871,
        717,
        -0.33,
        160,
        616,
        32,
        'r3300400-0',
        [
            'w54054886-0',
            'w54054891-0',
            'w54054898-0',
            'w54054909-0',
            'w54054879-0',
            'w54054880-0',
            'w54054885-0',
            'w54054887-0',
            'w54054888-0',
            'w54054889-0',
            'w54054890-0',
            'w54054892-0',
            'w54054893-0',
            'w54054894-0',
            'w54054895-0',
            'w54054896-0',
            'w54054897-0',
            'w54054899-0',
            'w54054900-0',
            'w54054901-0',
            'w54054902-0',
            'w54054903-0',
            'w54054904-0',
            'w54054905-0',
            'w54054906-0',
            'w54054907-0',
            'w54054908-0',
            'w54054910-0',
            'w54054911-0',
            'w54054913-0',
            'w54054915-0',
            'w54054916-0',
            'w457537463-0',
            'w457537464-0',
            'w457537465-0'
        ]
    ),
    site(
        'justice',
        'Palais de Justice et Conciergerie',
        1418,
        1586,
        -0.5,
        224,
        236,
        48,
        'r536982-0',
        ['w245531936-0']
    ),
    site(
        'finance',
        'Ministère de l’Économie et des Finances · Bercy',
        3793,
        3349,
        -0.88,
        206,
        374,
        47,
        'w217512456-0',
        [
            'w1227184966-0',
            'r1689290-0',
            'w1076404897-0',
            'w1076404898-0',
            'w1076404899-0'
        ]
    ),
    site(
        'tribunal',
        'Tribunal de Paris',
        -1078,
        -2743,
        0.46,
        248,
        274,
        160,
        'w481196425-0',
        []
    ),

    site(
        'gare-nord',
        'Gare du Nord',
        2224,
        -1223,
        -0.3,
        250,
        400,
        34,
        'w63195471-0',
        ['w63197091-0', 'w1308836762-0', 'w401355354-0']
    ),
    site(
        'gare-est',
        'Gare de l’Est',
        2518,
        -776,
        -0.375,
        210,
        610,
        33,
        'w280670907-0',
        ['w336983051-0', 'w336983052-0', 'w336983053-0', 'w336983054-0']
    ),
    site(
        'saint-lazare',
        'Gare Saint-Lazare',
        8,
        -779,
        0.24,
        310,
        310,
        25,
        'w727994377-0',
        []
    ),
    site(
        'gare-montparnasse',
        'Gare Montparnasse',
        -449,
        3361,
        2.483,
        250,
        420,
        26,
        'w80292544-0',
        ['w400154236-0', 'w29402542-0', 'w933878568-0']
    ),
    site(
        'gare-lyon',
        'Gare de Lyon',
        3645,
        2819,
        -2.246,
        250,
        540,
        67,
        'w1161318094-0',
        ['w115948339-0', 'w115948491-0', 'w78158733-0']
    ),
    site(
        'austerlitz',
        'Gare d’Austerlitz',
        3014,
        3144,
        -2.684,
        140,
        500,
        30,
        'w62380197-0',
        []
    ),
    site(
        'gare-bercy',
        'Gare de Paris-Bercy',
        4361,
        3517,
        -2.128,
        105,
        330,
        10,
        'w468790339-0',
        ['w120169326-0', 'w120169333-0', 'w120169335-0']
    ),
    site(
        'chaillot',
        'Palais de Chaillot',
        -2708,
        846,
        0.806,
        450,
        256,
        28,
        'r6826569-0',
        ['r6826569-1']
    ),
    site(
        'grand-palais',
        'Grand Palais',
        -950,
        426,
        -0.09,
        240,
        250,
        46,
        'w56185523-0',
        ['w188108997-0']
    ),
    site(
        'petit-palais',
        'Petit Palais',
        -736,
        440,
        -0.09,
        100,
        140,
        38,
        'r2778854-0'
    ),
    site(
        'louvre',
        'Palais du Louvre',
        754,
        950,
        -0.355,
        710,
        380,
        43,
        'r3262297-0',
        ['w53814919-0', 'w53814914-0', 'w53814916-0']
    ),
    site(
        'montparnasse',
        'Tour Montparnasse',
        -221,
        3104,
        0.86,
        66,
        42,
        210,
        'w16406633-0'
    ),
    site('pantheon', 'Panthéon', 1548, 2650, -0.27, 126, 88, 83, 'w16407465-0'),
    site(
        'stade-france',
        'Stade de France',
        2572,
        -6064,
        0.24,
        300,
        340,
        65,
        'r3009843-0'
    ),
    site(
        'garnier',
        'Palais Garnier',
        493,
        -226,
        0.26,
        104,
        158,
        70,
        'w54667456-0'
    ),
    site(
        'orsay',
        'Musée d’Orsay',
        116,
        1122,
        -0.424,
        204,
        82,
        35,
        'w63178753-0'
    ),
    // Concorde's obelisk is a monument in OSM, with no building shell to remove.
    site(
        'concorde',
        'Place de la Concorde',
        -283.3,
        503.55,
        -0.449,
        180,
        252,
        30,
        ''
    ),
    site(
        'pompidou',
        'Centre Pompidou',
        2009,
        1055,
        -0.344,
        70,
        170,
        45,
        'w55503397-0'
    ),
    site(
        'sainte-chapelle',
        'Sainte-Chapelle',
        1465,
        1625,
        -0.535,
        48,
        21,
        75,
        'r3344870-0'
    ),
    site(
        'bastille',
        'Colonne de Juillet',
        3232,
        1874,
        0,
        30,
        30,
        54,
        'w227757683-0'
    ),
    site(
        'tour-first',
        'Tour First',
        -5375,
        -2094,
        -0.441,
        76,
        71,
        225,
        'w82466977-0'
    ),
    site(
        'hekla',
        'Tour Hekla',
        -6577,
        -2117,
        0.122,
        46,
        78,
        220,
        'w1112248133-0'
    ),
    site(
        'saint-gobain',
        'Tour Saint-Gobain',
        -5536,
        -2202,
        -0.464,
        46,
        42,
        178,
        'w1069791336-0'
    ),
    site('tour-d2', 'Tour D2', -5639, -2280, -0.49, 58, 32, 175, 'w82467015-0'),
    site(
        'majunga',
        'Tour Majunga',
        -5954,
        -2097,
        -0.608,
        76,
        36,
        195,
        'w158760559-0'
    ),
    site(
        'the-link',
        'The Link',
        -5642,
        -1920,
        -0.453,
        110,
        56,
        242,
        'w1125041436-0'
    ),
    site(
        'areva',
        'Tour Areva',
        -6085,
        -2504,
        -0.448,
        44,
        56,
        184,
        'w82486190-0'
    ),
    site(
        'coupole',
        'Tour Total Coupole',
        -5981,
        -2529,
        0.597,
        68,
        110,
        187,
        'r3071549-0'
    ),
    site(
        'arena',
        'Paris La Défense Arena',
        -6978,
        -2866,
        -0.447,
        166,
        200,
        49,
        'r14479234-0'
    ),
    site(
        'parc',
        'Parc des Princes',
        -5267,
        3180,
        -0.652,
        180,
        240,
        47,
        'r152838-0'
    ),
    site(
        'bnf',
        'Bibliothèque François-Mitterrand',
        3718,
        4050,
        0.694,
        174,
        286,
        81,
        'w62379530-0',
        ['w62379535-0', 'w62379550-0', 'w62379561-0']
    ),
    site(
        'fondation',
        'Fondation Louis Vuitton',
        -4517,
        -740,
        -0.083,
        132,
        72,
        49,
        'w309626332-0'
    ),
    site('geode', 'La Géode', 4661, -2735, 0.65, 36, 36, 36, 'w64040790-0'),
    site(
        'philharmonie',
        'Philharmonie de Paris',
        5064,
        -2439,
        0.143,
        112,
        166,
        57,
        'w21502894-0'
    ),
    site(
        'vincennes',
        'Château de Vincennes',
        8126,
        3043,
        -0.133,
        252,
        384,
        53,
        'w83817983-0',
        [
            'w110188224-0',
            'w1458069802-0',
            'w83819059-0',
            'w83819785-0',
            'w1416530512-0',
            'w1416530519-0',
            'r1559341-0',
            'w110188226-0',
            'w110188217-0',
            'w110188221-0',
            'w110188223-0',
            'w110188225-0',
            'w110188215-0',
            'w110188230-0',
            'w110188232-0'
        ]
    ),
    site(
        'versailles',
        'Château de Versailles',
        -14926,
        7283,
        -0.395,
        154,
        426,
        45,
        'r1149002-0',
        // Chapel and annex, pool rims, Apollo’s grotto and the Enceladus trellis.
        [
            'r9087585-0',
            'w74623864-0',
            'r3459591-0',
            'r3459592-0',
            'w224643670-0',
            'r8420868-0'
        ]
    )
];
/** @param {string} id @param {string} name @param {number} x @param {number} z @param {number} yaw @param {number} width @param {number} depth @param {number} height @param {string} source @param {string[]} [annexes] */
function site(id, name, x, z, yaw, width, depth, height, source, annexes = []) {
    return {
        id,
        name,
        lat: 48.87 - z / 111320,
        lon: 2.325 + x / (111320 * Math.cos((48.87 * Math.PI) / 180)),
        yaw,
        width,
        depth,
        height,
        source,
        annexes
    };
}

const stone = 0xdecdb2,
    trim = 0xf5e7cc,
    shade = 0xb6a48b,
    slate = 0x526071,
    lead = 0x859099,
    windowColor = 0x394751,
    glass = 0x88afaf,
    copper = 0x59958b,
    gold = 0xe3b357,
    tau = Math.PI * 2;
const sides = [-1, 1];

/** @typedef {ReturnType<typeof wing>} Wing */
/** @typedef {Omit<Wing, 'h'>} Footprint */
/** @typedef {(x:number,z:number)=>number} Ground */
// Rotated rectangular wings. The same plans drive the rooflines and collision.
/** @param {number} x @param {number} z @param {number} w @param {number} d @param {number} h */
function wing(x, z, w, d, h, angle = 0) {
    return { x, z, w, d, h, angle };
}
/** @param {Footprint} p @param {number} x @param {number} y @param {number} z */
function point(p, x, y, z) {
    const c = Math.cos(p.angle),
        s = Math.sin(p.angle);
    return [p.x + c * x - s * z, y, p.z + s * x + c * z];
}
/** @param {Wing} p @param {number} x @param {number} z */
function inside(p, x, z) {
    const dx = x - p.x,
        dz = z - p.z,
        c = Math.cos(p.angle),
        s = Math.sin(p.angle);
    return (
        Math.abs(dx * c + dz * s) <= p.w / 2 &&
        Math.abs(dz * c - dx * s) <= p.d / 2
    );
}
const louvre = [
    // The long Seine and Rivoli galleries and the quadrangle of the Cour Carrée.
    wing(-69, 167, 478, 16, 24, -0.014),
    wing(-182, 152, 100, 13, 22),
    wing(-66, -108, 447, 21, 24, 0.102),
    wing(265, -37, 168, 16, 24),
    wing(269, 105, 168, 20, 24, -0.03),
    wing(194, 34, 21, 153, 25, -0.035),
    wing(337, 29, 20, 159, 24, -0.025),
    wing(70, 109, 212, 21, 23),
    wing(75, -40, 213, 19, 23, 0.016),
    ...[-22, 56, 131, 166].flatMap((x) => [
        wing(x, 138, 16, 56, 22),
        wing(x, -69, 16, 50, 22)
    ]),
    wing(8, 166, 86, 14, 23),
    wing(157, 143, 32, 55, 23),
    wing(13, -97, 88, 14, 24, 0.1),
    wing(125, -88, 96, 12, 23, 0.105)
];
// The Richelieu courts have separate OSM roof polygons. Their glass spans
// occupy the upper storey only, leaving the floors below unobstructed.
const skylights = [
    wing(17, -70, 64, 43, 23),
    wing(94, -66, 60, 37, 23),
    wing(147, -63, 24, 32, 23)
];
const pavilions = [
    [-306, 169, 28, 30],
    [-119, 161, 26, 30],
    [-281, -128, 26, 28],
    [-164, -117, 20, 28],
    ...[-21, 56, 131, 165].flatMap((x) => [
        [x, 109, 24, 27],
        [x, -40, 23, 26]
    ]),
    [194, 33, 27, 32],
    [337, 32, 25, 30],
    [194, 106, 23, 26],
    [194, -37, 23, 26],
    [338, 105, 23, 26],
    [337, -43, 23, 26],
    [266, -39, 26, 22],
    [269, 105, 25, 23]
].map(([x, z, w, d]) => wing(x, z, w, d, x === 194 && z === 33 ? 43 : 34));
const petit = [
    wing(-29, 2, 20, 121, 18),
    wing(30, 2, 26, 77, 18),
    ...sides.map((s) => wing(6, 2 + s * 39, 77, 24, 18, -s * 0.31))
];
const grand = [
    wing(41, 0, 96, 219, 20),
    wing(-84, 4, 50, 141, 19, -0.09),
    wing(-31, 0, 72, 98, 19)
];
const pantheon = [
    wing(-1, 0, 91, 39, 31),
    wing(1, 1, 37, 80, 31),
    wing(-52, -1, 18, 42, 26)
];
const garnier = [
    wing(0, -2, 67, 132, 30),
    wing(0, 0, 83, 27, 24),
    wing(0, 62, 54, 18, 28)
];
/** @type {Record<string,Wing[]>} */
const plans = {
    'grand-palais': grand,
    'petit-palais': petit,
    louvre,
    pantheon,
    garnier
};
const ellipse = (
    /** @type {number} */ x,
    /** @type {number} */ z,
    /** @type {number} */ a,
    /** @type {number} */ b
) => (x / a) ** 2 + (z / b) ** 2;
const foundations = new Map([
    ['louvre', -19],
    ['chaillot', -14],
    ['grand-palais', -12],
    ['petit-palais', -5],
    ['montparnasse', -5],
    ['pantheon', -5],
    ['stade-france', -9],
    ['garnier', -6],
    ['orsay', -6],
    ['pompidou', -4],
    ['sainte-chapelle', -3],
    ['concorde', -5],
    ['bastille', -1],
    ['tour-first', -4],
    ['hekla', -4],
    ['saint-gobain', -4],
    ['tour-d2', -4],
    ['majunga', -4],
    ['the-link', -4],
    ['areva', -4],
    ['coupole', -4],
    ['arena', -5],
    ['parc', -4],
    ['bnf', -4],
    ['fondation', -4],
    ['geode', -2],
    ['philharmonie', -4],
    ['vincennes', -5],
    ['versailles', -13]
]);
/** @param {string} id @param {number} x @param {number} y @param {number} z */
export function architectureContains(id, x, y, z) {
    const addition = additionContains(id, x, y, z);
    if (addition !== undefined) return addition;
    if (isCivic(id)) return civicContains(id, x, y, z);
    if (isStation(id)) return stationContains(id, x, y, z);
    if (y < (foundations.get(id) ?? 0)) return false;
    switch (id) {
        case 'areva':
        case 'the-link':
        case 'coupole':
        case 'tour-first':
        case 'hekla':
        case 'tour-d2':
        case 'majunga':
        case 'saint-gobain':
            return towerContains(id, x, y, z);
        case 'parc':
        case 'arena':
            return venueContains(id, x, y, z);
        case 'fondation':
        case 'bnf':
        case 'philharmonie':
        case 'geode':
            return modernContains(id, x, y, z);
        case 'vincennes':
        case 'versailles':
            return chateauContains(id, x, y, z);
        case 'orsay':
        case 'pompidou':
            return museumContains(id, x, y, z);
        case 'sainte-chapelle':
            return chapelContains(x, y, z);
        case 'concorde':
        case 'bastille':
            return squareContains(id, x, y, z);
        case 'chaillot':
            return chaillotContains(x, y, z);
        case 'louvre':
            if (y >= 17 && y <= 23 && skylights.some((p) => inside(p, x, z)))
                return true;
            if (pavilions.some((p) => inside(p, x, z) && y <= p.h)) return true;
            break;
        case 'montparnasse':
            return (
                Math.abs(x) <= 31 &&
                Math.abs(z) <= 19 - 0.006 * x * x &&
                Math.abs(x) < 27 + Math.abs(z) * 0.33
            );
        case 'stade-france': {
            const r = ellipse(x, z, 142, 163);
            if (
                y >= 0 &&
                mastPositions.some(([a, b]) => Math.hypot(x - a, z - b) < 1.9)
            )
                return true;
            if (y > 49) return false;
            if (r > 1.02) return false;
            if (y >= 44) return ellipse(x, z, 54, 83) >= 1;
            return (
                (y <= 6.35 && ellipse(x, z, 128, 147) <= 1) ||
                (y <= 40 &&
                    r < 0.86 &&
                    ellipse(x, z, 32 + y * 2.15, 54 + y * 2.15) > 1)
            );
        }
        case 'pantheon':
            if (
                Math.hypot(x - 1, z) <
                (y > 72 ? 4 : y > 60 ? 15 - (y - 60) * 0.83 : y > 54 ? 15 : 19)
            )
                return true;
            break;
        case 'grand-palais':
            if (
                Math.hypot(x - 38, z) <
                (y > 42 ? 2 : y > 32 ? 26 - 1.85 * (y - 32) : 28)
            )
                return true;
            if (x > 82 && x < 95 && Math.abs(z) < 18 && y <= 25) return true;
            if (
                Math.abs(z) < 104 &&
                Math.abs(z) > 26 &&
                Math.min(Math.abs(x - 3), Math.abs(x - 75)) < 10 &&
                y <= 22.6
            )
                return true;
            if (
                Math.abs(z) < 103 &&
                ellipse(x - 38, Math.max(0, y - 19), 26, 18) < 1
            )
                return true;
            if (
                x > -81 &&
                x < 70 &&
                ellipse(z, Math.max(0, y - 17), 24, 16) < 1
            )
                return true;
            break;
        case 'petit-palais':
            if (Math.hypot(x + 31, z - 2) < 12) return true;
            if (
                Math.abs(z - 2) > 43 &&
                Math.abs(z - 2) < 65 &&
                Math.abs(x + 29) < 11 &&
                y < 26
            )
                return true;
            break;
        case 'garnier':
            if (
                Math.abs(x) < 25 &&
                Math.abs(z + 26) < 16 &&
                y <= 62 - 0.8 * Math.abs(z + 26)
            )
                return true;
            if (Math.hypot(x, z + 26) < 2.6) return true;
            if (Math.abs(x) < 21 && Math.abs(z - 49) < 9 && y <= 36)
                return true;
            if (Math.abs(x) < 32 && Math.abs(z + 7) < 51 && y <= 34)
                return true;
            if (Math.hypot(x, z - 10) < 25 && y < 52) return true;
            if (Math.hypot(Math.abs(x) - 36, z - 2) < 13 && y < 32) return true;
            break;
    }
    return plans[id]?.some((p) => y <= p.h && inside(p, x, z)) ?? false;
}
const mastPositions = Array.from({ length: 18 }, (_, i) => [
    135 * Math.cos((i * tau) / 18),
    155 * Math.sin((i * tau) / 18)
]);

// Write flat-shaded triangles directly into a batch. Architectural details
// share the site's transform, even for the gently curved wings of Chaillot.
export class Batch {
    /** @type {number[]} */ positions = [];
    /** @type {number[]} */ colors = [];
    color = new THREE.Color();
    /** @param {number[]} a @param {number[]} b @param {number[]} c @param {number} tint */
    triangle(a, b, c, tint) {
        this.positions.push(...a, ...b, ...c);
        const { r, g, b: blue } = this.color.setHex(tint);
        this.colors.push(r, g, blue, r, g, blue, r, g, blue);
    }
    /** @param {number[]} a @param {number[]} b @param {number[]} c @param {number[]} d @param {number} tint */
    quad(a, b, c, d, tint) {
        this.triangle(a, b, c, tint);
        this.triangle(a, c, d, tint);
    }
    /** @param {number[][]} a @param {number[][]} b @param {number} c */
    strip(a, b, c) {
        for (let i = 1; i < a.length; i++)
            this.quad(a[i - 1], a[i], b[i], b[i - 1], c);
    }
    /** @param {Footprint} p @param {number} y @param {number} h @param {number} c */
    block(p, y, h, c, topWidth = p.w, topDepth = p.d) {
        const ring = (
            /** @type {number} */ w,
            /** @type {number} */ d,
            /** @type {number} */ v
        ) =>
            [
                [-1, -1],
                [1, -1],
                [1, 1],
                [-1, 1],
                [-1, -1]
            ].map(([i, j]) => point(p, (i * w) / 2, v, (j * d) / 2));
        const bottom = ring(p.w, p.d, y),
            top = ring(topWidth, topDepth, y + h);
        this.strip(bottom, top, c);
        this.quad(top[0], top[1], top[2], top[3], c);
    }
    /** @param {number} x @param {number} y @param {number} z @param {number} w @param {number} h @param {number} d @param {number} c */
    box(x, y, z, w, h, d, c) {
        this.block(wing(x, z, w, d, h), y, h, c);
    }
    // A sequence of elliptical rings allows for domes, flared cornices and stadium seating.
    /** @param {number} x @param {number} z @param {number[][]} profile @param {number} color */
    revolve(x, z, profile, color, n = 24) {
        let last;
        for (const [a, y, b = a] of profile) {
            const row = Array.from({ length: n + 1 }, (_, i) => [
                x + a * Math.cos((tau * i) / n),
                y,
                z + b * Math.sin((tau * i) / n)
            ]);
            if (last) this.strip(last, row, color);
            last = row;
        }
    }
    /** @param {number} x @param {number} y @param {number} z @param {number} r @param {number} h @param {number} c */
    column(x, y, z, r, h, c, n = 8) {
        this.revolve(
            x,
            z,
            [
                [r, y],
                [r, y + h],
                [0, y + h]
            ],
            c,
            n
        );
    }
    /** @param {number[]} a @param {number[]} b @param {number} width @param {number} c */
    bar(a, b, width, c) {
        const axis = new THREE.Vector3(
            b[0] - a[0],
            b[1] - a[1],
            b[2] - a[2]
        ).normalize();
        const u = new THREE.Vector3(
            0,
            Math.abs(axis.y) > 0.9 ? 0 : 1,
            Math.abs(axis.y) > 0.9 ? 1 : 0
        )
            .cross(axis)
            .normalize()
            .multiplyScalar(width / 2);
        const v = axis.clone().cross(u);
        const row = (/** @type {number[]} */ p) =>
            [u, v, u.clone().negate(), v.clone().negate(), u].map((q) => [
                p[0] + q.x,
                p[1] + q.y,
                p[2] + q.z
            ]);
        this.strip(row(a), row(b), c);
    }
    // Keep smooth normals on curved inserts without adding separate meshes.
    /** @type {{start:number, normals:number[]}[]} */
    smoothParts = [];
    /** @param {number} start @param {number[]} normals */
    smooth(start, normals) {
        this.smoothParts.push({ start, normals });
    }
    geometry() {
        const g = new THREE.BufferGeometry();
        g.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(this.positions, 3)
        );
        g.setAttribute(
            'color',
            new THREE.Float32BufferAttribute(this.colors, 3)
        );
        g.computeVertexNormals();
        for (const { start, normals } of this.smoothParts)
            g.attributes.normal.array.set(normals, start);
        return g;
    }
}

// Stone courses and openings on a local facade. Flat glazing keeps the many
// repeating bays of the Louvre inexpensive, even at street level.
/** @param {Batch} batch @param {Wing} p @param {number[][]} levels */
function facade(batch, p, levels, spacing = 4, ends = true) {
    for (const side of sides)
        for (const end of ends ? [false, true] : [false]) {
            const w = end ? p.d : p.w,
                count = Math.floor(w / spacing);
            const surface = (
                /** @type {number} */ x,
                /** @type {number} */ y
            ) =>
                end
                    ? point(p, side * (p.w / 2 + 0.1), y, x)
                    : point(p, x, y, side * (p.d / 2 + 0.1));
            for (const [a, b] of levels) {
                for (let i = 0; i < count; i++) {
                    const x = w * ((i + 0.5) / count - 0.5),
                        r = spacing * 0.23;
                    batch.quad(
                        surface(x - r, a),
                        surface(x + r, a),
                        surface(x + r, b),
                        surface(x - r, b),
                        windowColor
                    );
                }
                batch.quad(
                    surface(-w / 2, b + 0.5),
                    surface(w / 2, b + 0.5),
                    surface(w / 2, b + 0.83),
                    surface(-w / 2, b + 0.83),
                    trim
                );
            }
        }
}
/** @param {Batch} batch @param {Wing} p @param {number} y */
function cornice(batch, p, y, h = 0.64, c = trim) {
    batch.block({ ...p, w: p.w + 1, d: p.d + 1 }, y, h, c);
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
function palace(base, mid, near) {
    for (const p of skylights) {
        base.block(p, 17, 6, glass, p.w - 9, p.d - 9);
        for (let x = -p.w / 2 + 6; x < p.w / 2 - 4; x += 4)
            mid.box(p.x + x, 23, p.z, 0.32, 0.18, p.d - 9, slate);
        for (let z = -p.d / 2 + 6; z < p.d / 2 - 4; z += 4)
            mid.box(p.x, 23, p.z + z, p.w - 9, 0.16, 0.32, slate);
    }
    for (const [i, p] of [...louvre, ...pavilions].entries()) {
        const pavilion = i >= louvre.length,
            top = pavilion ? 23.34 : 17;
        base.block(p, -19, top + 19, stone);
        // Keep the taller pavilions raised above intersecting gallery roofs.
        const inset = pavilion ? 10 : Math.min(11, Math.min(p.d, p.w) - 3);
        base.block(
            p,
            top,
            p.h - top,
            pavilion ? 0x687687 : 0x7d8996,
            p.w - inset,
            p.d - inset
        );
        mid.block({ ...p, w: p.w - inset, d: p.d - inset }, p.h, 0.32, lead);
        cornice(mid, p, top - 0.5);
        facade(
            mid,
            p,
            [
                [1, 5],
                [7, 11],
                [13, 15.8]
            ],
            4.1
        );
        const long = p.w > p.d,
            span = long ? p.w : p.d;
        for (let v = -span / 2 + 5; v < span / 2 - 3; v += 8) {
            for (const s of sides) {
                // Recessed dormers follow the roof pitch. A border and a pane
                // cost four triangles instead of stacking three solid boxes.
                const panel = (
                    /** @type {number} */ u,
                    /** @type {number} */ h,
                    /** @type {number} */ lift
                ) => {
                    const side =
                        s *
                        ((long ? p.d : p.w) / 2 -
                            (h * inset) / (2 * (p.h - top)) +
                            lift);
                    return point(
                        p,
                        long ? v + u : side,
                        top + h,
                        long ? side : v + u
                    );
                };
                for (const [w, a, b, lift, c] of [
                    [1.24, 0.55, 3.95, 0.16, trim],
                    [0.82, 0.8, 3.1, 0.24, windowColor]
                ]) {
                    near.quad(
                        panel(-w, a, lift),
                        panel(w, a, lift),
                        panel(w, b, lift),
                        panel(-w, b, lift),
                        c
                    );
                }
            }
        }
        if (pavilion) {
            cornice(mid, p, 19, 1.1, shade);
            mid.box(p.x, p.h, p.z, 5, 0.65, 5, lead);
            for (const z of sides)
                for (const x of sides)
                    mid.box(
                        p.x + x * 8,
                        18,
                        p.z + z * 8,
                        2,
                        p.h - 17,
                        2,
                        shade
                    );
            for (const s of sides)
                near.box(p.x + s * 6, p.h - 5, p.z, 1.7, 6, 2.8, shade);
        }
    }
}
// The long glazed nave and shorter transept meet below a raised lantern.
/** @param {Batch} base @param {Batch} mid @param {Batch} near @param {boolean} across @param {number} from @param {number} to @param {number} r @param {number} rise */
function nave(base, mid, near, across, from, to, r, rise) {
    const sample = (
        /** @type {number} */ t,
        /** @type {number} */ v,
        offset = 0
    ) => {
        const a = t * Math.PI,
            u = (r + offset) * Math.cos(a),
            y = 18 + (rise + offset) * Math.sin(a);
        return across ? [v, y, u] : [38 + u, y, v];
    };
    const arch = (/** @type {number} */ v, /** @type {number} */ delta) =>
        Array.from({ length: 21 }, (_, i) => sample(i / 20, v, delta));
    base.strip(arch(from, 0), arch(to, 0), glass);
    for (const v of [from, to]) {
        const ring = arch(v, 0);
        for (let j = 1; j < ring.length; j++)
            base.triangle(ring[j - 1], ring[j], sample(0.5, v, -rise), glass);
    }
    for (let v = from; v <= to; v += 6)
        mid.strip(arch(v - 0.37, 0.21), arch(v + 0.37, 0.21), 0x466960);
    for (let i = 1; i < 20; i++)
        near.strip(
            [
                sample(i / 20 - 0.002, from, 0.27),
                sample(i / 20 + 0.002, from, 0.27)
            ],
            [
                sample(i / 20 - 0.002, to, 0.27),
                sample(i / 20 + 0.002, to, 0.27)
            ],
            0x45675e
        );
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
function grandPalais(base, mid, near) {
    for (const p of grand) {
        base.block(p, -12, 30, stone);
        cornice(mid, p, 17.4);
        facade(
            mid,
            p,
            [
                [1, 5],
                [7, 15]
            ],
            5
        );
        base.block(p, 18, 1.3, lead, p.w - 4, p.d - 4);
    }
    nave(base, mid, near, false, -103, 102, 26, 18);
    nave(base, mid, near, true, -82, 74, 23, 15);
    base.revolve(
        38,
        0,
        [
            [28, 24],
            [25, 32],
            [17, 39],
            [7, 42],
            [0, 42]
        ],
        glass,
        40
    );
    for (let i = 0; i < 24; i++) {
        const a = (i * tau) / 24;
        const p = (/** @type {number} */ r, /** @type {number} */ h) => [
            38 + r * Math.cos(a),
            h,
            r * Math.sin(a)
        ];
        mid.bar(p(26, 32), p(17, 39), 0.72, copper);
        mid.bar(p(17, 39), p(6, 42.4), 0.62, copper);
    }
    base.column(38, 42, 0, 6, 1.4, copper, 20);
    mid.column(38, 43, 0, 1.5, 3, gold);
    // Stone entry loggia and lower copper-roofed galleries flank the nave.
    for (const s of sides)
        for (const x of [3, 75]) {
            const gallery = wing(x, s * 65, x === 3 ? 15 : 19, 76, 1);
            base.block(gallery, 19.3, 3, copper, gallery.w - 9, 70);
            mid.block({ ...gallery, w: 4, d: 62 }, 22.3, 0.28, glass);
            for (let v = -30; v <= 30; v += 6)
                near.box(x, 22.58, s * 65 + v, 4.1, 0.15, 0.25, slate);
        }
    base.box(88, -6, 0, 12, 30, 36, stone);
    mid.box(94, 2, 0, 0.4, 16, 30, windowColor);
    mid.box(90, 20, 0, 14, 1.2, 39, trim);
    mid.box(90, 24, 0, 15, 0.9, 39, trim);
    near.box(97, 0, 0, 5, 1.8, 38, stone);
    for (let z = -100; z <= 100; z += 5)
        mid.column(Math.abs(z) < 18 ? 95 : 90, 3, z, 1, 14, trim);
    for (const z of [-97, -17, 17, 97]) {
        base.box(81, -6, z, 20, 27, 11, stone);
        mid.column(85, 21, z, 2.5, 2, copper);
        near.bar([82, 23, z], [88, 27, z + 1], 2.7, copper);
    }
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
function petitPalais(base, mid, near) {
    for (const p of petit) {
        base.block(p, -5, 20, stone);
        cornice(mid, p, 14.4);
        facade(mid, p, [[2, 11]], 4.5);
        base.block(p, 15, 3, lead, p.w - 5, p.d - 6);
        mid.block({ ...p, w: p.w - 9, d: 6 }, 18, 1.4, glass, p.w - 11, 4);
    }
    for (const s of sides) {
        const z = 2 + s * 54;
        base.box(-29, -4, z, 21, 22.25, 19, stone);
        facade(
            mid,
            wing(-29, z, 21, 19, 18),
            [
                [2, 6],
                [8, 14]
            ],
            5
        );
        mid.box(-29, 26, z, 11, 0.5, 9, lead);
        base.block(wing(-29, z, 22, 20, 8), 18.25, 8, slate, 14, 12);
        cornice(mid, wing(-29, z, 21, 19, 1), 17.8);
        for (let i = 1; i <= 7; i++)
            mid.column(-40, 2, 2 + s * (10 + i * 4), 0.78, 12, trim);
    }
    base.box(-32, -4, 2, 21, 25, 22, trim);
    base.revolve(
        -31,
        2,
        [
            [11.5, 20],
            [11.3, 25],
            [9, 30],
            [4, 34],
            [0, 34]
        ],
        slate
    );
    mid.column(-31, 34, 2, 2, 3, gold);
    for (let j = 0; j < 12; j++) {
        const a = (tau * j) / 12;
        const pt = (/** @type {number} */ r, /** @type {number} */ y) => [
            -31 + r * Math.cos(a),
            y,
            2 + r * Math.sin(a)
        ];
        mid.bar(pt(11.6, 25), pt(9.3, 30), 0.5, lead);
        mid.bar(pt(9.3, 30), pt(4, 34), 0.5, lead);
    }
    for (let j = -4; j <= 4; j++)
        near.box(-43.18, 1, 2 + j, 0.18, 12, 0.1, gold);
    for (let i = 0; i < 5; i++)
        mid.box(-44 - i, 0.3 - i * 0.23, 2, 1.1, 1.2, 19, stone);
    base.box(-42.6, 1, 2, 1, 12, 10, windowColor);
    for (let i = 0; i < 14; i++) {
        const t = (i * Math.PI) / 14,
            u = ((i + 1) * Math.PI) / 14;
        const p = (/** @type {number} */ a) => [
            -43.1,
            13 + 5 * Math.sin(a),
            2 + 5 * Math.cos(a)
        ];
        mid.triangle([-43.1, 13, 2], p(t), p(u), windowColor);
        near.bar(p(t), p(u), 0.68, gold);
    }
    for (const s of sides) mid.column(-43, 1, 2 + s * 7, 1.1, 16, trim);
    // Peristyle around the semicircular garden.
    base.box(-1, -4, 2, 37, 4.65, 46, 0x688050);
    for (let i = -8; i <= 8; i++) {
        const a = (i * Math.PI) / 16,
            x = -16 + 30 * Math.cos(a),
            z = 2 + 24 * Math.sin(a);
        mid.column(x, 0, z, 0.62, 11, trim);
        if (i < 8)
            mid.bar(
                [x, 11, z],
                [
                    -16 + 30 * Math.cos(a + Math.PI / 16),
                    11,
                    2 + 24 * Math.sin(a + Math.PI / 16)
                ],
                2.3,
                trim
            );
    }
    near.revolve(
        -4,
        2,
        [
            [7, 1.1, 4],
            [0, 1.1, 0]
        ],
        0x56969b
    );
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
function montparnasse(base, mid, near) {
    // Bowed long faces, with a notch at each end of the service core.
    const wall = (
        /** @type {number} */ x,
        /** @type {number} */ h,
        /** @type {number} */ s
    ) => [x, h, s * (19 - 0.006 * x * x)];
    const section = (/** @type {number} */ h) => {
        const edge = Array.from({ length: 15 }, (_, i) => -31 + (62 * i) / 14);
        return [
            ...edge.map((x) => wall(x, h, 1)),
            [26, h, 0],
            ...edge.reverse().map((x) => wall(x, h, -1)),
            [-26, h, 0],
            wall(-31, h, 1)
        ];
    };
    base.strip(section(-5), section(207), 0x46566a);
    const roof = section(207);
    for (let i = 1; i < roof.length; i++)
        base.triangle(roof[i - 1], roof[i], [0, 207, 0], lead);
    for (let i = 1; i <= 57; i++) {
        const y = i * 3.54;
        const band = (/** @type {number} */ h) =>
            section(h).map(([x, y, z]) => [x * 1.006, y, z * 1.009]);
        mid.strip(band(y), band(y + 0.98), i % 14 === 0 ? 0x808689 : 0x79878e);
    }
    for (const s of sides)
        for (let i = -30; i <= 30; i += 2) {
            const x = i,
                z = s * (19.3 - 0.006 * i * i);
            near.quad(
                [x - 0.14, 0, z],
                [x + 0.14, 0, z],
                [x + 0.14, 207, z],
                [x - 0.14, 207, z],
                0x819098
            );
        }
    base.box(0, 207, 0, 35, 3, 13, 0x5b636b);
    mid.revolve(
        0,
        0,
        [
            [12, 210.1],
            [11.5, 210.1]
        ],
        trim,
        32
    );
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
function latinQuarter(base, mid, near) {
    for (const p of pantheon.slice(0, 2)) {
        base.block(p, -5, 28, stone);
        cornice(mid, p, 22);
        facade(mid, p, [[6, 16]], 5.8);
        base.block(p, 23, 8, lead, p.w > p.d ? p.w : 3, p.w > p.d ? 3 : p.d);
    }
    // West portico and triangular pediment.
    base.box(-52, -3, 0, 20, 5, 44, trim);
    for (let j = 0; j < 8; j++) {
        const z = 5.28 * (j - 3.5);
        for (const x of [-58, -50]) {
            base.column(x, 2, z, 1.21, 17, stone, 10);
            mid.column(x, 18, z, 1.66, 1.4, trim);
            mid.column(x, 2, z, 1.6, 1, trim);
        }
    }
    base.box(-52, 19, 0, 20, 3.8, 43, stone);
    base.triangle([-62, 22, -21.5], [-62, 22, 21.5], [-62, 29, 0], shade);
    for (const s of sides) {
        base.quad(
            [-62, 22, s * 22],
            [-62, 29, 0],
            [-41, 29, 0],
            [-41, 22, s * 22],
            lead
        );
        mid.bar([-62.3, 22, s * 22], [-62.3, 29, 0], 1.7, trim);
    }
    base.column(1, 25, 0, 15, 29, shade, 36);
    for (let i = -5; i <= 5; i++)
        near.box(-63, 20, i * 3.6, 0.6, 1.55, 1.45, trim);
    for (let i = 0; i < 7; i++)
        mid.box(-62 - i, -2 - i * 0.28, 0, 1.2, 3.8, 44, trim);
    for (let i = 0; i < 32; i++) {
        const a = (tau * i) / 32;
        mid.column(1 + 17 * Math.cos(a), 30, 17 * Math.sin(a), 0.8, 14, trim);
    }
    for (const [h, r] of [
        [29, 19],
        [43, 19],
        [46, 16.5],
        [53, 16]
    ])
        base.column(1, h, 0, r, 1.6, trim, 36);
    const dome = [
        [15, 54],
        [14.5, 60],
        [12, 66],
        [8, 70],
        [4, 72],
        [0, 72]
    ];
    base.revolve(1, 0, dome, lead, 36);
    for (let i = 0; i < 16; i++) {
        const a = (tau * i) / 16;
        const pt = (/** @type {number[]} */ [r, h]) => [
            1 + r * Math.cos(a),
            h,
            r * Math.sin(a)
        ];
        for (let j = 1; j < 5; j++)
            near.bar(pt(dome[j - 1]), pt(dome[j]), 0.45, slate);
    }
    base.column(1, 72, 0, 3.6, 6, stone, 16);
    base.revolve(
        1,
        0,
        [
            [4, 78],
            [3, 80],
            [0, 81]
        ],
        slate
    );
    mid.bar([1, 80, 0], [1, 83, 0], 0.48, gold);
    mid.bar([1, 82, -1], [1, 82, 1], 0.45, gold);
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
function stadium(base, mid, near) {
    // The DEM varies across the park. Keep the playing field level and
    // above the terrain, with the seating bowl rising away from it.
    base.revolve(
        0,
        0,
        [
            [128, -9, 147],
            [128, 32, 147],
            [118, 40, 139],
            [45, 6, 67],
            [0, 6, 0]
        ],
        0xa8acae,
        72
    );
    base.revolve(
        0,
        0,
        [
            [46, 6.12, 68],
            [0, 6.12, 0]
        ],
        0x95584b,
        64
    );
    base.box(0, 6.15, 0, 70, 0.15, 108, 0x507842);
    for (let i = -5; i < 5; i += 2)
        mid.box(0, 6.3, (i + 0.5) * 10.4, 69, 0.04, 10.4, 0x60894b);
    for (const s of sides) {
        mid.box(s * 33.6, 6.35, 0, 0.32, 0.06, 105, trim);
        mid.box(0, 6.35, s * 52, 67, 0.06, 0.36, trim);
        near.box(0, 6.35, s * 36, 40, 0.08, 0.36, trim);
        for (const k of sides)
            near.box(k * 20, 6.35, s * 44, 0.36, 0.08, 16, trim);
    }
    mid.box(0, 6.35, 0, 67, 0.06, 0.38, trim);
    mid.revolve(
        0,
        0,
        [
            [9.5, 6.42],
            [9.1, 6.42]
        ],
        trim
    );
    for (let i = 0; i < 3; i++) {
        const r = 46 + i * 24,
            h = 6.9 + i * 11;
        base.revolve(
            0,
            0,
            [
                [r, h, r + 22],
                [r + 22, h + 10, r + 44]
            ],
            i === 1 ? 0x71819b : 0x65819a,
            72
        );
        mid.revolve(
            0,
            0,
            [
                [r, h, r + 22],
                [r, h - 1.6, r + 22]
            ],
            0x304355,
            72
        );
    }
    base.revolve(
        0,
        0,
        [
            [54, 45, 83],
            [54, 48, 83],
            [86, 49, 111]
        ],
        0xb3c6c6,
        72
    );
    base.revolve(
        0,
        0,
        [
            [86, 49, 111],
            [142, 48, 163],
            [142, 44, 163],
            [54, 45, 83]
        ],
        0xe0e1dc,
        72
    );
    for (let i = 0; i < 4; i++) {
        const h = 7 * i + 4;
        mid.revolve(
            0,
            0,
            [
                [128.3, h, 147.3],
                [128.3, h + 3.7, 147.3]
            ],
            0x586776,
            72
        );
    }
    for (const [i, [x, z]] of mastPositions.entries()) {
        base.column(x, -7, z, 1.54, 72, 0xe2e1d8);
        const a = (i * tau) / 18;
        for (const s of sides) {
            const u = a + s * 0.13;
            mid.bar(
                [x, 65, z],
                [95 * Math.cos(u), 49, 120 * Math.sin(u)],
                0.85,
                slate
            );
            near.bar(
                [54 * Math.cos(u), 48, 83 * Math.sin(u)],
                [142 * Math.cos(u), 48.5, 163 * Math.sin(u)],
                0.8,
                lead
            );
        }
        mid.bar([x * 0.83, 33, z * 0.83], [x, 1, z], 8, shade);
    }
}
/** @param {Batch} base @param {Batch} mid @param {Batch} near */
function opera(base, mid, near) {
    for (const p of garnier) {
        base.block(p, -6, p.h + 1, stone);
        cornice(mid, p, p.h - 5);
        facade(
            mid,
            p,
            [
                [2, 7],
                [10, 19]
            ],
            4.8
        );
        base.block(p, p.h - 4.9, 5, slate, p.w - 7, p.d - 7);
    }
    for (const s of sides) {
        const x = 36 * s;
        base.column(x, -4, 2, 12, 25, stone, 24);
        base.revolve(
            x,
            2,
            [
                [13, 21],
                [9, 27],
                [0, 29]
            ],
            copper
        );
        for (let i = 0; i < 16; i++) {
            const a = (tau * i) / 16;
            mid.column(
                x + 12 * Math.cos(a),
                5,
                2 + 12 * Math.sin(a),
                0.65,
                15,
                trim
            );
        }
    }
    // Green auditorium dome in front of the taller stage house.
    base.column(0, 26, 10, 24, 10, shade, 32);
    base.revolve(
        0,
        10,
        [
            [25, 35],
            [24, 40],
            [19, 45],
            [11, 49],
            [0, 50]
        ],
        copper,
        32
    );
    for (let i = 0; i < 24; i++) {
        const a = (tau * i) / 24;
        const p = (/** @type {number} */ r, /** @type {number} */ h) => [
            r * Math.cos(a),
            h,
            10 + r * Math.sin(a)
        ];
        mid.bar(p(24, 40), p(19, 45), 0.6, gold);
        mid.bar(p(19, 45), p(11, 49), 0.6, gold);
        mid.bar(p(11, 49), p(0, 50), 0.6, gold);
    }
    // The stage house stands above the auditorium. Flanking roofs and
    // lanterns break up the two long ridges over the foyers.
    for (const s of sides) {
        base.block(wing(s * 26, -7, 11, 101, 6), 30, 4, lead, 2, 96);
        for (let i = 0; i < 8; i++)
            mid.box(s * 26, 33, -47 + i * 12, 3, 1.7, 5, glass);
    }
    base.block(wing(0, 49, 42, 18, 6), 30, 6, lead, 36, 4);
    mid.box(0, 36, 49, 28, 0.7, 3, glass);
    base.box(0, 26, -26, 48, 23, 29, stone);
    facade(
        mid,
        wing(0, -26, 48, 29, 23),
        [
            [33, 38],
            [40, 46]
        ],
        5
    );
    mid.box(0, 48, -26, 50, 0.9, 31, trim);
    for (let i = -21; i <= 21; i += 3)
        for (const s of sides)
            near.bar([i, 49, -26 + s * 16.1], [i, 62.2, -26 + s], 0.38, lead);
    base.block(wing(0, -26, 50, 32, 1), 49, 13, slate, 46, 2);
    mid.bar([-23, 62, -26], [23, 62, -26], 1.4, copper);
    base.column(0, 62, -26, 2, 6, copper);
    near.bar([-3, 66, -26], [3, 69, -26], 1.4, gold);
    base.box(0, 1, 71.2, 51, 21, 1, shade);
    for (let i = -3; i <= 3; i++) {
        const x = i * 7;
        mid.box(x, 2, 72, 4.7, 6, 1, windowColor);
        mid.box(x, 11, 72, 4.8, 9, 1, windowColor);
        for (const s of sides) {
            mid.column(x + s * 2.7, 9, 73, 0.65, 13, trim);
            near.column(x + s * 2.7, 21, 73, 0.89, 1, gold);
        }
    }
    for (const s of sides) {
        base.box(s * 25, 1, 63, 8, 27, 17, stone);
        mid.column(s * 25, 28, 65, 2.1, 5, gold);
        for (const k of sides)
            near.bar([s * 25, 30, 65], [s * 25 + k * 3, 35, 65], 2.2, gold);
    }
    mid.box(0, 22, 72, 55, 1, 3, gold);
    for (let i = -6; i <= 6; i++)
        mid.box(i * 3.3, 24, 70, 0.87, 3.5, 1.2, trim);
    for (let i = 0; i < 6; i++)
        base.box(0, -1.7 - i * 0.25, 72 + i, 51, 3, 1.1, trim);
}
/** @type {Record<string,(base:Batch,mid:Batch,near:Batch,ground:Ground)=>void>} */
const models = {
    accor,
    radio,
    tokyo,
    chappe,
    bourbon: civic('bourbon'),
    'quai-orsay': civic('quai-orsay'),
    luxembourg: civic('luxembourg'),
    elysee: civic('elysee'),
    matignon: civic('matignon'),
    ville: civic('ville'),
    'palais-royal': civic('palais-royal'),
    justice: civic('justice'),
    finance: civic('finance'),
    tribunal: civic('tribunal'),

    'gare-nord': station('gare-nord'),
    'gare-est': station('gare-est'),
    'saint-lazare': station('saint-lazare'),
    'gare-montparnasse': station('gare-montparnasse'),
    'gare-lyon': station('gare-lyon'),
    austerlitz: station('austerlitz'),
    'gare-bercy': station('gare-bercy'),
    arena,
    parc,
    bnf: library,
    fondation,
    geode,
    philharmonie,
    'tour-first': tower('tour-first'),
    hekla: tower('hekla'),
    'saint-gobain': tower('saint-gobain'),
    'tour-d2': tower('tour-d2'),
    majunga: tower('majunga'),
    'the-link': tower('the-link'),
    areva: tower('areva'),
    coupole: tower('coupole'),
    vincennes,
    versailles,
    chaillot: trocadero,
    'grand-palais': grandPalais,
    'petit-palais': petitPalais,
    louvre: palace,
    montparnasse,
    pantheon: latinQuarter,
    'stade-france': stadium,
    garnier: opera,
    orsay,
    concorde,
    pompidou,
    'sainte-chapelle': chapelle,
    bastille
};

/** @param {ReturnType<import('./parisLandmarks.js').parisLandmarks>[number]} l
 * @param {import('./geography.js').Geography} world
 * @param {THREE.MeshLambertMaterial} paint */
export function createArchitecture(l, world, paint) {
    const group = new THREE.Group(),
        base = world.height(l.x, l.z);
    group.name = l.name;
    group.rotation.y = l.yaw;
    group.position.set(l.x, base, l.z);
    const ground = (/** @type {number} */ x, /** @type {number} */ z) =>
        world.height(
            l.x + x * Math.cos(l.yaw) + z * Math.sin(l.yaw),
            l.z - x * Math.sin(l.yaw) + z * Math.cos(l.yaw)
        ) - base;
    const batches = [new Batch(), new Batch(), new Batch()];
    models[l.id](batches[0], batches[1], batches[2], ground);
    return layeredModel(
        group,
        batches,
        l.id === 'geode' ? mirrorPaint(paint) : paint,
        Math.max(l.width, l.depth) / 2
    );
}

/** Apply the same distance transitions to buildings and bridge ornaments.
 * @param {THREE.Group} group @param {Batch[]} batches
 * @param {THREE.MeshLambertMaterial} paint @param {number} radius */
export function layeredModel(group, batches, paint, radius, detailScale = 1) {
    const layers = batches.map((batch, i) => {
        const material = i ? paint.clone() : paint;
        if (i) {
            material.polygonOffset = true;
            material.polygonOffsetUnits = -i;
            material.transparent = true;
            material.forceSinglePass = true;
        }
        const mesh = new THREE.Mesh(batch.geometry(), material);
        mesh.castShadow = !i;
        mesh.receiveShadow = true;
        mesh.renderOrder = i;
        group.add(mesh);
        return mesh;
    });
    /** @param {{x:number,y:number,z:number}} camera @param {string} quality */
    function update(camera, quality) {
        const scale =
            quality === 'high' ? 1 : quality === 'balanced' ? 0.74 : 0.48;
        const distance = Math.hypot(
            camera.x - group.position.x,
            camera.y - group.position.y,
            camera.z - group.position.z
        );
        for (let i = 1; i < layers.length; i++) {
            const limit =
                (i === 1 ? 2300 : 1050) * scale * detailScale + radius;
            const layer = layers[i];
            layer.visible = distance < limit;
            layer.material.opacity =
                1 - THREE.MathUtils.smoothstep(distance, 0.67 * limit, limit);
        }
    }
    return { group, update };
}
