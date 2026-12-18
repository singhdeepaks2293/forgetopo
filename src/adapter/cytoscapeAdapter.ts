// SPDX-License-Identifier: Apache-2.0
// Cytoscape.js (MIT, pinned, vendored in bundle — see NOTICE) rendering
// adapter behind the ForgeTopo renderer SPI. This is the ONLY module that
// imports the engine or touches the DOM.
import cytoscape from "cytoscape";
import type { Highlight, Renderer, RendererHandlers, RenderView } from "../core/renderer.js";
import type { NodeKind, Status } from "../core/types.js";
import { iconDataUri } from "./icons.js";

// Clean light theme (owner direction 2026-12-18): white canvas, topology
// is the hero. Status is a thin ring on the node; links stay thin grey
// unless down/degraded. Original palette, no vendor branding copied.
const STATUS_COLOR: Record<Status, string> = {
  up: "#22c55e", down: "#ef4444", degraded: "#f59e0b", unknown: "#cbd5e1",
};
const LINK_GREY = "#b8c4d0";
const KINDS: NodeKind[] = ["router", "switch", "firewall", "host", "cloud", "site", "rack", "group"];

function stylesheet(): unknown[] {
  const styles: unknown[] = [
    {
      selector: "node",
      style: {
        label: "data(label)",
        "font-size": 11,
        "font-family": "system-ui, sans-serif",
        color: "#334155",
        "text-valign": "bottom",
        "text-margin-y": 7,
        width: 46, height: 46,
        "background-color": "#ffffff",
        "background-image": "data(icon)",
        "background-fit": "contain",
        "background-width": "62%",
        "background-height": "62%",
        "background-position-x": "50%",
        "background-position-y": "50%",
        "border-width": 2,
        "border-color": "data(statusColor)",
        shape: "ellipse",
        "shadow-blur": 10,
        "shadow-color": "#0f172a",
        "shadow-opacity": 0.12,
        "shadow-offset-x": 0,
        "shadow-offset-y": 2,
      },
    },
    { selector: "node[kind = 'cloud']", style: { width: 58, height: 58 } },
    { selector: "node[kind = 'group'], node[kind = 'site']", style: { width: 68, height: 68, "border-style": "dashed", "border-color": "#94a3b8" } },
    { selector: "node.pinned", style: { "border-style": "double", "border-width": 3 } },
    { selector: "node:selected", style: { "border-color": "#0284c7", "border-width": 3, "underlay-color": "#0284c7", "underlay-opacity": 0.12, "underlay-padding": 7 } },
    { selector: "node.no-label", style: { label: "" } },
    {
      selector: "edge",
      style: {
        width: "data(width)",
        "line-color": "data(edgeColor)",
        "target-arrow-shape": "none",
        "curve-style": "bezier",
        "control-point-step-size": 28,
        label: "data(edgeLabel)",
        "font-size": 8.5,
        "font-family": "system-ui, sans-serif",
        color: "#64748b",
        "text-background-color": "#ffffff",
        "text-background-opacity": 0.9,
        "text-background-padding": 2,
        "source-label": "data(sourcePortLabel)",
        "target-label": "data(targetPortLabel)",
        "source-text-margin-x": 14, "source-text-margin-y": -10,
        "target-text-margin-x": -14, "target-text-margin-y": -10,
        "source-text-rotation": "none", "target-text-rotation": "none",
      },
    },
    { selector: "edge.inferred", style: { "line-style": "dashed", "line-dash-pattern": [6, 5], "line-color": "#94a3b8" } },
    { selector: "edge.stale", style: { "line-style": "dashed", "line-dash-pattern": [2, 6], "line-color": "#cbd5e1", opacity: 0.8 } },
    { selector: "edge.aggregate", style: { "line-style": "solid" } },
    { selector: "edge.no-ports", style: { "source-label": "", "target-label": "" } },
    { selector: "edge.no-label", style: { label: "", "source-label": "", "target-label": "" } },
    { selector: ".dimmed", style: { opacity: 0.12 } },
    { selector: ".highlighted", style: { "border-color": "#0284c7" } },
    { selector: "edge.highlighted", style: { "line-color": "#0284c7", width: 3 } },
  ];
  return styles;
}

export class CytoscapeRenderer implements Renderer {
  private cy: ReturnType<typeof cytoscape> | null = null;
  private container: HTMLElement | null = null;
  private tooltip: HTMLDivElement | null = null;
  private handlers: RendererHandlers = {};
  private view: RenderView | null = null;
  private firstRender = true;
  private keyboardIndex = -1;
  private keyHandler = (e: KeyboardEvent) => this.onKey(e);

