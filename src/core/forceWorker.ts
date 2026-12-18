// SPDX-License-Identifier: Apache-2.0
// Force layout worker, inlined as a Blob URL inside the single bundle
// (binding note from agreement v2: file:// blocks external worker files).
// The worker body is a self-contained function: no imports, no closure
// over module state, so Function.prototype.toString() yields valid code.

export interface ForceWorkerRequest {
  nodes: { id: string; x?: number; y?: number; pinned?: boolean }[];
  links: { source: string; target: string }[];
  seed: number;
  iterations: number;
  width: number;
  height: number;
}
export interface ForceWorkerResponse {
  positions: Record<string, { x: number; y: number }>;
}

/** Self-contained worker main. Do not reference anything outside itself. */
function forceWorkerMain(): void {
  const scope = self as unknown as {
    onmessage: ((e: { data: ForceWorkerRequest }) => void) | null;
    postMessage: (msg: ForceWorkerResponse) => void;
  };
  scope.onmessage = (e) => {
    const { nodes, links, seed, iterations, width, height } = e.data;
    let a = seed >>> 0;
    const rand = () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    interface B { id: string; x: number; y: number; dx: number; dy: number; pinned: boolean }
    const bodies = new Map<string, B>();
    for (const n of [...nodes].sort((p, q) => (p.id < q.id ? -1 : 1))) {
      bodies.set(n.id, {
        id: n.id,
        x: n.x !== undefined ? n.x : rand() * width,
        y: n.y !== undefined ? n.y : rand() * height,
        dx: 0, dy: 0, pinned: !!n.pinned,
      });
    }
    const list = [...bodies.values()];
    if (list.length === 0) { scope.postMessage({ positions: {} }); return; }
    const k = Math.sqrt((width * height) / list.length);
    const k2 = k * k;
    const theta = 0.9;
    interface Q {
      cx: number; cy: number; half: number; mass: number; mx: number; my: number;
      body?: B; children?: (Q | null)[];
    }
    const place = (quad: Q, b: B): void => {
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
    };
    const insert = (quad: Q, b: B): void => {
      quad.mass += 1; quad.mx += b.x; quad.my += b.y;
      if (quad.half < 0.5) return;
      if (!quad.children && !quad.body) { quad.body = b; return; }
      if (!quad.children) {
        quad.children = [null, null, null, null];
        if (quad.body) { place(quad, quad.body); quad.body = undefined; }
      }
      place(quad, b);
    };
    const repel = (quad: Q, b: B): void => {
      if (quad.mass === 0 || quad.body === b) return;
      const mx = quad.mx / quad.mass, my = quad.my / quad.mass;
      let dx = b.x - mx, dy = b.y - my;
      let dist2 = dx * dx + dy * dy;
      if (dist2 < 0.01) { dx = 0.1; dy = 0.1; dist2 = 0.02; }
      if (!quad.children || (quad.half * 2) / Math.sqrt(dist2) < theta) {
        const f = (k2 * quad.mass) / dist2;
        b.dx += dx * f; b.dy += dy * f;
        return;
      }
      for (const c of quad.children) if (c) repel(c, b);
    };
    const edges: [B, B][] = [];
    for (const l of links) {
      const s = bodies.get(l.source), t = bodies.get(l.target);
      if (s && t && s !== t) edges.push([s, t]);
    }
    let temperature = Math.min(width, height) / 8;
    const cooling = temperature / (iterations + 1);
    for (let iter = 0; iter < iterations; iter++) {
      for (const b of list) { b.dx = 0; b.dy = 0; }
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const b of list) {
        if (b.x < minX) minX = b.x; if (b.x > maxX) maxX = b.x;
        if (b.y < minY) minY = b.y; if (b.y > maxY) maxY = b.y;
      }
      const quad: Q = {
        cx: (minX + maxX) / 2, cy: (minY + maxY) / 2,
        half: Math.max(maxX - minX, maxY - minY, 10) / 2 + 1,
        mass: 0, mx: 0, my: 0,
      };
      for (const b of list) insert(quad, b);
      for (const b of list) if (!b.pinned) repel(quad, b);
      for (const [s, t] of edges) {
        let dx = s.x - t.x, dy = s.y - t.y;
        let dist = Math.hypot(dx, dy);
        if (dist < 0.01) { dx = 0.1; dy = 0.1; dist = 0.14; }
        const f = (dist * dist) / k;
        const fx = (dx / dist) * f, fy = (dy / dist) * f;
        if (!s.pinned) { s.dx -= fx; s.dy -= fy; }
        if (!t.pinned) { t.dx += fx; t.dy += fy; }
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
    const positions: Record<string, { x: number; y: number }> = {};
    for (const b of list) positions[b.id] = { x: b.x, y: b.y };
    scope.postMessage({ positions });
  };
}

export const FORCE_WORKER_SOURCE = `(${forceWorkerMain.toString()})();`;

/**
 * Run force layout in an inlined Blob worker. Returns null when Workers
 * are unavailable (headless, old browser) so caller falls back to sync.
 */
export function runForceInWorker(
  request: ForceWorkerRequest,
  timeoutMs = 30000,
): Promise<ForceWorkerResponse | null> {
  const g = globalThis as unknown as {
    Worker?: new (url: string) => {
      postMessage: (m: unknown) => void;
      terminate: () => void;
      onmessage: ((e: { data: ForceWorkerResponse }) => void) | null;
      onerror: ((e: unknown) => void) | null;
    };
    Blob?: typeof Blob;
    URL?: typeof URL;
  };
  if (!g.Worker || !g.Blob || !g.URL?.createObjectURL) return Promise.resolve(null);
  return new Promise((resolve) => {
    let url: string;
    try {
      url = g.URL!.createObjectURL(new g.Blob!([FORCE_WORKER_SOURCE], { type: "text/javascript" }));
    } catch { resolve(null); return; }
    let worker: InstanceType<NonNullable<typeof g.Worker>>;
    try { worker = new g.Worker!(url); } catch { resolve(null); return; }
    const done = (value: ForceWorkerResponse | null) => {
      clearTimeout(timer);
      try { worker.terminate(); } catch { /* ignore */ }
      try { g.URL!.revokeObjectURL(url); } catch { /* ignore */ }
      resolve(value);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    worker.onmessage = (e) => done(e.data);
    worker.onerror = () => done(null);
    worker.postMessage(request);
  });
}
