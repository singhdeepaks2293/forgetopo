// SPDX-License-Identifier: Apache-2.0
// Canonical link identity + evidence merge. Deterministic, direction-invariant.
import {
  CONFIRMED_TYPES, DEFAULT_TTL_SECONDS, INFERRED_TYPES, worstStatus,
  type Evidence, type EvidenceType, type LinkDef, type MergedLink,
} from "./types.js";

type Endpoint = [nodeId: string, interfaceId: string];

function endpointsOf(l: LinkDef): [Endpoint, Endpoint] {
  const a: Endpoint = [l.sourceNodeId, l.sourceInterfaceId ?? ""];
  const b: Endpoint = [l.targetNodeId, l.targetInterfaceId ?? ""];
  // Sorted (nodeId, interfaceId) tuples: A->B and B->A produce the same key.
  return compareEndpoint(a, b) <= 0 ? [a, b] : [b, a];
}
function compareEndpoint(a: Endpoint, b: Endpoint): number {
  return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0;
}

/** Canonical, direction-invariant identity of a link relationship. */
export function canonicalLinkKey(l: LinkDef): string {
  const [a, b] = endpointsOf(l);
  return `${l.kind}|${a[0]}#${a[1]}|${b[0]}#${b[1]}`;
}

function nodePairKey(l: LinkDef): string {
  const [a, b] = [l.sourceNodeId, l.targetNodeId].sort();
  return `${l.kind}|${a}|${b}`;
}

export const CONFIDENCE_DEFAULTS: Record<EvidenceType, number> = {
  manual: 0.95, lldp: 0.9, cdp: 0.9, "bgp-ls": 0.95,
  arp: 0.55, mac: 0.5, route: 0.4,
};
// Note: LLDP/CDP reported from BOTH ends = noisy-OR(0.9, 0.9) = 0.99,
// which is exactly the agreed both-ends default. One-sided stays 0.90.

export function evidenceConfidence(e: Evidence): number {
  return e.confidence ?? CONFIDENCE_DEFAULTS[e.type];
}

/** Noisy-OR combination of independent evidence, capped at 0.99. */
export function combineConfidence(values: number[]): number {
  let miss = 1;
  for (const v of values) miss *= 1 - Math.min(1, Math.max(0, v));
  return Math.min(0.99, 1 - miss);
}

export interface Freshness { fresh: Evidence[]; expired: Evidence[] }
export function splitFreshness(evidence: Evidence[], nowMs: number): Freshness {
  const fresh: Evidence[] = [], expired: Evidence[] = [];
  for (const e of evidence) {
    if (e.withdrawn) continue; // withdrawn evidence removed immediately
    const ttl = e.ttlSeconds ?? DEFAULT_TTL_SECONDS;
    (nowMs > Date.parse(e.observedAt) + ttl * 1000 ? expired : fresh).push(e);
  }
  return { fresh, expired };
}

function isInferredOnly(l: LinkDef): boolean {
  return l.evidence.length > 0 && l.evidence.every((e) => INFERRED_TYPES.has(e.type));
}
function hasConfirmed(l: LinkDef): boolean {
  return l.evidence.some((e) => CONFIRMED_TYPES.has(e.type));
}
function bothPortsKnown(l: LinkDef): boolean {
  return !!l.sourceInterfaceId && !!l.targetInterfaceId;
}
function anyPortUnknown(l: LinkDef): boolean {
  return !l.sourceInterfaceId || !l.targetInterfaceId;
}

/**
 * May `incoming` merge into `existing`?
 * - Exact canonical key (same endpoints+ports+kind): yes, except an
 *   inferred-only report never merges into a confirmed link unless both
 *   ports are known and match exactly.
 * - Unknown port: only if exactly one candidate link exists between the
 *   node pair (checked by caller via candidateCount).
 * - Different known ports: parallel links, never merged.
 */
