// SPDX-License-Identifier: Apache-2.0
// Renderer-independent topology store: diff/patch, grouping rollup, filter,
// snapshot diff. The library never mutates a source-of-truth; it emits
// callbacks (in the facade) and keeps only view state here.
import { mergeLinks, structuredCloneSafe } from "./merge.js";
import { assertValidTopology } from "./validate.js";
import {
  worstStatus, type LinkDef, type MergedLink, type NodeDef, type Patch,
  type Status, type TopologyData,
} from "./types.js";

export interface FilterQuery {
  text?: string;
  kinds?: string[];
  statuses?: Status[];
  vlan?: number;
  vrf?: string;
  evidenceTypes?: string[];
  minConfidence?: number;
}
export interface FilterResult { nodeIds: string[]; linkIds: string[] }

export interface CollapsedView { nodes: NodeDef[]; links: MergedLink[] }

export class TopologyStore {
  private nodes = new Map<string, NodeDef>();
  private rawLinks = new Map<string, LinkDef>();
  private merged: MergedLink[] = [];
  private nowMs: number;
  /** View state that survives data refresh: positions + pins. */
  readonly positions = new Map<string, { x: number; y: number }>();
  readonly pinned = new Set<string>();

  constructor(now?: Date | number) {
    this.nowMs = now instanceof Date ? now.getTime() : now ?? Date.now();
  }
  setNow(now: Date | number): void {
    this.nowMs = now instanceof Date ? now.getTime() : now;
    this.remerge();
  }
  private remerge(): void {
    this.merged = mergeLinks([...this.rawLinks.values()], { now: this.nowMs });
  }

  setData(data: TopologyData): void {
    assertValidTopology(data);
    // Manual-override links and pinned positions survive a refresh even if
    // the producer stops reporting them.
    const manualSurvivors = [...this.rawLinks.values()].filter((l) => l.manualOverride);
    this.nodes = new Map(data.nodes.map((n) => [n.id, structuredCloneSafe(n)]));
    this.rawLinks = new Map(data.links.map((l) => [l.id, structuredCloneSafe(l)]));
    for (const l of manualSurvivors) if (!this.rawLinks.has(l.id)) this.rawLinks.set(l.id, l);
    for (const n of data.nodes) {
      if (n.position && !this.pinned.has(n.id)) this.positions.set(n.id, { ...n.position });
      if (n.pinned) this.pinned.add(n.id);
    }
    this.remerge();
  }

  patch(p: Patch): void {
    for (const n of p.upsertNodes ?? []) {
      this.nodes.set(n.id, structuredCloneSafe(n));
      if (n.position && !this.pinned.has(n.id)) this.positions.set(n.id, { ...n.position });
      if (n.pinned) this.pinned.add(n.id);
    }
    for (const id of p.removeNodeIds ?? []) {
      if (this.pinned.has(id)) continue; // pinned view state survives
      this.nodes.delete(id);
    }
    for (const l of p.upsertLinks ?? []) this.rawLinks.set(l.id, structuredCloneSafe(l));
    for (const id of p.removeLinkIds ?? []) {
      const existing = this.rawLinks.get(id);
      if (existing?.manualOverride) continue; // manual links survive diffs
      this.rawLinks.delete(id);
    }
    this.remerge();
  }

  getNodes(): NodeDef[] { return [...this.nodes.values()]; }
  getNode(id: string): NodeDef | undefined { return this.nodes.get(id); }
  getLinks(): MergedLink[] { return this.merged; }
  getRawLinks(): LinkDef[] { return [...this.rawLinks.values()]; }

  setPosition(id: string, pos: { x: number; y: number }): void {
    this.positions.set(id, { ...pos });
  }
  pin(id: string, pinned = true): void {
    if (pinned) this.pinned.add(id); else this.pinned.delete(id);
  }

  /** Export current merged view as forgetopo/1 JSON. */
  snapshot(): TopologyData {
    return {
      version: "forgetopo/1",
      generatedAt: new Date(this.nowMs).toISOString(),
      nodes: this.getNodes().map((n) => ({
        ...structuredCloneSafe(n),
        position: this.positions.get(n.id) ?? n.position,
        pinned: this.pinned.has(n.id) || n.pinned,
      })),
      links: this.merged.map(({ canonicalKey, confidence, inferred, stale, conflict, portUnknown, aggregateCount, ...rest }) => rest),
    };
  }

