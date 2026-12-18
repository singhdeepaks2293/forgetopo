// SPDX-License-Identifier: Apache-2.0
// Headless bench: merge + tier + force times and memory at 100/1k/5k.
// FPS is NOT measured here — that gate runs in the owner's Chrome with
// demo/index.html. No fps claim is made from headless numbers.
import { writeFileSync } from "node:fs";
import { forceLayout, mergeLinks, mulberry32, tierLayout } from "../dist/forgetopo.mjs";

function generate(count, seed = 99) {
  const rand = mulberry32(seed);
  const roles = ["core", "distribution", "access", "host"];
  const nodes = [];
  for (let i = 0; i < count; i++) {
    const layer = i < count * 0.02 ? 0 : i < count * 0.12 ? 1 : i < count * 0.45 ? 2 : 3;
    nodes.push({
      id: `n${i}`, label: `n${i}`, kind: layer === 3 ? "host" : "switch",
      role: roles[layer], status: "up",
    });
  }
  const links = [];
  const observedAt = new Date().toISOString();
  const add = (a, b) => {
    if (a === b) return;
    const id = links.length;
    links.push({
      id: `l${id}`, sourceNodeId: `n${a}`, targetNodeId: `n${b}`,
      sourceInterfaceId: `n${a}:p${id}`, targetInterfaceId: `n${b}:p${id}`,
      kind: "physical", status: "up",
      evidence: [{ type: "lldp", reporterNodeId: `n${a}`, observedAt }],
    });
    // Both-ends report for ~half the links, like real LLDP collection.
    if (id % 2 === 0) {
      links.push({
        id: `l${id}r`, sourceNodeId: `n${b}`, targetNodeId: `n${a}`,
        sourceInterfaceId: `n${b}:p${id}`, targetInterfaceId: `n${a}:p${id}`,
        kind: "physical", status: "up",
        evidence: [{ type: "lldp", reporterNodeId: `n${b}`, observedAt }],
      });
    }
  };
  for (let i = 1; i < count; i++) add(i, Math.floor(rand() * i));
  // ~2.4 merged links/node after both-ends dedupe (1k->~2.4k, 5k->~12k).
  const target = Math.round(count * 4.8);
  let guard = 0;
  while (links.length < target && guard++ < target * 4) {
    add(Math.floor(rand() * count), Math.floor(rand() * count));
  }
  return { nodes, links };
}

const results = {
  generatedAt: new Date().toISOString(),
  runtime: `node ${process.version} ${process.platform}/${process.arch}`,
  note: "Headless merge/layout only. FPS gate to-verify in owner Chrome via demo/index.html.",
  scales: [],
};

for (const count of [100, 1000, 5000]) {
  const { nodes, links } = generate(count);
  const memBefore = process.memoryUsage().heapUsed;
  let t = performance.now();
  const merged = mergeLinks(links);
  const mergeMs = performance.now() - t;
  t = performance.now();
  tierLayout(nodes, merged);
  const tierMs = performance.now() - t;
  t = performance.now();
  forceLayout(nodes, merged, { seed: 42, iterations: count > 2000 ? 60 : 120, width: 1400, height: 900 });
  const forceMs = performance.now() - t;
  const memAfter = process.memoryUsage().heapUsed;
  const row = {
    nodes: count,
    rawLinkReports: links.length,
    mergedLinks: merged.length,
    mergeMs: Math.round(mergeMs * 10) / 10,
    tierMs: Math.round(tierMs * 10) / 10,
    forceMs: Math.round(forceMs * 10) / 10,
    heapDeltaMB: Math.round(((memAfter - memBefore) / 1048576) * 10) / 10,
  };
  results.scales.push(row);
  console.log(
    `${count} nodes, ${links.length} reports -> ${merged.length} links | ` +
    `merge ${row.mergeMs}ms, tier ${row.tierMs}ms, force ${row.forceMs}ms, heap Δ ${row.heapDeltaMB}MB`,
  );
}
writeFileSync(new URL("./results.json", import.meta.url), JSON.stringify(results, null, 2) + "\n");
console.log("wrote bench/results.json");
