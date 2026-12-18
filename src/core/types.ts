// SPDX-License-Identifier: Apache-2.0
// ForgeTopo core contract: forgetopo/1. No DOM, no renderer types here.

export type NodeKind =
  | "router" | "switch" | "firewall" | "host"
  | "cloud" | "site" | "rack" | "group";
export type Status = "up" | "down" | "degraded" | "unknown";
export type LinkKind = "physical" | "lag" | "logical" | "tunnel";
export type EvidenceType =
  | "lldp" | "cdp" | "arp" | "mac" | "route" | "manual" | "bgp-ls";

export interface InterfaceDef {
  /** Stable id, NOT the display name. Renaming an interface keeps identity. */
  id: string;
  name: string;
  shortName?: string;
  adminStatus?: Status;
  operStatus?: Status;
  speedMbps?: number;
  mac?: string;
  ips?: string[];
  mtu?: number;
  lagId?: string;
}

export interface NodeDef {
  id: string;
  label: string;
  aliases?: string[];
  kind: NodeKind;
  /** e.g. "core" | "distribution" | "access" | "edge" | "host", or a number. */
  role?: string;
  tier?: number;
  status: Status;
  groupId?: string;
  vrf?: string;
  asn?: number;
  position?: { x: number; y: number };
  pinned?: boolean;
  geo?: { lat: number; lon: number };
  meta?: Record<string, string | number | boolean>;
  interfaces?: InterfaceDef[];
}

export interface Evidence {
  type: EvidenceType;
  reporterNodeId: string;
  /** Local interface of the reporter, when known. Used for conflict detection. */
  reporterInterfaceId?: string;
  observedAt: string; // ISO 8601
  ttlSeconds?: number; // producer TTL; default 900
  confidence?: number; // producer confidence wins over defaults
  provenance?: string;
  withdrawn?: boolean;
}

export interface LinkDef {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  sourceInterfaceId?: string;
  targetInterfaceId?: string;
  kind: LinkKind;
  status: Status;
  speedMbps?: number;
  utilizationPct?: number; // 0-100
  lagMemberLinkIds?: string[];
  bundleId?: string;
  vlans?: number[]; // filter metadata only in v1
  directed?: boolean;
  manualOverride?: boolean;
  evidence: Evidence[];
}

/** A link after canonical merge: one physical relationship, many evidence. */
export interface MergedLink extends LinkDef {
  canonicalKey: string;
  confidence: number; // P(relationship exists between these endpoints/ports)
  inferred: boolean; // only arp/mac/route evidence
  stale: boolean; // only expired evidence, inside grace TTL
  conflict: boolean;
  portUnknown: boolean;
  /** Present on collapsed-group aggregate edges. */
  aggregateCount?: number;
}

export interface TopologyData {
  version: "forgetopo/1";
  generatedAt?: string;
  nodes: NodeDef[];
  links: LinkDef[];
}

export interface Patch {
  upsertNodes?: NodeDef[];
  removeNodeIds?: string[];
  upsertLinks?: LinkDef[];
  removeLinkIds?: string[];
}

export const DEFAULT_TTL_SECONDS = 900;
export const INFERRED_TYPES: ReadonlySet<EvidenceType> = new Set(["arp", "mac", "route"]);
export const CONFIRMED_TYPES: ReadonlySet<EvidenceType> = new Set([
  "lldp", "cdp", "manual", "bgp-ls",
]);

export function worstStatus(a: Status, b: Status): Status {
  const rank: Record<Status, number> = { down: 3, degraded: 2, unknown: 1, up: 0 };
  return rank[a] >= rank[b] ? a : b;
}
