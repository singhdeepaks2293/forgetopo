// SPDX-License-Identifier: Apache-2.0
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TopologyStore, NullRenderer, blastRadius, canonicalLinkKey, combineConfidence,
  createTopology, forceLayout, fromNetJson, mergeLinks, shortestPath,
  snapshotDiff, tierLayout, validateTopology, FORCE_WORKER_SOURCE,
} from "../dist/forgetopo.mjs";

const NOW = Date.parse("2026-12-18T12:00:00Z");
const iso = (msAgo) => new Date(NOW - msAgo).toISOString();
const ev = (type, reporterNodeId, extra = {}) => ({
  type, reporterNodeId, observedAt: iso(60_000), ...extra,
});
const link = (id, s, t, sp, tp, evidence, extra = {}) => ({
  id, sourceNodeId: s, targetNodeId: t,
  sourceInterfaceId: sp, targetInterfaceId: tp,
  kind: "physical", status: "up", evidence, ...extra,
});
const node = (id, extra = {}) => ({ id, label: id, kind: "switch", status: "up", ...extra });

test("contract validation: good data passes, bad data lists errors", () => {
  const good = { version: "forgetopo/1", nodes: [node("a"), node("b")],
    links: [link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a")])] };
  assert.equal(validateTopology(good).ok, true);
  const bad = { version: "x", nodes: [node("a"), node("a")],
    links: [link("l1", "a", "ghost", undefined, undefined, [], { utilizationPct: 140 })] };
  const r = validateTopology(bad);
  assert.equal(r.ok, false);
  assert.ok(r.errors.length >= 3, r.errors.join(";"));
});

test("canonical key is direction-invariant: A->B == B->A", () => {
  const ab = link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a")]);
  const ba = link("l2", "b", "a", "b:1", "a:1", [ev("lldp", "b")]);
  assert.equal(canonicalLinkKey(ab), canonicalLinkKey(ba));
});

test("LLDP from both ends merges into one link, confidence 0.99", () => {
  const merged = mergeLinks([
    link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a")]),
    link("l2", "b", "a", "b:1", "a:1", [ev("lldp", "b")]),
  ], { now: NOW });
  assert.equal(merged.length, 1);
  assert.equal(merged[0].evidence.length, 2);
  assert.equal(merged[0].confidence, 0.99);
  assert.equal(merged[0].inferred, false);
});

test("LLDP + CDP same ports dedupe to one link, evidence union", () => {
  const merged = mergeLinks([
    link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a")]),
    link("l2", "a", "b", "a:1", "b:1", [ev("cdp", "a")]),
  ], { now: NOW });
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].evidence.map((e) => e.type).sort(), ["cdp", "lldp"]);
});

test("parallel links with different known ports never merge", () => {
  const merged = mergeLinks([
    link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a"), ev("lldp", "b")]),
    link("l2", "a", "b", "a:2", "b:2", [ev("lldp", "a"), ev("lldp", "b")]),
  ], { now: NOW });
  assert.equal(merged.length, 2);
});

test("unknown port merges only when exactly one candidate exists", () => {
  const one = mergeLinks([
    link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a")]),
    link("l2", "a", "b", "a:1", undefined, [ev("lldp", "a")]),
  ], { now: NOW });
  assert.equal(one.length, 1);
  const two = mergeLinks([
    link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a")]),
    link("l2", "a", "b", "a:2", "b:2", [ev("lldp", "a")]),
    link("l3", "a", "b", undefined, undefined, [ev("lldp", "a")]),
  ], { now: NOW });
  assert.equal(two.length, 3);
  assert.ok(two.some((l) => l.portUnknown));
});

test("inferred ARP link stays distinct from confirmed link unless ports match exactly", () => {
  const distinct = mergeLinks([
    link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a"), ev("lldp", "b")]),
    link("l2", "a", "b", undefined, undefined, [ev("arp", "a")]),
  ], { now: NOW });
  assert.equal(distinct.length, 2);
  assert.ok(distinct.some((l) => l.inferred));
  const attached = mergeLinks([
    link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a")]),
    link("l2", "a", "b", "a:1", "b:1", [ev("arp", "a")]),
  ], { now: NOW });
  assert.equal(attached.length, 1);
  assert.equal(attached[0].inferred, false);
});

test("conflict: same reporter interface, different remotes -> capped 0.5", () => {
  const merged = mergeLinks([
    link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a", { reporterInterfaceId: "a:1" })]),
    link("l2", "a", "c", "a:1", "c:1", [ev("lldp", "a", { reporterInterfaceId: "a:1" })]),
  ], { now: NOW });
  assert.equal(merged.length, 2);
  assert.ok(merged.every((l) => l.conflict && l.confidence <= 0.5));
});

