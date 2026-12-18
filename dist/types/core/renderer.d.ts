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
    onPositionChange?(nodeId: string, pos: {
        x: number;
        y: number;
    }): void;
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
export declare class NullRenderer implements Renderer {
    mounted: boolean;
    destroyed: boolean;
    renders: RenderView[];
    highlights: (Highlight | null)[];
    handlers: RendererHandlers;
    mount(_container: unknown, handlers: RendererHandlers): void;
    render(view: RenderView): void;
    highlight(h: Highlight | null): void;
    fit(): void;
    zoomBy(_factor: number): void;
    exportPNG(): Promise<string>;
    destroy(): void;
}
