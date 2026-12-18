import { type LinkDef, type MergedLink, type NodeDef, type Patch, type Status, type TopologyData } from "./types.js";
export interface FilterQuery {
    text?: string;
    kinds?: string[];
    statuses?: Status[];
    vlan?: number;
    vrf?: string;
    evidenceTypes?: string[];
    minConfidence?: number;
}
export interface FilterResult {
    nodeIds: string[];
    linkIds: string[];
}
export interface CollapsedView {
    nodes: NodeDef[];
    links: MergedLink[];
}
export declare class TopologyStore {
    private nodes;
    private rawLinks;
    private merged;
    private nowMs;
    /** View state that survives data refresh: positions + pins. */
    readonly positions: Map<string, {
        x: number;
        y: number;
    }>;
    readonly pinned: Set<string>;
    constructor(now?: Date | number);
    setNow(now: Date | number): void;
    private remerge;
    setData(data: TopologyData): void;
    patch(p: Patch): void;
    getNodes(): NodeDef[];
    getNode(id: string): NodeDef | undefined;
    getLinks(): MergedLink[];
    getRawLinks(): LinkDef[];
    setPosition(id: string, pos: {
        x: number;
        y: number;
    }): void;
    pin(id: string, pinned?: boolean): void;
    /** Export current merged view as forgetopo/1 JSON. */
    snapshot(): TopologyData;
    filter(q: FilterQuery): FilterResult;
    /**
     * Collapse the given group node ids: members hide, one aggregate edge per
     * visible-endpoint pair with count + worst status
     * (down > degraded > unknown > up). Internal links disappear.
     */
    collapsedView(collapsedGroupIds: ReadonlySet<string>): CollapsedView;
}
export interface SnapshotDiff {
    addedNodeIds: string[];
    removedNodeIds: string[];
    changedNodeIds: string[];
    addedLinkKeys: string[];
    removedLinkKeys: string[];
    changedLinkKeys: string[];
}
/** Diff two snapshots by stable node id and canonical link key. */
export declare function snapshotDiff(a: TopologyData, b: TopologyData, now?: number): SnapshotDiff;
