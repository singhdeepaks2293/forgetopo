import { type BlastResult, type PathResult } from "./core/graph.js";
import type { Renderer } from "./core/renderer.js";
import { TopologyStore, type FilterQuery, type FilterResult } from "./core/store.js";
import type { Patch, TopologyData } from "./core/types.js";
export * from "./core/types.js";
export { validateTopology, assertValidTopology, TopologyValidationError, type ValidationResult } from "./core/validate.js";
export { canonicalLinkKey, mergeLinks, combineConfidence, CONFIDENCE_DEFAULTS, type MergeOptions, } from "./core/merge.js";
export { TopologyStore, snapshotDiff, type FilterQuery, type FilterResult, type CollapsedView, type SnapshotDiff, } from "./core/store.js";
export { shortestPath, blastRadius, neighbours, linkCost, type PathResult, type BlastResult } from "./core/graph.js";
export { tierLayout, forceLayout, nodeRank, mulberry32, type Positions, type TierOptions, type ForceOptions, } from "./core/layout.js";
export { fromNetJson, type NetJsonNetworkGraph } from "./core/netjson.js";
export { NullRenderer, type Renderer, type RendererHandlers, type RenderView, type Highlight, } from "./core/renderer.js";
export { FORCE_WORKER_SOURCE, runForceInWorker } from "./core/forceWorker.js";
export { CytoscapeRenderer } from "./adapter/cytoscapeAdapter.js";
export type LayoutName = "tier" | "force" | "preset";
export type TopologyEvent = "nodeClick" | "linkClick" | "backgroundClick" | "positionChange" | "hover";
export interface TopologyOptions {
    data?: TopologyData;
    layout?: LayoutName;
    /** Inject a custom renderer (SPI). Default: Cytoscape adapter. */
    renderer?: Renderer;
    /** Fixed clock for evidence freshness (tests). Default: now. */
    now?: Date | number;
    forceSeed?: number;
    onNodeClick?(nodeId: string): void;
    onLinkClick?(linkId: string): void;
    onBackgroundClick?(): void;
    onPositionChange?(nodeId: string, pos: {
        x: number;
        y: number;
    }): void;
    onHover?(kind: "node" | "link" | null, id: string | null): void;
}
export interface Topology {
    setData(data: TopologyData): void;
    patch(patch: Patch): void;
    filter(query: FilterQuery | null): FilterResult | null;
    layout(name: LayoutName): Promise<void>;
    highlightPath(fromNodeId: string, toNodeId: string): PathResult | null;
    blastRadius(nodeId: string, hops: number): BlastResult;
    neighbours(nodeId: string): {
        nodeIds: string[];
        linkIds: string[];
    };
    collapseGroup(groupId: string): void;
    expandGroup(groupId: string): void;
    clearHighlight(): void;
    pinNode(nodeId: string, pinned?: boolean): void;
    setPosition(nodeId: string, pos: {
        x: number;
        y: number;
    }): void;
    exportJSON(): TopologyData;
    exportPNG(): Promise<string>;
    fit(): void;
    zoomBy(factor: number): void;
    on(event: TopologyEvent, handler: (...args: never[]) => void): void;
    readonly store: TopologyStore;
    destroy(): void;
}
export declare function createTopology(container: unknown, options?: TopologyOptions): Topology;
export declare const VERSION = "0.1.0";