  mount(container: unknown, handlers: RendererHandlers): void {
    if (!(container instanceof HTMLElement)) {
      throw new Error("CytoscapeRenderer.mount: container must be an HTMLElement");
    }
    this.container = container;
    this.handlers = handlers;
    if (getComputedStyle(container).position === "static") container.style.position = "relative";
    this.cy = cytoscape({
      container,
      style: stylesheet(),
      layout: { name: "preset" },
      wheelSensitivity: 0.25,
      boxSelectionEnabled: true,
      minZoom: 0.05,
      maxZoom: 4,
    });
    const cy = this.cy;
    cy.on("tap", "node", (e) => handlers.onNodeClick?.(e.target.id()));
    cy.on("tap", "edge", (e) => handlers.onLinkClick?.(e.target.id()));
    cy.on("tap", (e) => {
      if ((e.target as unknown) === (cy as unknown)) handlers.onBackgroundClick?.();
    });
    cy.on("dragfree", "node", (e) => {
      handlers.onPositionChange?.(e.target.id(), e.target.position());
    });
    cy.on("mouseover", "node", (e) => { this.showTooltip("node", e.target.id(), e); handlers.onHover?.("node", e.target.id()); });
    cy.on("mouseover", "edge", (e) => { this.showTooltip("link", e.target.id(), e); handlers.onHover?.("link", e.target.id()); });
    cy.on("mouseout", "node", () => { this.hideTooltip(); handlers.onHover?.(null, null); });
    cy.on("mouseout", "edge", () => { this.hideTooltip(); handlers.onHover?.(null, null); });
    cy.on("zoom", () => this.applyLod());
    container.tabIndex = 0;
    container.setAttribute("role", "application");
    container.setAttribute("aria-label", "Network topology. Arrow keys move between devices, Enter selects.");
    container.addEventListener("keydown", this.keyHandler);
    this.tooltip = document.createElement("div");
    this.tooltip.style.cssText =
      "position:absolute;pointer-events:none;background:rgba(255,255,255,.96);color:#334155;" +
      "border:1px solid #e2e8f0;box-shadow:0 8px 24px rgba(15,23,42,.12);" +
      "padding:7px 10px;border-radius:8px;font:12px system-ui;white-space:pre-line;" +
      "opacity:0;transition:opacity .12s;z-index:5;max-width:320px";
    container.appendChild(this.tooltip);
  }

  render(view: RenderView): void {
    if (!this.cy) throw new Error("renderer not mounted");
    this.view = view;
    const elements: unknown[] = [];
    for (const n of view.nodes) {
      const pos = view.positions.get(n.id) ?? { x: 0, y: 0 };
      elements.push({
        group: "nodes",
        data: {
          id: n.id, label: n.label, kind: n.kind, status: n.status,
          statusColor: STATUS_COLOR[n.status],
          icon: iconDataUri(KINDS.includes(n.kind) ? n.kind : "host"),
        },
        position: { x: pos.x, y: pos.y },
        classes: view.pinned.has(n.id) ? "pinned" : "",
      });
    }
    for (const l of view.links) {
      const classes = [
        l.inferred ? "inferred" : "",
        l.stale ? "stale" : "",
        l.aggregateCount ? "aggregate" : "",
      ].filter(Boolean).join(" ");
      const edgeLabel = l.aggregateCount
        ? `${l.aggregateCount} links`
        : l.stale ? "stale"
        : l.inferred ? `${Math.round(l.confidence * 100)}%`
        : l.conflict ? "conflict" : "";
      elements.push({
        group: "edges",
        data: {
          id: l.id, source: l.sourceNodeId, target: l.targetNodeId,
          // Thin grey by default; colour only when it means something.
          edgeColor: l.status === "down" || l.status === "degraded"
            ? STATUS_COLOR[l.status] : LINK_GREY,
          width: 1.1 + ((l.utilizationPct ?? 0) / 100) * 2.6,
          edgeLabel,
          sourcePortLabel: l.sourceInterfaceId ? view.portLabels.get(l.sourceInterfaceId) ?? l.sourceInterfaceId : "",
          targetPortLabel: l.targetInterfaceId ? view.portLabels.get(l.targetInterfaceId) ?? l.targetInterfaceId : "",
        },
        classes,
      });
    }
    this.cy.elements().remove();
    this.cy.add(elements);
    this.applyLod();
    if (this.firstRender) { this.cy.fit(40); this.firstRender = false; }
  }