  filter(q: FilterQuery): FilterResult {
    const text = q.text?.toLowerCase();
    const nodeIds = this.getNodes().filter((n) => {
      if (text && !`${n.label} ${n.id} ${(n.aliases ?? []).join(" ")}`.toLowerCase().includes(text)) return false;
      if (q.kinds && !q.kinds.includes(n.kind)) return false;
      if (q.statuses && !q.statuses.includes(n.status)) return false;
      if (q.vrf && n.vrf !== q.vrf) return false;
      return true;
    }).map((n) => n.id);
    const nodeSet = new Set(nodeIds);
    const linkIds = this.merged.filter((l) => {
      if (q.vlan !== undefined && !(l.vlans ?? []).includes(q.vlan)) return false;
      if (q.minConfidence !== undefined && l.confidence < q.minConfidence) return false;
      if (q.evidenceTypes && !l.evidence.some((e) => q.evidenceTypes!.includes(e.type))) return false;
      if ((q.text || q.kinds || q.statuses || q.vrf) &&
          !nodeSet.has(l.sourceNodeId) && !nodeSet.has(l.targetNodeId)) return false;
      return true;
    }).map((l) => l.id);
    return { nodeIds, linkIds };
  }

  /**
   * Collapse the given group node ids: members hide, one aggregate edge per
   * visible-endpoint pair with count + worst status
   * (down > degraded > unknown > up). Internal links disappear.
   */
  collapsedView(collapsedGroupIds: ReadonlySet<string>): CollapsedView {
    if (collapsedGroupIds.size === 0) return { nodes: this.getNodes(), links: this.merged };
    const visibleId = (nodeId: string): string => {
      const n = this.nodes.get(nodeId);
      return n?.groupId && collapsedGroupIds.has(n.groupId) ? n.groupId : nodeId;
    };
    const nodes = this.getNodes().filter(
      (n) => !(n.groupId && collapsedGroupIds.has(n.groupId)));
    const aggregates = new Map<string, MergedLink>();
    for (const l of this.merged) {
      const s = visibleId(l.sourceNodeId), t = visibleId(l.targetNodeId);
      if (s === t) continue; // internal to a collapsed group
      if (s === l.sourceNodeId && t === l.targetNodeId) {
        aggregates.set(`raw|${l.id}`, l);
        continue;
      }
      const [a, b] = [s, t].sort();
      const key = `agg|${a}|${b}|${l.kind}`;
      const prev = aggregates.get(key);
      if (prev) {
        prev.aggregateCount = (prev.aggregateCount ?? 1) + 1;
        prev.status = worstStatus(prev.status, l.status);
        prev.confidence = Math.min(prev.confidence, l.confidence);
        prev.stale = prev.stale && l.stale;
      } else {
        aggregates.set(key, {
          ...structuredCloneSafe(l),
          id: key, sourceNodeId: s, targetNodeId: t,
          sourceInterfaceId: undefined, targetInterfaceId: undefined,
          aggregateCount: 1,
        });
      }
    }
    return { nodes, links: [...aggregates.values()] };
  }
}

export interface SnapshotDiff {
  addedNodeIds: string[]; removedNodeIds: string[]; changedNodeIds: string[];
  addedLinkKeys: string[]; removedLinkKeys: string[]; changedLinkKeys: string[];
}

/** Diff two snapshots by stable node id and canonical link key. */
export function snapshotDiff(a: TopologyData, b: TopologyData, now?: number): SnapshotDiff {
  const aNodes = new Map(a.nodes.map((n) => [n.id, JSON.stringify(n)]));
  const bNodes = new Map(b.nodes.map((n) => [n.id, JSON.stringify(n)]));
  const aLinks = new Map(mergeLinks(a.links, { now }).map((l) => [l.canonicalKey, JSON.stringify(l)]));
  const bLinks = new Map(mergeLinks(b.links, { now }).map((l) => [l.canonicalKey, JSON.stringify(l)]));
  const diff = (x: Map<string, string>, y: Map<string, string>) => ({
    added: [...y.keys()].filter((k) => !x.has(k)).sort(),
    removed: [...x.keys()].filter((k) => !y.has(k)).sort(),
    changed: [...y.keys()].filter((k) => x.has(k) && x.get(k) !== y.get(k)).sort(),
  });
  const nd = diff(aNodes, bNodes), ld = diff(aLinks, bLinks);
  return {
    addedNodeIds: nd.added, removedNodeIds: nd.removed, changedNodeIds: nd.changed,
    addedLinkKeys: ld.added, removedLinkKeys: ld.removed, changedLinkKeys: ld.changed,
  };
}
