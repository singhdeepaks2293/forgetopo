import type { Highlight, Renderer, RendererHandlers, RenderView } from "../core/renderer.js";
export declare class CytoscapeRenderer implements Renderer {
    private cy;
    private container;
    private tooltip;
    private handlers;
    private view;
    private firstRender;
    private keyboardIndex;
    private keyHandler;
    mount(container: unknown, handlers: RendererHandlers): void;
    render(view: RenderView): void;
    /** Level of detail: port labels zoom-gated, labels culled at scale. */
    private applyLod;
    highlight(h: Highlight | null): void;
    fit(): void;
    zoomBy(factor: number): void;
    exportPNG(): Promise<string>;
    destroy(): void;
    private showTooltip;
    private hideTooltip;
    private onKey;
}
