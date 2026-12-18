// Minimal local typings for the Cytoscape.js engine (MIT). Deliberately
// small: the adapter uses a narrow slice, and core never sees these types.
declare module "cytoscape" {
  interface CyElement {
    id(): string;
    data(key: string): unknown;
    position(): { x: number; y: number };
    addClass(name: string): void;
    removeClass(name: string): void;
    select(): void;
    unselect(): void;
    renderedPosition(): { x: number; y: number };
  }
  interface CyCollection {
    remove(): void;
    addClass(name: string): void;
    removeClass(name: string): void;
    unselect(): void;
    forEach(fn: (el: CyElement) => void): void;
    length: number;
  }
  interface CyEvent {
    target: CyElement & { isNode?: () => boolean };
    renderedPosition?: { x: number; y: number };
    originalEvent?: MouseEvent;
  }
  interface Core {
    on(events: string, selector: string, handler: (e: CyEvent) => void): void;
    on(events: string, handler: (e: CyEvent) => void): void;
    add(elements: unknown[]): void;
    elements(selector?: string): CyCollection;
    getElementById(id: string): CyElement & { length: number };
    fit(padding?: number): void;
    zoom(): number;
    zoom(options: { level: number; renderedPosition: { x: number; y: number } }): void;
    width(): number;
    height(): number;
    center(el?: unknown): void;
    png(options?: Record<string, unknown>): string;
    destroy(): void;
    container(): HTMLElement | null;
  }
  interface CytoscapeOptions {
    container: HTMLElement;
    elements?: unknown[];
    style?: unknown[];
    layout?: Record<string, unknown>;
    wheelSensitivity?: number;
    boxSelectionEnabled?: boolean;
    minZoom?: number;
    maxZoom?: number;
  }
  function cytoscape(options: CytoscapeOptions): Core;
  export default cytoscape;
}
