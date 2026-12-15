declare namespace SC {
    const catalogue: [string, string, number[]][];
}
declare namespace SC {
    const notes: string[];
    const roles: readonly ["Drone", "Chords", "Arpeggio", "Melody", "Pulse", "Texture"];
    const patches: readonly ["Velvet", "Reed", "Glass", "Mallet", "Sub", "Dust", "Air", "Pluck"];
    type Patch = typeof patches[number];
    interface Player {
        id?: number;
        rhythm?: Rhythm;
        source?: number;
        relation?: Relation;
        delayed?: boolean;
        name: string;
        role: typeof roles[number];
        patch: Patch;
        octave: number;
        enabled: boolean;
        pattern: number[];
    }
    interface Group {
        parent?: number;
        bits?: number;
        name: string;
        level: number;
        activity: number;
        players: Player[];
    }
    interface Score {
        pcs: number[];
        groups: Group[];
    }
    interface Bar {
        legacy?: boolean;
        window?: number;
        memory?: Memory;
        score: Score;
        seed: number;
        bpm: number;
        move: string;
        mix: number[];
    }
    interface Event {
        beat: number;
        length: number;
        pitch: number;
        patch: Patch;
        gain: number;
        group: number;
        pan: number;
    }
    const mod: (x: number, n?: number) => number;
    const clamp: (x: number, min: number, max: number) => number;
    function random(seed: number): () => number;
    function initial(): Score;
    const int: (x: number, a: number, b: number) => boolean;
    function valid(s: Score): boolean;
}
declare namespace SC {
    const mask: (pcs: number[]) => number;
    const pitchesOf: (m: number) => number[];
    function vector(pcs: number[]): number[];
    const sets: Map<number, {
        id: string;
        name: string;
        t: number;
        pcs: number[];
        iv: string;
    }>;
    const forte: (pcs: number[]) => {
        id: string;
        name: string;
        t: number;
        pcs: number[];
        iv: string;
    };
    const fullName: (pcs: number[]) => string;
    function harmonic(pcs: number[]): string[];
    function parseForte(key: string): number[] | undefined;
    function related(pcs: number[], mode: string): number[][];
    function allocation(s: Score, i: number): number;
    function redistribute(s: Score, action: string): void;
    function changeField(s: Score, pcs: number[]): void;
}
declare namespace SC {
    export const rhythms: readonly ["Pattern", "Euclidean", "Walsh", "Sparse", "Free"];
    export const relations: readonly ["Imitation", "Canon", "Response"];
    export type Relation = typeof relations[number];
    export interface Rhythm {
        kind: typeof rhythms[number];
        period: number;
        amount: number;
    }
    type Note = Pick<Event, "beat" | "length" | "pitch">;
    export type Memory = Record<number, Note[]>;
    export const musicians: (s: Score) => Player[];
    export function identify(s: Score): void;
    export function validArrangement(s: Score): boolean;
    export interface BehaviourInput {
        root: number;
        degree: number;
        k: number;
        gap: number;
        n: number;
        rng: () => number;
    }
    export type Behaviour = (input: BehaviourInput) => [degree: number, length: number];
    export const behaviours: Record<Player["role"], Behaviour>;
    export function onsets(p: Player, window: number, rng: () => number): number[];
    export function renderWindow({ score, seed, legacy, window, memory }: Bar): {
        events: Event[];
        memory: Memory;
    };
    export const plan: (bar: Bar) => Event[];
    export {};
}
declare namespace SC {
    export interface Move {
        revision?: number;
        features?: Features;
        terms?: Record<string, number>;
        title: string;
        detail: string;
        score: Score;
        cost: number;
        weight: number;
        family: number;
    }
    export type Model = "Uniform" | "Boltzmann" | "Continuity";
    type Emit = (title: string, detail: string, cost: number, edit: (s: Score) => void) => void;
    export type Operator = (s: Score, r: () => number, emit: Emit, past: Score[]) => void;
    export const operators: Operator[];
    export const defaults: {
        limit: number;
        common: number;
        novelty: number;
        diversity: number;
        budget: number;
    };
    export type Settings = typeof defaults;
    export const bounds: Record<keyof Settings, number[]>;
    export function settingsOK(x: Settings): boolean;
    export function features(a: Score, b: Score, past: Score[]): {
        common: number;
        distance: number;
        onset: number;
        register: number;
        texture: number;
        repetition: number;
    };
    export type Features = ReturnType<typeof features>;
    export interface Scorer {
        id: string;
        version: number;
        controls: string[];
        terms: (f: Features, cost: number) => Record<string, number>;
    }
    export const models: Record<Model, Scorer>;
    export interface Preferences {
        enabled: boolean;
        counts: number[];
    }
    export const neutral: () => Preferences;
    export const preferencesOK: (p: Preferences) => boolean;
    export function propose(score: Score, seed: number, past: Score[], model: Model, explore: number, settings?: {
        limit: number;
        common: number;
        novelty: number;
        diversity: number;
        budget: number;
    }, revision?: number, preferences?: Preferences): {
        pool: Move[];
        choices: Move[];
        rejected: Record<string, number>;
    };
    export function sample(list: Move[], r: () => number, weight?: (m: Move) => number): Move;
    export {};
}
declare namespace SC {
    const versions: {
        version: number;
        planner: number;
        random: number;
        models: number;
    };
    interface Fork {
        id: number;
        parent: number;
        score: Score;
        title: string;
    }
    const barSeed: (seed: number, n: number) => number;
    class Conductor {
        private score;
        private seed;
        private past;
        private round;
        private model;
        private explore;
        private settings;
        private preferences;
        private pending?;
        private learnPending;
        configureLearning(p: Preferences): void;
        private hold;
        private age;
        private bar;
        private revision;
        private memory;
        private move;
        private result;
        private forks;
        private cursor;
        constructor(score?: Score, seed?: number, past?: Score[], round?: number, model?: Model, explore?: number, settings?: {
            limit: number;
            common: number;
            novelty: number;
            diversity: number;
            budget: number;
        }, forks?: Fork[], cursor?: number, preferences?: Preferences);
        get snapshot(): {
            readonly preferences: Preferences;
            readonly score: Score;
            readonly pending: Move | undefined;
            readonly hold: boolean;
            readonly age: number;
            readonly bar: number;
            readonly move: string;
            readonly round: number;
            readonly past: Score[];
            readonly result: {
                pool: Move[];
                choices: Move[];
                rejected: Record<string, number>;
            };
            readonly revision: number;
            readonly seed: number;
            readonly forks: Fork[];
            readonly cursor: number;
            readonly memory: Memory;
        };
        private generate;
        resample(model?: Model, explore?: number, settings?: {
            limit: number;
            common: number;
            novelty: number;
            diversity: number;
            budget: number;
        }): void;
        private path;
        private wait;
        follow(path: Move[], wait: boolean): void;
        cancel(): void;
        toggleHold(): void;
        resetAge(): void;
        rewind(): void;
        choose(m: Move, live: boolean): boolean;
        private commit;
        advance(auto: boolean, rate: number, bpm: number, mix: number[], editing?: boolean): Bar;
    }
    function previewBars(scores: Score[], seed: number, bar: number, bpm: number, mix: number[], memory: Memory): {
        score: Score;
        seed: number;
        window: number;
        bpm: number;
        mix: number[];
        memory: Memory;
        move: string;
    }[];
    function memoryOK(m: Memory | undefined): boolean;
    function migrate(d: any): any;
}
declare namespace SC {
    interface Clock {
        readonly currentTime: number;
    }
    interface Renderer {
        ctx: Clock;
        play(e: Event, t: number, seconds: number): void;
        mix(levels: number[], time?: number): void;
        reset(): void;
        readonly voices: number;
    }
    class MockRenderer implements Renderer {
        ctx: {
            currentTime: number;
        };
        events: Event[];
        ends: number[];
        get voices(): number;
        play(e: Event, t: number, seconds: number): void;
        mix(): void;
        reset(): void;
    }
    class Synth<C extends BaseAudioContext = AudioContext> implements Renderer {
        get voices(): number;
        ctx: C;
        constructor(context?: C);
        master: GainNode;
        meter: AnalyserNode;
        noise: AudioBuffer;
        buses: GainNode[];
        delay: DelayNode;
        active: Set<AudioScheduledSourceNode>;
        private setup;
        reset(): void;
        mix(levels: number[], time?: number): void;
        play(e: Event, t: number, seconds: number): void;
    }
    class Transport {
        synth: Renderer;
        private getBar;
        private done;
        private clock;
        start: number;
        next: number;
        period: number;
        timer: number;
        events: Event[];
        index: number;
        constructor(synth: Renderer, getBar: () => Bar | undefined, done: () => void, clock?: Clock);
        late: number;
        peak: number;
        private generation;
        run(): void;
        stop(): void;
        tick(): void;
        private schedule;
    }
}
declare namespace SC {
    const contracts: {
        readonly behaviour: 1;
        readonly operator: 1;
        readonly scorer: 1;
        readonly renderer: 1;
        readonly personality: 1;
    };
    function wav(buffer: AudioBuffer): Blob;
    function bounce(tape: Bar[], level: number): Promise<Blob>;
    const methods: readonly ["Sample", "Index", "Grammar", "Evolution"];
    interface Search {
        score: Score;
        seed: number;
        settings: Settings;
        model: Model;
        explore: number;
        revision: number;
        preferences?: Preferences;
        method: typeof methods[number];
        depth: number;
        past: Score[];
    }
    function continuations(q: Search): Move[][];
    function wavetable(ctx: AudioContext, destination: AudioNode, pitch: number): Promise<void>;
}
declare namespace SC {
    const $: (id: string) => HTMLElement;
    const input: (id: string) => HTMLInputElement;
    const icon: (id: string, size?: number) => string;
    const repeat: (n: number, f: (i: number) => string) => string;
    function art(index: number): string;
    function field(): (time: number, pcs: number[], meter?: AnalyserNode) => void;
}
declare namespace SC {
    function picker(draft: Score, apply: (pcs: number[]) => void): void;
    function matrix(s: Score): void;
    function parts(s: Score, p: Player, key: string): void;
}
declare function createEngine(): typeof SC;
declare namespace SC {
}
