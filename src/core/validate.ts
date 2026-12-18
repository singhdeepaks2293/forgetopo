// SPDX-License-Identifier: Apache-2.0
import type { TopologyData } from "./types.js";

const NODE_KINDS = new Set(["router", "switch", "firewall", "host", "cloud", "site", "rack", "group"]);
const STATUSES = new Set(["up", "down", "degraded", "unknown"]);
const LINK_KINDS = new Set(["physical", "lag", "logical", "tunnel"]);
const EVIDENCE_TYPES = new Set(["lldp", "cdp", "arp", "mac", "route", "manual", "bgp-ls"]);

export interface ValidationResult { ok: boolean; errors: string[] }

export function validateTopology(data: unknown): ValidationResult {
  const errors: string[] = [];
  if (!data || typeof data !== "object") return { ok: false, errors: ["data must be an object"] };
  const d = data as Partial<TopologyData>;
  if (d.version !== "forgetopo/1") errors.push(`version must be "forgetopo/1", got ${JSON.stringify(d.version)}`);
  if (!Array.isArray(d.nodes)) errors.push("nodes must be an array");
  if (!Array.isArray(d.links)) errors.push("links must be an array");
  if (!Array.isArray(d.nodes) || !Array.isArray(d.links)) return { ok: false, errors };

  const nodeIds = new Set<string>();
  const ifaceOwner = new Map<string, Set<string>>();
  for (const [i, n] of d.nodes!.entries()) {
    const at = `nodes[${i}]`;
    if (!n || typeof n.id !== "string" || !n.id) { errors.push(`${at}.id required`); continue; }
    if (nodeIds.has(n.id)) errors.push(`${at}.id duplicate: ${n.id}`);
    nodeIds.add(n.id);
    if (typeof n.label !== "string" || !n.label) errors.push(`${at}.label required`);
    if (!NODE_KINDS.has(n.kind)) errors.push(`${at}.kind invalid: ${n.kind}`);
    if (!STATUSES.has(n.status)) errors.push(`${at}.status invalid: ${n.status}`);
    const ifaces = new Set<string>();
    for (const f of n.interfaces ?? []) {
      if (!f.id || !f.name) errors.push(`${at}.interfaces entry needs id and name`);
      if (ifaces.has(f.id)) errors.push(`${at}.interfaces duplicate id: ${f.id}`);
      ifaces.add(f.id);
    }
    ifaceOwner.set(n.id, ifaces);
  }
  for (const n of d.nodes!) {
    if (n.groupId && !nodeIds.has(n.groupId)) errors.push(`node ${n.id}.groupId unknown node: ${n.groupId}`);
  }

  const linkIds = new Set<string>();
  for (const [i, l] of d.links!.entries()) {
    const at = `links[${i}]`;
    if (!l || typeof l.id !== "string" || !l.id) { errors.push(`${at}.id required`); continue; }
    if (linkIds.has(l.id)) errors.push(`${at}.id duplicate: ${l.id}`);
    linkIds.add(l.id);
    if (!LINK_KINDS.has(l.kind)) errors.push(`${at}.kind invalid: ${l.kind}`);
    if (!STATUSES.has(l.status)) errors.push(`${at}.status invalid: ${l.status}`);
    for (const [nodeField, ifaceField] of [
      ["sourceNodeId", "sourceInterfaceId"],
      ["targetNodeId", "targetInterfaceId"],
    ] as const) {
      const nodeId = l[nodeField];
      if (!nodeIds.has(nodeId)) errors.push(`${at}.${nodeField} unknown node: ${nodeId}`);
      const ifaceId = l[ifaceField];
      // Interface ids are validated only when the node declares interfaces;
      // producers that cannot supply them may still reference ports by id.
      const declared = ifaceOwner.get(nodeId);
      if (ifaceId && declared && declared.size > 0 && !declared.has(ifaceId)) {
        errors.push(`${at}.${ifaceField} not an interface of ${nodeId}: ${ifaceId}`);
      }
    }
    if (l.utilizationPct !== undefined && (l.utilizationPct < 0 || l.utilizationPct > 100)) {
      errors.push(`${at}.utilizationPct must be 0-100`);
    }
    if (!Array.isArray(l.evidence) || l.evidence.length === 0) {
      errors.push(`${at}.evidence must be a non-empty array`);
    } else {
      for (const [j, e] of l.evidence.entries()) {
        if (!EVIDENCE_TYPES.has(e.type)) errors.push(`${at}.evidence[${j}].type invalid: ${e.type}`);
        if (!e.reporterNodeId) errors.push(`${at}.evidence[${j}].reporterNodeId required`);
        if (!e.observedAt || Number.isNaN(Date.parse(e.observedAt))) {
          errors.push(`${at}.evidence[${j}].observedAt must be ISO 8601`);
        }
        if (e.confidence !== undefined && (e.confidence < 0 || e.confidence > 1)) {
          errors.push(`${at}.evidence[${j}].confidence must be 0-1`);
        }
        if (e.ttlSeconds !== undefined && e.ttlSeconds <= 0) {
          errors.push(`${at}.evidence[${j}].ttlSeconds must be > 0`);
        }
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

export class TopologyValidationError extends Error {
  readonly errors: string[];
  constructor(errors: string[]) {
    super(`invalid forgetopo/1 data: ${errors.join("; ")}`);
    this.name = "TopologyValidationError";
    this.errors = errors;
  }
}

export function assertValidTopology(data: unknown): asserts data is TopologyData {
  const r = validateTopology(data);
  if (!r.ok) throw new TopologyValidationError(r.errors);
}