function canMerge(
  existing: MergedLink, incoming: LinkDef, candidateCount: number, incomingKey: string,
): boolean {
  const exact = existing.canonicalKey === incomingKey;
  const inferredVsConfirmed =
    (isInferredOnly(incoming) && hasConfirmed(existing)) ||
    (isInferredOnly(existing) && hasConfirmed(incoming));
  if (exact) {
    if (inferredVsConfirmed && !(bothPortsKnown(existing) && bothPortsKnown(incoming))) return false;
    return true;
  }
  if (nodePairKey(existing) !== nodePairKey(incoming)) return false;
  if (!(anyPortUnknown(existing) || anyPortUnknown(incoming))) return false; // parallel
  if (inferredVsConfirmed) return false; // inferred stays distinct unless ports match exactly
  return candidateCount === 1;
}

function dedupeEvidence(evidence: Evidence[], link: LinkDef): Evidence[] {
  const [a, b] = endpointsOf(link);
  const byKey = new Map<string, Evidence>();
  for (const e of evidence) {
    if (e.withdrawn) continue;
    const key = `${e.type}|${e.reporterNodeId}|${e.reporterInterfaceId ?? ""}|${a[0]}#${a[1]}|${b[0]}#${b[1]}`;
    const prev = byKey.get(key);
    if (!prev || Date.parse(e.observedAt) > Date.parse(prev.observedAt)) byKey.set(key, e);
  }
  return [...byKey.values()].sort((x, y) =>
    `${x.type}|${x.reporterNodeId}`.localeCompare(`${y.type}|${y.reporterNodeId}`));
}

function mergeInto(existing: MergedLink, incoming: LinkDef): void {
  // Fill unknown ports from the better-known report; keep sorted orientation
  // stable by re-deriving endpoints after merge.
  const byNode = new Map<string, string | undefined>([
    [existing.sourceNodeId, existing.sourceInterfaceId],
    [existing.targetNodeId, existing.targetInterfaceId],
  ]);
  if (!byNode.get(incoming.sourceNodeId)) byNode.set(incoming.sourceNodeId, incoming.sourceInterfaceId);
  if (!byNode.get(incoming.targetNodeId)) byNode.set(incoming.targetNodeId, incoming.targetInterfaceId);
  existing.sourceInterfaceId = byNode.get(existing.sourceNodeId);
  existing.targetInterfaceId = byNode.get(existing.targetNodeId);
  existing.id = [existing.id, incoming.id].sort()[0]; // direction/order invariant
  existing.status = worstStatus(existing.status, incoming.status);
  existing.manualOverride = existing.manualOverride || incoming.manualOverride;
  existing.directed = existing.directed || incoming.directed;
  existing.speedMbps = Math.max(existing.speedMbps ?? 0, incoming.speedMbps ?? 0) || undefined;
  existing.utilizationPct =
    Math.max(existing.utilizationPct ?? -1, incoming.utilizationPct ?? -1) >= 0
      ? Math.max(existing.utilizationPct ?? -1, incoming.utilizationPct ?? -1)
      : undefined;
  existing.vlans = [...new Set([...(existing.vlans ?? []), ...(incoming.vlans ?? [])])].sort((x, y) => x - y);
  if (!existing.vlans.length) existing.vlans = undefined;
  existing.lagMemberLinkIds = [...new Set([
    ...(existing.lagMemberLinkIds ?? []), ...(incoming.lagMemberLinkIds ?? []),
  ])];
  if (!existing.lagMemberLinkIds.length) existing.lagMemberLinkIds = undefined;
  existing.bundleId = existing.bundleId ?? incoming.bundleId;
  existing.evidence = dedupeEvidence([...existing.evidence, ...incoming.evidence], existing);
}

export interface MergeOptions { now?: Date | number }

/**
 * Merge raw link reports into canonical relationships.
 * Links whose only evidence is expired stay as `stale` for one grace TTL
 * (the producer TTL, default 900s) and are then dropped, unless
 * manualOverride. Withdrawn-only links drop immediately.
 */
