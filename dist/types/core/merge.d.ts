import { type Evidence, type EvidenceType, type LinkDef, type MergedLink } from "./types.js";
/** Canonical, direction-invariant identity of a link relationship. */
export declare function canonicalLinkKey(l: LinkDef): string;
export declare const CONFIDENCE_DEFAULTS: Record<EvidenceType, number>;
export declare function evidenceConfidence(e: Evidence): number;
/** Noisy-OR combination of independent evidence, capped at 0.99. */
export declare function combineConfidence(values: number[]): number;
export interface Freshness {
    fresh: Evidence[];
    expired: Evidence[];
}
export declare function splitFreshness(evidence: Evidence[], nowMs: number): Freshness;
export interface MergeOptions {
    now?: Date | number;
}
/**
 * Merge raw link reports into canonical relationships.
 * Links whose only evidence is expired stay as `stale` for one grace TTL
 * (the producer TTL, default 900s) and are then dropped, unless
 * manualOverride. Withdrawn-only links drop immediately.
 */
export declare function mergeLinks(links: LinkDef[], options?: MergeOptions): MergedLink[];
export declare function structuredCloneSafe<T>(value: T): T;