test("confidence defaults + noisy-OR + producer wins", () => {
  assert.equal(combineConfidence([0.9, 0.9]), 0.99);
  assert.ok(Math.abs(combineConfidence([0.55]) - 0.55) < 1e-9);
  const arpOnly = mergeLinks([link("l1", "a", "b", undefined, undefined, [ev("arp", "a")])], { now: NOW });
  assert.equal(arpOnly[0].confidence, 0.55);
  const producer = mergeLinks(
    [link("l1", "a", "b", undefined, undefined, [ev("arp", "a", { confidence: 0.8 })])], { now: NOW });
  assert.equal(producer[0].confidence, 0.8);
  const oneSided = mergeLinks([link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a")])], { now: NOW });
  assert.equal(oneSided[0].confidence, 0.9);
});

test("TTL: fresh -> stale in grace -> dropped after grace; manual exempt", () => {
  const staleReport = link("l1", "a", "b", "a:1", "b:1",
    [{ type: "lldp", reporterNodeId: "a", observedAt: iso(1000_000), ttlSeconds: 900 }]);
  // observed 1000s ago, ttl 900: expired 100s ago, inside 900s grace
  const stale = mergeLinks([staleReport], { now: NOW });
  assert.equal(stale.length, 1);
  assert.equal(stale[0].stale, true);
  assert.equal(stale[0].confidence, 0);
  // 2000s after expiry+grace: dropped
  const dropped = mergeLinks([staleReport], { now: NOW + 2000_000 });
  assert.equal(dropped.length, 0);
  const manual = mergeLinks([{ ...staleReport, manualOverride: true }], { now: NOW + 2000_000 });
  assert.equal(manual.length, 1);
  // producer TTL respected: ttl 60, observed 120s ago, grace 60 -> dropped at +121s
  const short = link("l2", "a", "b", "a:1", "b:1",
    [{ type: "lldp", reporterNodeId: "a", observedAt: iso(120_000), ttlSeconds: 60 }]);
  assert.equal(mergeLinks([short], { now: NOW }).length, 1); // stale, in grace
  assert.equal(mergeLinks([short], { now: NOW + 61_000 }).length, 0);
});

test("withdrawn evidence removes link immediately", () => {
  const merged = mergeLinks([
    link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a", { withdrawn: true })]),
  ], { now: NOW });
  assert.equal(merged.length, 0);
});

test("group collapse rollup: count + worst status, internal links hidden", () => {
  const store = new TopologyStore(NOW);
  store.setData({
    version: "forgetopo/1",
    nodes: [node("site1", { kind: "site" }), node("a", { groupId: "site1" }),
      node("b", { groupId: "site1" }), node("core", { kind: "router" })],
    links: [
      link("l1", "a", "core", "a:1", "core:1", [ev("lldp", "a")]),
      link("l2", "b", "core", "b:1", "core:2", [ev("lldp", "b")], { status: "down" }),
      link("l3", "a", "b", "a:2", "b:2", [ev("lldp", "a")]),
    ],
  });
  const view = store.collapsedView(new Set(["site1"]));
  assert.deepEqual(view.nodes.map((n) => n.id).sort(), ["core", "site1"]);
  assert.equal(view.links.length, 1);
  assert.equal(view.links[0].aggregateCount, 2);
  assert.equal(view.links[0].status, "down"); // worst wins
});

test("diff/patch: pins, positions and manual links survive refresh", () => {
  const store = new TopologyStore(NOW);
  const data = { version: "forgetopo/1", nodes: [node("a"), node("b")],
    links: [link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a")])] };
  store.setData(data);
  store.setPosition("a", { x: 10, y: 20 });
  store.pin("a");
  store.patch({ upsertLinks: [
    link("manual1", "a", "b", "a:9", "b:9", [ev("manual", "a")], { manualOverride: true }),
  ]});
  assert.equal(store.getLinks().length, 2);
  // Refresh without the manual link, and try to remove it + move pinned node
  store.setData({ ...data, nodes: [node("a", { position: { x: 999, y: 999 } }), node("b")] });
  store.patch({ removeLinkIds: ["manual1"] });
  assert.equal(store.getLinks().length, 2, "manual link survives");
  assert.deepEqual(store.positions.get("a"), { x: 10, y: 20 });
});

test("snapshot diff by stable id + canonical key", () => {
  const a = { version: "forgetopo/1", nodes: [node("a"), node("b")],
    links: [link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a")])] };
  const b = { version: "forgetopo/1", nodes: [node("a"), node("c")],
    links: [link("l9", "b", "a", "b:1", "a:1", [ev("lldp", "b")])] };
  const d = snapshotDiff(a, b, NOW);
  assert.deepEqual(d.addedNodeIds, ["c"]);
  assert.deepEqual(d.removedNodeIds, ["b"]);
  // Same relationship reported from the other end: not added/removed.
  assert.deepEqual(d.addedLinkKeys, []);
  assert.deepEqual(d.removedLinkKeys, []);
});

test("path (Dijkstra) avoids down links; blast radius hops", () => {
  const links = mergeLinks([
    link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a"), ev("lldp", "b")], { status: "down" }),
    link("l2", "a", "c", "a:2", "c:1", [ev("lldp", "a"), ev("lldp", "c")]),
    link("l3", "c", "b", "c:2", "b:2", [ev("lldp", "c"), ev("lldp", "b")]),
    link("l4", "b", "d", "b:3", "d:1", [ev("lldp", "b"), ev("lldp", "d")]),
  ], { now: NOW });
  const path = shortestPath(links, "a", "b");
  assert.deepEqual(path.nodeIds, ["a", "c", "b"]);
  const blast = blastRadius(links, "a", 2);
  assert.ok(blast.nodeIds.includes("d"));
  assert.equal(blast.hops.d, 2);
  assert.equal(shortestPath(links, "a", "zzz"), null);
});

test("tier layout deterministic regardless of input order", () => {
  const nodes = [node("core1", { kind: "router", role: "core" }),
    node("dist1", { role: "distribution" }), node("acc1", { role: "access" }),
    node("acc2", { role: "access" })];
  const links = mergeLinks([
    link("l1", "core1", "dist1", "core1:1", "dist1:1", [ev("lldp", "core1")]),
    link("l2", "dist1", "acc1", "dist1:2", "acc1:1", [ev("lldp", "dist1")]),
    link("l3", "dist1", "acc2", "dist1:3", "acc2:1", [ev("lldp", "dist1")]),
  ], { now: NOW });
  const p1 = tierLayout(nodes, links);
  const p2 = tierLayout([...nodes].reverse(), [...links].reverse());
  assert.deepEqual([...p1.entries()].sort(), [...p2.entries()].sort());
  assert.ok(p1.get("core1").y < p1.get("dist1").y);
  assert.ok(p1.get("dist1").y < p1.get("acc1").y);
});

test("force layout seeded, warm-start, pinned stays", () => {
  const nodes = Array.from({ length: 30 }, (_, i) => node(`n${i}`));
  const links = mergeLinks(nodes.slice(1).map((n, i) =>
    link(`l${i}`, `n${i}`, n.id, `n${i}:1`, `${n.id}:1`, [ev("lldp", `n${i}`)])), { now: NOW });
  const a = forceLayout(nodes, links, { seed: 7, iterations: 40 });
  const b = forceLayout(nodes, links, { seed: 7, iterations: 40 });
  assert.deepEqual([...a.entries()].sort(), [...b.entries()].sort());
  const pinned = forceLayout(nodes, links, {
    seed: 7, iterations: 40, pinned: new Set(["n0"]),
    initial: new Map([["n0", { x: 5, y: 6 }]]),
  });
  assert.deepEqual(pinned.get("n0"), { x: 5, y: 6 });
});

test("NetJSON import becomes dashed inferred links", () => {
  const data = fromNetJson({
    type: "NetworkGraph", protocol: "OLSR",
    nodes: [{ id: "r1", label: "Router 1" }, { id: "r2" }],
    links: [{ source: "r1", target: "r2", cost: 1 }],
  }, new Date(NOW));
  assert.equal(validateTopology(data).ok, true);
  const merged = mergeLinks(data.links, { now: NOW });
  assert.equal(merged[0].inferred, true);
  assert.equal(merged[0].confidence, 0.4);
});

test("filter by text / vlan / confidence / evidence", () => {
  const store = new TopologyStore(NOW);
  store.setData({ version: "forgetopo/1",
    nodes: [node("core1", { label: "Core One" }), node("acc1", { label: "Access One" })],
    links: [link("l1", "core1", "acc1", "core1:1", "acc1:1",
      [ev("lldp", "core1")], { vlans: [10, 20] })] });
  assert.deepEqual(store.filter({ text: "core" }).nodeIds, ["core1"]);
  assert.equal(store.filter({ vlan: 20 }).linkIds.length, 1);
  assert.equal(store.filter({ vlan: 99 }).linkIds.length, 0);
  assert.equal(store.filter({ minConfidence: 0.95 }).linkIds.length, 0);
  assert.equal(store.filter({ evidenceTypes: ["lldp"] }).linkIds.length, 1);
});

test("null-renderer conformance via createTopology headless", async () => {
  const renderer = new NullRenderer();
  const topo = createTopology(null, {
    renderer, now: NOW,
    data: { version: "forgetopo/1", nodes: [node("a"), node("b")],
      links: [link("l1", "a", "b", "a:1", "b:1", [ev("lldp", "a"), ev("lldp", "b")])] },
  });
  await topo.layout("tier");
  assert.equal(renderer.mounted, true);
  assert.ok(renderer.renders.length >= 1);
  const last = renderer.renders.at(-1);
  assert.equal(last.nodes.length, 2);
  assert.equal(last.links[0].confidence, 0.99);
  const path = topo.highlightPath("a", "b");
  assert.deepEqual(path.nodeIds, ["a", "b"]);
  assert.ok(renderer.highlights.length >= 1);
  assert.equal(topo.exportJSON().version, "forgetopo/1");
  await assert.rejects(() => topo.exportPNG(), /headless/);
  topo.destroy();
  assert.equal(renderer.destroyed, true);
});

test("force worker source is self-contained (no imports/requires)", () => {
  assert.ok(!/\bimport\b|\brequire\s*\(/.test(FORCE_WORKER_SOURCE));
  assert.ok(FORCE_WORKER_SOURCE.includes("onmessage"));
  // Parses as valid JS.
  assert.doesNotThrow(() => new Function(FORCE_WORKER_SOURCE));
});
