import type { TopologyData } from "./types.js";
interface NetJsonNode {
    id: string;
    label?: string;
    properties?: Record<string, unknown> & {
        location?: {
            lat?: number;
            lng?: number;
        };
        category?: string;
        status?: string;
    };
}
interface NetJsonLink {
    source: string;
    target: string;
    cost?: number;
    properties?: Record<string, unknown> & {
        status?: string;
    };
}
export interface NetJsonNetworkGraph {
    type?: string;
    protocol?: string;
    version?: string;
    nodes: NetJsonNode[];
    links: NetJsonLink[];
}
/** Convert a NetJSON NetworkGraph object into forgetopo/1. */
export declare function fromNetJson(input: NetJsonNetworkGraph, now?: Date): TopologyData;
export {};