export function mergeLinks(links: LinkDef[], options: MergeOptions = {}): MergedLink[] {
  const nowMs = options.now instanceof Date ? options.now.getTime()
    : typeof options.now === "number" ? options.now : Date.now();
  // Deterministic processing order regardless of producer ordering.
  // Known-port reports first, so an unknown-port report sees the full
  // candidate set between its node pair before deciding to merge.
  const decorated = links.map((link) => ({
    link, key: canonicalLinkKey(link), pair: nodePairKey(link),
    unknown: anyPortUnknown(link),
  }));
  decorated.sort((a, b) =>
    Number(a.unknown) - Number(b.unknown) ||
    a.key.localeCompare(b.key) || a.link.id.localeCompare(b.link.id));
  const merged: MergedLink[] = [];
  const byPair = new Map<string, MergedLink[]>();

  for (const { link, key, pair, unknown } of decorated) {
    const candidates = byPair.get(pair) ?? [];
    const target = candidates.find((m) => canMerge(m, link, candidates.length, key));
    if (target) {
      mergeInto(target, link);
      target.canonicalKey = canonicalLinkKey(target);
      continue;
    }
    const fresh: MergedLink = {
      ...structuredCloneSafe(link),
      canonicalKey: key,
      confidence: 0, inferred: false, stale: false, conflict: false,
      portUnknown: unknown,
    };
    fresh.evidence = dedupeEvidence(fresh.evidence, fresh);
    merged.push(fresh);
    candidates.push(fresh);
    byPair.set(pair, candidates);
  }

  for (const m of merged) m.canonicalKey = canonicalLinkKey(m);
  // Conflict: same reporter + local interface reporting different remotes.
  const reporterSeen = new Map<string, Set<string>>();
  for (const m of merged) {
    for (const e of m.evidence) {
      if (!e.reporterInterfaceId) continue;
      const key = `${e.type}|${e.reporterNodeId}|${e.reporterInterfaceId}`;
      if (!reporterSeen.has(key)) reporterSeen.set(key, new Set());
      reporterSeen.get(key)!.add(m.canonicalKey);
    }
  }
  const conflictKeys = new Set<string>();
  for (const keys of reporterSeen.values()) {
    if (keys.size > 1) for (const k of keys) conflictKeys.add(k);
  }

  const result: MergedLink[] = [];
  for (const m of merged) {
    m.canonicalKey = canonicalLinkKey(m);
    m.portUnknown = anyPortUnknown(m);
    m.conflict = conflictKeys.has(m.canonicalKey);
    const { fresh, expired } = splitFreshness(m.evidence, nowMs);
    m.inferred = fresh.length > 0
      ? fresh.every((e) => INFERRED_TYPES.has(e.type))
      : m.evidence.every((e) => INFERRED_TYPES.has(e.type));
    if (fresh.length === 0) {
      if (expired.length === 0) {
        // Only withdrawn evidence: gone immediately (manual override survives).
        if (!m.manualOverride) continue;
        m.stale = true; m.confidence = 0;
      } else {
        const graceMs = Math.max(...expired.map(
          (e) => (e.ttlSeconds ?? DEFAULT_TTL_SECONDS) * 1000));
        const lastExpiry = Math.max(...expired.map(
          (e) => Date.parse(e.observedAt) + (e.ttlSeconds ?? DEFAULT_TTL_SECONDS) * 1000));
        if (nowMs > lastExpiry + graceMs && !m.manualOverride) continue;
        m.stale = true;
        m.confidence = 0; // expired evidence excluded from confidence
      }
    } else {
      m.stale = false;
      m.confidence = combineConfidence(fresh.map(evidenceConfidence));
      if (m.conflict) m.confidence = Math.min(m.confidence, 0.5);
    }
    result.push(m);
  }
  return result.sort((a, b) => a.canonicalKey.localeCompare(b.canonicalKey));
}

export function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
