// SPDX-License-Identifier: Apache-2.0
// Layouts: tier (Sugiyama-lite: rank by tier/role + barycenter ordering)
// and force (Fruchterman-Reingold with Barnes-Hut repulsion, seeded PRNG,
// warm-start). Algorithms after Sugiyama et al. 1981, Fruchterman &
// Reingold 1991, Barnes & Hut 1986 — see PROVENANCE.md.
import type { MergedLink, NodeDef } from "./types.js";

export type Positions = Map<string, { x: number; y: number }>;

const ROLE_RANK: Record<string, number> = {
  cloud: 0, edge: 0, core: 1, distribution: 2, dist: 2, aggregation: 2,
  access: 3, host: 4, server: 4,
};
const KIND_RANK: Record<string, number> = {
  cloud: 0, site: 0, firewall: 0, router: 1, switch: 2, rack: 3, host: 4, group: 2,
};

export function nodeRank(n: NodeDef): number {
  if (typeof n.tier === "number") return n.tier;
  if (n.role && ROLE_RANK[n.role.toLowerCase()] !== undefined) return ROLE_RANK[n.role.toLowerCase()];
  return KIND_RANK[n.kind] ?? 2;
}

export interface TierOptions { xSpacing?: number; ySpacing?: number; sweeps?: number }

/** Deterministic: same input (any order) -> same positions. */
export function tierLayout(nodes: NodeDef[], links: MergedLink[], options: TierOptions = {}): Positions {
  const xSpacing = options.xSpacing ?? 190, ySpacing = options.ySpacing ?? 170;
  const ranks = new Map<number, NodeDef[]>();
  for (const n of [...nodes].sort((a, b) => a.id.localeCompare(b.id))) {
    const r = nodeRank(n);
    if (!ranks.has(r)) ranks.set(r, []);
    ranks.get(r)!.push(n);
  }
  const rankValues = [...ranks.keys()].sort((a, b) => a - b);
  const neighbours = new Map<string, string[]>();
  for (const l of links) {
    if (!neighbours.has(l.sourceNodeId)) neighbours.set(l.sourceNodeId, []);
    if (!neighbours.has(l.targetNodeId)) neighbours.set(l.targetNodeId, []);
    neighbours.get(l.sourceNodeId)!.push(l.targetNodeId);
    neighbours.get(l.targetNodeId)!.push(l.sourceNodeId);
  }
  const order = new Map<string, number>();
  const reseat = () => {
    for (const r of rankValues) ranks.get(r)!.forEach((n, i) => order.set(n.id, i));
  };
  reseat();
  // Barycenter sweeps, alternating direction, id tie-break keeps it stable.
  for (let sweep = 0; sweep < (options.sweeps ?? 6); sweep++) {
    const seq = sweep % 2 === 0 ? rankValues : [...rankValues].reverse();
    for (const r of seq) {
      const bary = (n: NodeDef): number => {
        const ns = (neighbours.get(n.id) ?? []).filter((id) => order.has(id));
        if (!ns.length) return order.get(n.id) ?? 0;
        return ns.reduce((sum, id) => sum + (order.get(id) ?? 0), 0) / ns.length;
      };
      ranks.get(r)!.sort((a, b) => bary(a) - bary(b) || a.id.localeCompare(b.id));
      reseat();
    }
  }
  const positions: Positions = new Map();
  const maxWidth = Math.max(1, ...rankValues.map((r) => ranks.get(r)!.length));
  rankValues.forEach((r, rankIndex) => {
    const row = ranks.get(r)!;
    const offset = ((maxWidth - row.length) * xSpacing) / 2;
    row.forEach((n, i) => positions.set(n.id, { x: offset + i * xSpacing, y: rankIndex * ySpacing }));
  });
  return positions;
}

/** Seeded PRNG (mulberry32) so force layout is reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ForceOptions {
  seed?: number;
  iterations?: number;
  width?: number;
  height?: number;
  /** Warm-start positions (e.g. from previous layout / patch). */
  initial?: Positions;
  pinned?: ReadonlySet<string>;
  theta?: number;
}

interface Body { id: string; x: number; y: number; dx: number; dy: number; pinned: boolean }
interface Quad {
  cx: number; cy: number; half: number; mass: number; mx: number; my: number;
  body?: Body; children?: (Quad | null)[];
}

