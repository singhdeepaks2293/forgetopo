# ForgeTopo

A standalone JavaScript library that draws a **network topology** — routers,
switches, firewalls, hosts, and the links between them — and understands
things generic graph libraries don't:

- **Interface ports** on both ends of every link (`Gi0/1 ↔ Gi1/0/2`)
- **Evidence + confidence**: LLDP/CDP links are solid; links only guessed
  from ARP/MAC-table/routes are dashed with a confidence % — never dressed
  up as confirmed
- **Canonical merge**: LLDP reported from both ends becomes ONE link;
  parallel links between the same pair stay separate; stale evidence
  greys out, then disappears
- Tier layout (core → distribution → access), force layout (WebWorker),
  saved/pinned positions, group collapse with rollup, path trace,
  blast radius, search/filter, snapshot diff, NetJSON import

Rendering uses Cytoscape.js (MIT, pinned, vendored in the bundle — see
[NOTICE](NOTICE)) behind a ForgeTopo renderer SPI. ForgeTopo's own code is
Apache-2.0, clean-room (see [PROVENANCE.md](PROVENANCE.md)).

**Status: v0.1.0 standalone POC/library.** Public repo:
https://github.com/singhdeepaks2293/forgetopo — not integrated into
Molecule, not published to npm, not production-verified. The 1k/5k fps gate is
to-verify in the owner's Chrome using the demo's fps meter.

## Try it like you are 10 years old

1. Open the folder `demo`.
2. Double-click `index.html`. It opens in your browser. No internet needed.
3. You see a fake small network: Internet → firewall → core → distribution
   → access → servers.
4. Click any device or any line. The right panel tells you what it is.
5. The screen is mostly white space with clean circles — that is on purpose, the topology is the hero. Click the dashed line to `printer-01`. It is dashed because nobody
   *proved* that link — it was only guessed from ARP. It shows a %.
6. Click **Path trace**, then click `fw1`, then click `server-01`.
   The best road between them lights up.
7. Click **Collapse site**. The Pune site becomes one box. Click again to open it.
8. Drag a device somewhere. It stays there (pinned), even after refresh.
9. Click **1k nodes** or **5k nodes** to see a big fake network and the fps meter.

## Use it in your page (no build step)

```html
<div id="topo" style="height:600px"></div>
<script src="forgetopo.umd.js"></script>
<script>
  const topo = ForgeTopo.createTopology(document.getElementById("topo"), {
    layout: "tier",
    data: {
      version: "forgetopo/1",
      nodes: [
        { id: "core1", label: "core1", kind: "router", role: "core", status: "up",
          interfaces: [{ id: "core1:Gi0/1", name: "Gi0/1" }] },
        { id: "acc1", label: "acc1", kind: "switch", role: "access", status: "up",
          interfaces: [{ id: "acc1:Gi1/0/1", name: "Gi1/0/1" }] }
      ],
      links: [{
        id: "l1", sourceNodeId: "core1", targetNodeId: "acc1",
        sourceInterfaceId: "core1:Gi0/1", targetInterfaceId: "acc1:Gi1/0/1",
        kind: "physical", status: "up", utilizationPct: 42,
        evidence: [{ type: "lldp", reporterNodeId: "core1",
                     observedAt: new Date().toISOString() }]
      }]
    },
    onNodeClick: (id) => console.log("clicked", id)
  });
</script>
```

Runnable examples: [`examples/`](examples/README.md) — basic topology, and building a topo from raw LLDP/CDP/ARP neighbour rows.

ESM for servers/bundlers: `import { createTopology } from "forgetopo"`.
TypeScript types ship in `dist/types/`. One offline file either way
(ESM `dist/forgetopo.mjs`, UMD/global `dist/forgetopo.umd.js`); the UMD
build is the one that works from `file://` double-click.

## API

`createTopology(container, options)` → topology object:

| Method | What it does |
|---|---|
| `setData(data)` | Replace data (manual links + pinned positions survive) |
| `patch({upsertNodes, removeNodeIds, upsertLinks, removeLinkIds})` | Realtime diff, no reshuffle |
| `filter({text, kinds, statuses, vlan, vrf, evidenceTypes, minConfidence} \| null)` | Dim non-matching, returns matching ids |
| `layout("tier" \| "force" \| "preset")` | Async; force runs in an inlined Blob worker |
| `highlightPath(fromId, toId)` | Dijkstra; down links unusable, low confidence costs more |
| `blastRadius(nodeId, hops)` | N-hop impact highlight |
| `neighbours(nodeId)` | Direct neighbours |
| `collapseGroup(groupId)` / `expandGroup(groupId)` | Rollup edge: count + worst status |
| `pinNode(id, pinned?)`, `setPosition(id, {x,y})` | Manual position control |
| `exportJSON()` | Current merged view as `forgetopo/1` |
| `exportPNG()` | Promise of PNG data URI (SVG export deferred) |
| `fit()`, `zoomBy(factor)`, `on(event, handler)`, `destroy()` | Viewport, events, cleanup |
| `store` | Headless core store (advanced) |

