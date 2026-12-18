import type { MergedLink } from "./types.js";
export interface PathResult {
    nodeIds: string[];
    linkIds: string[];
    cost: number;
}
/** Link cost: down links are unusable, low confidence costs more. */
export declare function linkCost(l: MergedLink): number;
export declare function shortestPath(links: MergedLink[], from: string, to: string): PathResult | null;
export interface BlastResult {
    nodeIds: string[];
    linkIds: string[];
    hops: Record<string, number>;
}
/** Everything reachable within `hops` of a node (impact view). */
export declare function blastRadius(links: MergedLink[], from: string, hops: number): BlastResult;
export declare function neighbours(links: MergedLink[], nodeId: string): {
    nodeIds: string[];
    linkIds: string[];
};