function buildQuad(bodies: Body[], cx: number, cy: number, half: number): Quad {
  const quad: Quad = { cx, cy, half, mass: 0, mx: 0, my: 0 };
  for (const b of bodies) insert(quad, b);
  return quad;
}
function insert(quad: Quad, b: Body): void {
  quad.mass += 1;
  quad.mx += b.x; quad.my += b.y;
  if (quad.half < 0.5) return;
  if (!quad.children && !quad.body) { quad.body = b; return; }
  if (!quad.children) {
    quad.children = [null, null, null, null];
    if (quad.body) { place(quad, quad.body); quad.body = undefined; }
  }
  place(quad, b);
}
function place(quad: Quad, b: Body): void {
  const east = b.x >= quad.cx, south = b.y >= quad.cy;
  const idx = (south ? 2 : 0) + (east ? 1 : 0);
  const half = quad.half / 2;
  if (!quad.children![idx]) {
    quad.children![idx] = {
      cx: quad.cx + (east ? half : -half), cy: quad.cy + (south ? half : -half),
      half, mass: 0, mx: 0, my: 0,
    };
  }
  insert(quad.children![idx]!, b);
}
function repulsion(quad: Quad, b: Body, k2: number, theta: number): void {
  if (quad.mass === 0 || quad.body === b) return;
  const mx = quad.mx / quad.mass, my = quad.my / quad.mass;
  let dx = b.x - mx, dy = b.y - my;
  let dist2 = dx * dx + dy * dy;
  if (dist2 < 0.01) { dx = 0.1; dy = 0.1; dist2 = 0.02; }
  const dist = Math.sqrt(dist2);
  if (!quad.children || (quad.half * 2) / dist < theta) {
    const force = (k2 * quad.mass) / dist2;
    b.dx += dx * force; b.dy += dy * force;
    return;
  }
  for (const child of quad.children) if (child) repulsion(child, b, k2, theta);
}

/** Fruchterman-Reingold force layout with Barnes-Hut repulsion. */
export function forceLayout(nodes: NodeDef[], links: MergedLink[], options: ForceOptions = {}): Positions {
  const width = options.width ?? 1200, height = options.height ?? 800;
  const iterations = options.iterations ?? 120;
  const theta = options.theta ?? 0.9;
  const rand = mulberry32(options.seed ?? 42);
  const sorted = [...nodes].sort((a, b) => a.id.localeCompare(b.id));
  const bodies = new Map<string, Body>();
  for (const n of sorted) {
    const warm = options.initial?.get(n.id) ?? n.position;
    bodies.set(n.id, {
      id: n.id,
      x: warm ? warm.x : rand() * width,
      y: warm ? warm.y : rand() * height,
      dx: 0, dy: 0,
      pinned: !!n.pinned || (options.pinned?.has(n.id) ?? false),
    });
  }
  if (bodies.size === 0) return new Map();
  const area = width * height;
  const k = Math.sqrt(area / bodies.size);
  const k2 = k * k;
  let temperature = Math.min(width, height) / 8;
  const cooling = temperature / (iterations + 1);
  const edges = links
    .map((l) => [bodies.get(l.sourceNodeId), bodies.get(l.targetNodeId)] as const)
    .filter(([a, b]) => a && b && a !== b) as [Body, Body][];

  for (let iter = 0; iter < iterations; iter++) {
    const list = [...bodies.values()];
    for (const b of list) { b.dx = 0; b.dy = 0; }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const b of list) {
      minX = Math.min(minX, b.x); maxX = Math.max(maxX, b.x);
      minY = Math.min(minY, b.y); maxY = Math.max(maxY, b.y);
    }
    const half = Math.max(maxX - minX, maxY - minY, 10) / 2 + 1;
    const quad = buildQuad(list, (minX + maxX) / 2, (minY + maxY) / 2, half);
    for (const b of list) if (!b.pinned) repulsion(quad, b, k2, theta);
    for (const [a, b] of edges) {
      let dx = a.x - b.x, dy = a.y - b.y;
      let dist = Math.hypot(dx, dy);
      if (dist < 0.01) { dx = 0.1; dy = 0.1; dist = 0.14; }
      const force = (dist * dist) / k;
      const fx = (dx / dist) * force, fy = (dy / dist) * force;
      if (!a.pinned) { a.dx -= fx; a.dy -= fy; }
      if (!b.pinned) { b.dx += fx; b.dy += fy; }
    }
    for (const b of list) {
      if (b.pinned) continue;
      const disp = Math.hypot(b.dx, b.dy) || 0.01;
      const step = Math.min(disp, temperature);
      b.x += (b.dx / disp) * step;
      b.y += (b.dy / disp) * step;
    }
    temperature = Math.max(temperature - cooling, 0.1);
  }
  return new Map([...bodies.values()].map((b) => [b.id, { x: b.x, y: b.y }]));
}