  /** Level of detail: port labels zoom-gated, labels culled at scale. */
  private applyLod(): void {
    if (!this.cy || !this.view) return;
    const zoom = this.cy.zoom();
    const large = this.view.nodes.length > 1500;
    const hidePorts = zoom < 0.85 || large;
    const hideLabels = zoom < 0.35 || (large && zoom < 0.8);
    this.cy.elements("edge").forEach((el) => {
      if (hidePorts) el.addClass("no-ports"); else el.removeClass("no-ports");
      if (hideLabels) el.addClass("no-label"); else el.removeClass("no-label");
    });
    this.cy.elements("node").forEach((el) => {
      if (hideLabels) el.addClass("no-label"); else el.removeClass("no-label");
    });
  }

  highlight(h: Highlight | null): void {
    if (!this.cy) return;
    this.cy.elements().removeClass("dimmed");
    this.cy.elements().removeClass("highlighted");
    if (!h) return;
    this.cy.elements("node").forEach((el) => {
      if (h.nodeIds.has(el.id())) el.addClass("highlighted");
      else if (h.dimOthers) el.addClass("dimmed");
    });
    this.cy.elements("edge").forEach((el) => {
      if (h.linkIds.has(el.id())) el.addClass("highlighted");
      else if (h.dimOthers) el.addClass("dimmed");
    });
  }

  fit(): void { this.cy?.fit(40); }

  zoomBy(factor: number): void {
    if (!this.cy) return;
    this.cy.zoom({
      level: this.cy.zoom() * factor,
      renderedPosition: { x: this.cy.width() / 2, y: this.cy.height() / 2 },
    });
  }

  async exportPNG(): Promise<string> {
    if (!this.cy) throw new Error("renderer not mounted");
    return this.cy.png({ full: true, bg: "#ffffff", scale: 2 });
  }

  destroy(): void {
    this.container?.removeEventListener("keydown", this.keyHandler);
    this.tooltip?.remove();
    this.cy?.destroy();
    this.cy = null;
  }

  private showTooltip(kind: "node" | "link", id: string, e: { renderedPosition?: { x: number; y: number } }): void {
    if (!this.tooltip || !this.view) return;
    let text = id;
    if (kind === "node") {
      const n = this.view.nodes.find((x) => x.id === id);
      if (n) text = `${n.label}\n${n.kind}${n.role ? ` · ${n.role}` : ""} · ${n.status}` +
        (n.aliases?.length ? `\n${n.aliases.join(", ")}` : "");
    } else {
      const l = this.view.links.find((x) => x.id === id);
      if (l) {
        const ev = l.evidence.map((x) => x.type).join("+");
        text = `${l.sourceNodeId} ${l.sourceInterfaceId ?? "?"} ↔ ${l.targetNodeId} ${l.targetInterfaceId ?? "?"}\n` +
          `${l.kind} · ${l.status} · confidence ${Math.round(l.confidence * 100)}%` +
          (l.stale ? " · STALE" : "") + (l.conflict ? " · CONFLICT" : "") +
          `\nevidence: ${ev}` +
          (l.utilizationPct !== undefined ? `\nutilization ${l.utilizationPct}%` : "");
      }
    }
    this.tooltip.textContent = text;
    const pos = e.renderedPosition ?? { x: 10, y: 10 };
    this.tooltip.style.left = `${pos.x + 14}px`;
    this.tooltip.style.top = `${pos.y + 14}px`;
    this.tooltip.style.opacity = "1";
  }
  private hideTooltip(): void { if (this.tooltip) this.tooltip.style.opacity = "0"; }

  private onKey(e: KeyboardEvent): void {
    if (!this.cy || !this.view) return;
    const ids = this.view.nodes.map((n) => n.id).sort();
    if (!ids.length) return;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      this.keyboardIndex = (this.keyboardIndex + 1) % ids.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      this.keyboardIndex = (this.keyboardIndex - 1 + ids.length) % ids.length;
    } else if (e.key === "Enter" && this.keyboardIndex >= 0) {
      this.handlers.onNodeClick?.(ids[this.keyboardIndex]);
      return;
    } else return;
    e.preventDefault();
    this.cy.elements().unselect();
    const el = this.cy.getElementById(ids[this.keyboardIndex]);
    el.select();
    this.cy.center(el);
  }
}
