// SPDX-License-Identifier: Apache-2.0
// Renderer SPI. Core speaks semantic tokens only: no Cytoscape types, no
// DOM types. A future WebGL/Sigma/custom adapter implements this same
// contract (fresh review required before swapping the shipped adapter).
import type { MergedLink, NodeDef } from "./types.js";
import type { Positions } from "./layout.js";

export interface RenderView {
  nodes: NodeDef[];
  links: MergedLink[];
  positions: Positions;
  pinned: ReadonlySet<string>;
  /** Interface id -> display short name, for port labels. */
  portLabels: Map<string, string>;
}

export interface RendererHandlers {
  onNodeClick?(nodeId: string): void;
  onLinkClick?(linkId: string): void;
  onBackgroundClick?(): void;
  onPositionChange?(nodeId: string, pos: { x: number; y: number }): void;
  onHover?(kind: "node" | "link" | null, id: string | null): void;
}

export interface Highlight {
  nodeIds: ReadonlySet<string>;
  linkIds: ReadonlySet<string>;
  /** Dim everything not highlighted (filter / path / blast views). */
  dimOthers: boolean;
}

export interface Renderer {
  mount(container: unknown, handlers: RendererHandlers): void;
  render(view: RenderView): void;
  highlight(highlight: Highlight | null): void;
  fit(): void;
  zoomBy(factor: number): void;
  exportPNG(): Promise<string>;
  destroy(): void;
}

/** Headless renderer for tests / server-side use. Records every call. */
export class NullRenderer implements Renderer {
  mounted = false;
  destroyed = false;
  renders: RenderView[] = [];
  highlights: (Highlight | null)[] = [];
  handlers: RendererHandlers = {};
  mount(_container: unknown, handlers: RendererHandlers): void {
    this.mounted = true;
    this.handlers = handlers;
  }
  render(view: RenderView): void { this.renders.push(view); }
  highlight(h: Highlight | null): void { this.highlights.push(h); }
  fit(): void { /* no-op */ }
  zoomBy(_factor: number): void { /* no-op */ }
  async exportPNG(): Promise<string> {
    throw new Error("NullRenderer cannot export PNG (headless)");
  }
  destroy(): void { this.destroyed = true; }
}
