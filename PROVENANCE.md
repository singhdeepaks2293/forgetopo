# Provenance — clean-room log

ForgeTopo was designed in a three-reviewer agreement round
(Muse + Qwen4-Max + ChatGPT, plan v2, 3/3 AGREE, 2026-12-18) from eight
references the owner supplied. They were studied at the level of public
feature descriptions, licenses and maintenance status only.

## Design inspiration (ideas only — no source, icons or fixtures copied)

| Reference | License / state | Idea taken |
|---|---|---|
| CiscoDevNet/NeXt | EPL-1.0, unmaintained | network-centric topology, aggregated nodes, path/group views |
| CiscoDevNet/opendaylight-sample-apps | deprecated samples | controller topology data binding (concept) |
| alwye/bierman-gui | unmaintained | click/SPF path manager, overlay-on-topology, stats |
| cytoscape/cytoscape.js | MIT, maintained | **used as pinned rendering engine dependency** (see NOTICE); compound/grouping and selector ideas |
| visjs/vis-network | MIT/Apache-2.0 | clustering UX, editing gestures, simple dataset updates |
| mtiessler/OpenWispNetworkGraph (netjsongraph.js) | BSD-3 | NetJSON NetworkGraph format, realtime update, search |
| sigmajs.org (sigma.js) | MIT | reducer-style highlight, label declutter, WebGL scale escape hatch (deferred) |
| clientIO/joint (JointJS) | MPL-2.0 + commercial plugins | interface ports, link routing, containers, JSON serialization (concepts) |

During implementation, no source code of NeXt, the ODL samples, BIERMAN,
vis-network, netjsongraph, sigma or JointJS was read or copied. All
ForgeTopo code and device glyphs are original, Apache-2.0, with SPDX
headers. Cytoscape.js is consumed as a normal pinned npm dependency
(3.35.1) and bundled unmodified; its MIT notice is preserved in NOTICE
and in the bundle banner.

## Algorithms (published literature)

- Tier layout: Sugiyama-style layered graph drawing (rank assignment +
  barycenter crossing reduction) — Sugiyama, Tagawa & Toda, 1981.
- Force layout: Fruchterman & Reingold, "Graph Drawing by
  Force-Directed Placement", 1991; Barnes & Hut, "A hierarchical O(N log N)
  force-calculation algorithm", Nature, 1986.
- Path trace: Dijkstra, 1959. Confidence combination: noisy-OR
  (standard probabilistic model, capped — no Bayesian engine).
- Seeded PRNG: mulberry32 (public-domain style 32-bit generator).

## Data formats

- `forgetopo/1` is an original contract defined in README.md.
- NetJSON NetworkGraph import follows the public NetJSON specification's
  node/link shape; the adapter code is original.
