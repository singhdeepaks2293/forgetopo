// SPDX-License-Identifier: Apache-2.0
// ForgeTopo public API. createTopology(container, options) for browsers;
// headless core exports below for tests / servers / custom renderers.
import { CytoscapeRenderer } from "./adapter/cytoscapeAdapter.js";
import { runForceInWorker } from "./core/forceWorker.js";
import { blastRadius as blast, neighbours, shortestPath, type BlastResult, type PathResult } from "./core/graph.js";
import { forceLayout, tierLayout, type Positions } from "./core/layout.js";
import type { Renderer, RendererHandlers } from "./core/renderer.js";
import { TopologyStore, type FilterQuery, type FilterResult } from "./core/store.js";
import type { Patch, TopologyData } from "./core/types.js";

export * from "./core/types.js";
export { validateTopology, assertValidTopology, TopologyValidationError, type ValidationResult } from "./core/validate.js";
export {
  canonicalLinkKey, mergeLinks, combineConfidence, CONFIDENCE_DEFAULTS,
  type MergeOptions,
} from "./core/merge.js";
export {
  TopologyStore, snapshotDiff,
  type FilterQuery, type FilterResult, type CollapsedView, type SnapshotDiff,
} from "./core/store.js";
export { shortestPath, blastRadius, neighbours, linkCost, type PathResult, type BlastResult } from "./core/graph.js";
export {
  tierLayout, forceLayout, nodeRank, mulberry32,
  type Positions, type TierOptions, type ForceOptions,
} from "./core/layout.js";
export { fromNetJson, type NetJsonNetworkGraph } from "./core/netjson.js";
export {
  NullRenderer,
  type Renderer, type RendererHandlers, type RenderView, type Highlight,
} from "./core/renderer.js";
export { FORCE_WORKER_SOURCE, runForceInWorker } from "./core/forceWorker.js";
export { CytoscapeRenderer } from "./adapter/cytoscapeAdapter.js";

export type LayoutName = "tier" | "force" | "preset";
export type TopologyEvent =
  | "nodeClick" | "linkClick" | "backgroundClick" | "positionChange" | "hover";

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
  onPositionChange?(nodeId: string, pos: { x: number; y: number }): void;
  onHover?(kind: "node" | "link" | null, id: string | null): void;
}

export interface Topology {
  setData(data: TopologyData): void;
  patch(patch: Patch): void;
  filter(query: FilterQuery | null): FilterResult | null;
  layout(name: LayoutName): Promise<void>;
  highlightPath(fromNodeId: string, toNodeId: string): PathResult | null;
  blastRadius(nodeId: string, hops: number): BlastResult;
  neighbours(nodeId: string): { nodeIds: string[]; linkIds: string[] };
  collapseGroup(groupId: string): void;
  expandGroup(groupId: string): void;
  clearHighlight(): void;
  pinNode(nodeId: string, pinned?: boolean): void;
  setPosition(nodeId: string, pos: { x: number; y: number }): void;
  exportJSON(): TopologyData;
  exportPNG(): Promise<string>;
  fit(): void;
  zoomBy(factor: number): void;
  on(event: TopologyEvent, handler: (...args: never[]) => void): void;
  readonly store: TopologyStore;
  destroy(): void;
}

