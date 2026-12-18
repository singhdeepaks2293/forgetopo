# ForgeTopo — agent notes
- Plan: ~/workspace/forgetopo-plan-v2.md (3/3 AGREE Muse+Qwen4-Max+ChatGPT),
  agreement ~/workspace/forgetopo-agreement-v2.md. Standalone POC/library
  ONLY: no Molecule integration, no npm publish, no production deploy,
  no GitHub push without owner's separate say-so.
- Clean-room: never read/copy source, icons or fixtures from NeXt, ODL
  samples, BIERMAN, vis-network, netjsongraph, sigma, JointJS. Cytoscape.js
  is the agreed MIT engine: pinned exact version, vendored via bundle,
  MIT notice in NOTICE + bundle banner. Own code Apache-2.0, SPDX headers.
- SPI rule: core (src/core) must never import cytoscape or DOM types.
  Only src/adapter may. Null-renderer conformance test ships and must pass.
- Binding notes: force worker inlined Blob URL in single UMD (no external
  worker file); grace TTL = producer TTL default 900s; canonical key =
  sorted (nodeId, interfaceId) tuples, direction-invariant.
- Gates, never edit post-hoc: bundle <=600KB min / <=180KB gzip; fps gate
  in owner's Chrome (1k >=50fps labels-on, 5k >=25fps LOD, tier <=2s).
  Headless bench is regression data, never an fps claim.
- Honest labels: inferred != confirmed, stale shown stale, deferred
  (SVG export, minimap, WebGL, Molecule adapter) labelled deferred.
- Verify: npm test (build + tests) and npm run bench before calling done;
  demo is demo/index.html offline UMD (file:// double-click).
- Secrets: none in repo. Hook: scripts/hooks/check.py credential scan;
  install with `git config core.hooksPath scripts/hooks`.
- UI direction (owner 2026-12-18): clean light canvas, slim top bar,
  circle nodes + label below, thin grey links (colour only down/degraded,
  dashed inferred), details slide-in on click only, floating zoom,
  legend chip. Clean-room cleanliness inspiration only — no NeXt/Cisco
  code, icons, colours-as-branding, or trademark.