Options: `data`, `layout`, `renderer` (custom SPI), `now` (fixed clock
for freshness/tests), `forceSeed`, callbacks `onNodeClick`, `onLinkClick`,
`onBackgroundClick`, `onPositionChange`, `onHover`.

Headless core exports (no DOM needed): `TopologyStore`, `mergeLinks`,
`canonicalLinkKey`, `validateTopology`, `tierLayout`, `forceLayout`,
`shortestPath`, `blastRadius`, `snapshotDiff`, `fromNetJson`,
`NullRenderer`, `FORCE_WORKER_SOURCE`, `runForceInWorker`.

## Data contract `forgetopo/1`

Node: `id` (stable, opaque), `label`, `kind`
(router/switch/firewall/host/cloud/site/rack/group), `status`
(up/down/degraded/unknown), optional `role`/`tier`, `groupId`, `aliases`,
`vrf`, `asn`, `position`, `pinned`, `geo`, `meta`, and
`interfaces[]: {id (stable, not display name), name, shortName, adminStatus,
operStatus, speedMbps, mac, ips, mtu, lagId}`.

Link: `id`, `sourceNodeId`, `targetNodeId`, optional
`sourceInterfaceId`/`targetInterfaceId`, `kind`
(physical/lag/logical/tunnel), `status`, `speedMbps`, `utilizationPct`
(0–100), `lagMemberLinkIds`, `bundleId`, `vlans` (filter metadata only),
`directed`, `manualOverride`, and non-empty
`evidence[]: {type (lldp/cdp/arp/mac/route/manual/bgp-ls), reporterNodeId,
reporterInterfaceId?, observedAt (ISO), ttlSeconds?, confidence?,
provenance?, withdrawn?}`.

### Merge + confidence rules (deterministic)

- Canonical key = sorted `(nodeId, interfaceId)` endpoint tuples + kind —
  direction-invariant: A→B and B→A are the same link.
- LLDP both ends = one link, two evidence. LLDP+CDP same ports = one link.
  Different known ports = parallel links, never merged.
- Unknown port merges only if exactly one candidate link exists between
  the pair; otherwise it stays separate, flagged `portUnknown`.
- Inferred (ARP/MAC/route) never merges into a confirmed link unless
  ports match exactly; otherwise it remains a distinct dashed link.
- Confidence = P(relationship exists). Producer confidence wins; defaults
  manual 0.95, LLDP/CDP one-sided 0.90 (both ends combine to 0.99),
  BGP-LS 0.95, ARP 0.55, MAC 0.50, route 0.40. Independent evidence
  combines by noisy-OR, capped 0.99. Conflict (same reporter interface,
  different remotes) caps at 0.5.
- Freshness: evidence expires at `observedAt + ttlSeconds` (producer TTL,
  default 900s). Expired evidence is excluded from confidence; a link with
  only expired evidence shows **stale** for one grace TTL, then is removed
  unless `manualOverride`. Withdrawn evidence removes immediately.

## Build, test, bench

```sh
npm install
npm run build   # dist/forgetopo.mjs + dist/forgetopo.umd.js + dist/types/
npm test        # build + node test suite
npm run bench   # headless merge/tier/force at 100/1k/5k -> bench/results.json
```

Bundle budget gate: ≤600 KB min / ≤180 KB gzip including Cytoscape;
build prints measured sizes and PASS/FAIL. Perf gate (owner's Chrome,
demo fps meter): 1k nodes labels-on pan/zoom ≥50 fps; 5k LOD ≥25 fps;
tier layout ≤2s. Headless bench numbers are regression data, **not** an
fps claim.

## Honest limits (v0.1.0)

- SVG export deferred (would need a second renderer).
- No minimap, radial/grid layouts, map tiles (geo is data-only), 3D,
  WebGL, framework wrappers, or full diagram editor — deferred/gated.
- Molecule data-shape adapter not built; exact shape to-verify against
  the Molecule device-identifier/topology API. Integration is gated on
  the owner's separate say-so.
- Name "ForgeTopo" is a working name; trademark/npm availability not checked.
- Scale label = what the owner's-Chrome fps gate proves; nothing beyond.
