export interface Point {
    x: number;
    y: number;
    z: number;
}
export interface Drone extends Point {
    speed?: number;
    id: number;
    yaw: number;
    zone: string;
    wave: number;
}
export interface Wreck extends Point {
    origin: Point;
    heading: number;
    speed: number;
    age: number;
    landed: number;
    clearance: number;
    water: boolean;
    shotId: number;
    yaw: number;
    pitch: number;
    roll: number;
}
export interface Shot extends Point {
    shooter: string;
    id: number;
    targetId: number;
    station: number;
    remaining: number;
    yaw: number;
    pitch: number;
    roll: number;
}
export interface Cue extends Point {
    shooter?: string;
    kind:
        | 'start'
        | 'wave'
        | 'kill'
        | 'clear'
        | 'impact'
        | 'warning'
        | 'defeat'
        | 'launch'
        | 'empty'
        | 'reload'
        | 'lock'
        | 'lost'
        | 'miss'
        | 'win';
    id: number;
    time: number;
    zone: string;
}
export interface Game {
    time: number;
    wave: number;
    ammo: number;
    reload: number;
    score: number;
    teamScore: number;
    impacts: number;
    limit: number;
    status: 'running' | 'won' | 'lost';
    lock: 'idle' | 'seeking' | 'locked';
    targetId: number | null;
    drones: Drone[];
    shots: Shot[];
    wrecks: Wreck[];
    events: Cue[];
    pins: Cue[];
}
export type Mode =
    | 'radar'
    | 'visual'
    | 'lock'
    | 'homing'
    | 'rack'
    | 'impact'
    | 'single'
    | 'wave'
    | 'endless';
export interface Aim {
    id: number;
    x: number;
    y: number;
    distance: number;
    azimuth: number;
    elevation: number;
    visual: boolean;
    radar: boolean;
    inside: boolean;
    seekerScore?: number;
}

export interface Friendly extends Point {
    pitch?: number;
    roll?: number;
    gear?: number;
    speed?: number;
    phase?: string;
    ammo?: number;
    reload?: number;
    score?: number;
    targetId?: number;
    id: string;
    yaw: number;
    range: number;
    kind: 'fighter' | 'ground' | 'awacs';
    zone: string;
}
export interface Report extends Point {
    id: number;
    heading: number;
    speed: number;
    owner: string;
    zone: string;
    sources: string[];
    local: boolean;
    engaged: boolean;
    visual: boolean;
    age: number;
}
export interface Tactical {
    tracks: Report[];
    sensors: Friendly[];
    sectors: { zone: string; pilot: string; points: number[][] }[];
    selected: number | null;
    aims: Aim[];
    state: Game;
    range: number;
}
