import type { MergedLink, NodeDef } from "./types.js";
export type Positions = Map<string, {
    x: number;
    y: number;
}>;
export declare function nodeRank(n: NodeDef): number;
export interface TierOptions {
    xSpacing?: number;
    ySpacing?: number;
    sweeps?: number;
}
/** Deterministic: same input (any order) -> same positions. */
export declare function tierLayout(nodes: NodeDef[], links: MergedLink[], options?: TierOptions): Positions;
/** Seeded PRNG (mulberry32) so force layout is reproducible. */
export declare function mulberry32(seed: number): () => number;
export interface ForceOptions {
    seed?: number;
    iterations?: number;
    width?: number;
    height?: number;
    /** Warm-start positions (e.g. from previous layout / patch). */
    initial?: Positions;
    pinned?: ReadonlySet<string>;
    theta?: number;
}
/** Fruchterman-Reingold force layout with Barnes-Hut repulsion. */
export declare function forceLayout(nodes: NodeDef[], links: MergedLink[], options?: ForceOptions): Positions;
