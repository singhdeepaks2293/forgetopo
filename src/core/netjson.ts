// SPDX-License-Identifier: Apache-2.0
// NetJSON NetworkGraph import adapter (format idea only; own code).
import type { LinkDef, NodeDef, Status, TopologyData } from "./types.js";

interface NetJsonNode {
  id: string;
  label?: string;
  properties?: Record<string, unknown> & {
    location?: { lat?: number; lng?: number };
    category?: string;
    status?: string;
  };
}
interface NetJsonLink {
  source: string;
  target: string;
  cost?: number;
  properties?: Record<string, unknown> & { status?: string };
}
export interface NetJsonNetworkGraph {
  type?: string;
  protocol?: string;
  version?: string;
  nodes: NetJsonNode[];
  links: NetJsonLink[];
}

function toStatus(value: unknown): Status {
  return value === "up" || value === "down" || value === "degraded" ? value : "unknown";
}

/** Convert a NetJSON NetworkGraph object into forgetopo/1. */
export function fromNetJson(input: NetJsonNetworkGraph, now: Date = new Date()): TopologyData {
  if (!input || !Array.isArray(input.nodes) || !Array.isArray(input.links)) {
    throw new Error("NetJSON import: expected { nodes: [], links: [] }");
  }
  const observedAt = now.toISOString();
  const nodes: NodeDef[] = input.nodes.map((n) => ({
    id: String(n.id),
    label: n.label ?? String(n.id),
    kind: n.properties?.category === "firewall" ? "firewall"
      : n.properties?.category === "host" ? "host" : "switch",
    status: toStatus(n.properties?.status),
    geo: n.properties?.location?.lat !== undefined && n.properties?.location?.lng !== undefined
      ? { lat: n.properties.location.lat, lon: n.properties.location.lng }
      : undefined,
  }));
  const links: LinkDef[] = input.links.map((l, i) => ({
    id: `netjson-${i}-${l.source}-${l.target}`,
    sourceNodeId: String(l.source),
    targetNodeId: String(l.target),
    kind: "logical",
    status: toStatus(l.properties?.status),
    // NetJSON carries no evidence; mark as route-inferred, low confidence,
    // so the UI honestly shows it dashed until real evidence arrives.
    evidence: [{
      type: "route",
      reporterNodeId: String(l.source),
      observedAt,
      provenance: `netjson${input.protocol ? `:${input.protocol}` : ""}`,
    }],
  }));
  return { version: "forgetopo/1", generatedAt: observedAt, nodes, links };
}