export function createTopology(container: unknown, options: TopologyOptions = {}): Topology {
  const store = new TopologyStore(options.now);
  const renderer: Renderer = options.renderer ?? new CytoscapeRenderer();
  const collapsed = new Set<string>();
  const listeners = new Map<TopologyEvent, Set<(...args: never[]) => void>>();
  const emit = (event: TopologyEvent, ...args: unknown[]) => {
    for (const fn of listeners.get(event) ?? []) (fn as (...a: unknown[]) => void)(...args);
  };
  const handlers: RendererHandlers = {
    onNodeClick: (id) => { options.onNodeClick?.(id); emit("nodeClick", id); },
    onLinkClick: (id) => { options.onLinkClick?.(id); emit("linkClick", id); },
    onBackgroundClick: () => { options.onBackgroundClick?.(); emit("backgroundClick"); },
    onPositionChange: (id, pos) => {
      store.setPosition(id, pos);
      options.onPositionChange?.(id, pos);
      emit("positionChange", id, pos);
    },
    onHover: (kind, id) => { options.onHover?.(kind, id); emit("hover", kind, id); },
  };
  renderer.mount(container, handlers);

  const portLabels = (): Map<string, string> => {
    const map = new Map<string, string>();
    for (const n of store.getNodes()) {
      for (const f of n.interfaces ?? []) map.set(f.id, f.shortName ?? f.name);
    }
    return map;
  };
  const render = () => {
    const view = store.collapsedView(collapsed);
    renderer.render({
      nodes: view.nodes,
      links: view.links,
      positions: store.positions,
      pinned: store.pinned,
      portLabels: portLabels(),
    });
  };
  const applyPositions = (positions: Positions, respectPinned: boolean) => {
    for (const [id, pos] of positions) {
      if (respectPinned && store.pinned.has(id) && store.positions.has(id)) continue;
      store.setPosition(id, pos);
    }
  };
  const runLayout = async (name: LayoutName): Promise<void> => {
    const view = store.collapsedView(collapsed);
    if (name === "preset") {
      // Saved positions win; only place nodes that have none.
      const missing = view.nodes.filter((n) => !store.positions.has(n.id));
      if (missing.length) {
        const placed = tierLayout(view.nodes, view.links);
        for (const n of missing) store.setPosition(n.id, placed.get(n.id) ?? { x: 0, y: 0 });
      }
    } else if (name === "tier") {
      applyPositions(tierLayout(view.nodes, view.links), true);
    } else {
      const seed = options.forceSeed ?? 42;
      const iterations = view.nodes.length > 2000 ? 60 : 120;
      const result = await runForceInWorker({
        nodes: view.nodes.map((n) => ({
          id: n.id,
          x: store.positions.get(n.id)?.x,
          y: store.positions.get(n.id)?.y,
          pinned: store.pinned.has(n.id),
        })),
        links: view.links.map((l) => ({ source: l.sourceNodeId, target: l.targetNodeId })),
        seed, iterations, width: 1400, height: 900,
      });
      if (result) {
        applyPositions(new Map(Object.entries(result.positions)), true);
      } else {
        // Worker unavailable: synchronous fallback (same algorithm).
        applyPositions(forceLayout(view.nodes, view.links, {
          seed, iterations, width: 1400, height: 900,
          initial: store.positions, pinned: store.pinned,
        }), true);
      }
    }
    render();
  };

  if (options.data) store.setData(options.data);
  void runLayout(options.layout ?? "tier").then(() => renderer.fit());

  return {
    store,
    setData(data) { store.setData(data); render(); },
    patch(p) { store.patch(p); render(); },
    filter(query) {
      if (!query) { renderer.highlight(null); return null; }
      const result = store.filter(query);
      renderer.highlight({
        nodeIds: new Set(result.nodeIds), linkIds: new Set(result.linkIds), dimOthers: true,
      });
      return result;
    },
    layout: runLayout,
    highlightPath(from, to) {
      const path = shortestPath(store.getLinks(), from, to);
      if (path) {
        renderer.highlight({
          nodeIds: new Set(path.nodeIds), linkIds: new Set(path.linkIds), dimOthers: true,
        });
      }
      return path;
    },
    blastRadius(nodeId, hops) {
      const result = blast(store.getLinks(), nodeId, hops);
      renderer.highlight({
        nodeIds: new Set(result.nodeIds), linkIds: new Set(result.linkIds), dimOthers: true,
      });
      return result;
    },
    neighbours(nodeId) { return neighbours(store.getLinks(), nodeId); },
    collapseGroup(groupId) { collapsed.add(groupId); render(); },
    expandGroup(groupId) { collapsed.delete(groupId); render(); },
    clearHighlight() { renderer.highlight(null); },
    pinNode(nodeId, pinned = true) { store.pin(nodeId, pinned); render(); },
    setPosition(nodeId, pos) { store.setPosition(nodeId, pos); render(); },
    exportJSON() { return store.snapshot(); },
    exportPNG() { return renderer.exportPNG(); },
    fit() { renderer.fit(); },
    zoomBy(factor) { renderer.zoomBy(factor); },
    on(event, handler) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(handler);
    },
    destroy() { renderer.destroy(); },
  };
}

export const VERSION = "0.1.0";
