// SPDX-License-Identifier: Apache-2.0
// Path trace (Dijkstra) and blast radius (N-hop) over merged links.
import type { MergedLink } from "./types.js";

export interface PathResult { nodeIds: string[]; linkIds: string[]; cost: number }

function adjacency(links: MergedLink[]): Map<string, { to: string; link: MergedLink }[]> {
  const adj = new Map<string, { to: string; link: MergedLink }[]>();
  const add = (from: string, to: string, link: MergedLink) => {
    if (!adj.has(from)) adj.set(from, []);
    adj.get(from)!.push({ to, link });
  };
  for (const l of links) {
    add(l.sourceNodeId, l.targetNodeId, l);
    if (!l.directed) add(l.targetNodeId, l.sourceNodeId, l);
  }
  for (const list of adj.values()) list.sort((a, b) => a.to.localeCompare(b.to) || a.link.id.localeCompare(b.link.id));
  return adj;
}

/** Link cost: down links are unusable, low confidence costs more. */
export function linkCost(l: MergedLink): number {
  if (l.status === "down") return Number.POSITIVE_INFINITY;
  return 1 + (1 - l.confidence) * 2 + (l.status === "degraded" ? 1 : 0);
}

export function shortestPath(links: MergedLink[], from: string, to: string): PathResult | null {
  if (from === to) return { nodeIds: [from], linkIds: [], cost: 0 };
  const adj = adjacency(links);
  const dist = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, { node: string; linkId: string }>();
  const visited = new Set<string>();
  // Simple priority selection; deterministic tie-break by node id.
  for (;;) {
    let current: string | null = null, best = Number.POSITIVE_INFINITY;
    for (const [id, d] of dist) {
      if (visited.has(id)) continue;
      if (d < best || (d === best && current !== null && id < current)) { best = d; current = id; }
    }
    if (current === null) break;
    if (current === to) break;
    visited.add(current);
    for (const { to: next, link } of adj.get(current) ?? []) {
      const nd = best + linkCost(link);
      if (!Number.isFinite(nd)) continue;
      if (nd < (dist.get(next) ?? Number.POSITIVE_INFINITY)) {
        dist.set(next, nd);
        prev.set(next, { node: current, linkId: link.id });
      }
    }
  }
  if (!dist.has(to)) return null;
  const nodeIds = [to], linkIds: string[] = [];
  let cur = to;
  while (cur !== from) {
    const p = prev.get(cur);
    if (!p) return null;
    linkIds.unshift(p.linkId);
    nodeIds.unshift(p.node);
    cur = p.node;
  }
  return { nodeIds, linkIds, cost: dist.get(to)! };
}

export interface BlastResult { nodeIds: string[]; linkIds: string[]; hops: Record<string, number> }

/** Everything reachable within `hops` of a node (impact view). */
export function blastRadius(links: MergedLink[], from: string, hops: number): BlastResult {
  const adj = adjacency(links);
  const hopOf = new Map<string, number>([[from, 0]]);
  const linkIds = new Set<string>();
  let frontier = [from];
  for (let h = 1; h <= hops; h++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const { to, link } of adj.get(id) ?? []) {
        linkIds.add(link.id);
        if (!hopOf.has(to)) { hopOf.set(to, h); next.push(to); }
      }
    }
    frontier = next;
  }
  return {
    nodeIds: [...hopOf.keys()].sort(),
    linkIds: [...linkIds].sort(),
    hops: Object.fromEntries([...hopOf.entries()].sort()),
  };
}

export function neighbours(links: MergedLink[], nodeId: string): { nodeIds: string[]; linkIds: string[] } {
  const r = blastRadius(links, nodeId, 1);
  return { nodeIds: r.nodeIds.filter((id) => id !== nodeId), linkIds: r.linkIds };
}
