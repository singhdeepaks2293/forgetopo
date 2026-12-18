# ForgeTopo examples — how to build a topology

Think of it like drawing a map:

- **Node** = one device (router, switch, firewall, host).
- **Interface** = one port on that device (`Gi0/1`).
- **Link** = one cable between two ports.
- **Evidence** = how you know the cable exists. LLDP/CDP = "device told
  me" (solid line). ARP/MAC/route = "I guessed" (dashed line + %).

## Run an example (10-year-old steps)

1. First build once: in the repo root run `npm install && npm run build`.
2. Open this `examples` folder.
3. Double-click `01-basic-topology.html`. No internet needed.
4. Then double-click `02-build-from-neighbours.html` and click
   **Add acc2 live**.

## Example 01 — you already have devices and links

`01-basic-topology.html` is the smallest useful page:

```html
<div id="topo" style="height:600px"></div>
<script src="../dist/forgetopo.umd.js"></script>
<script>
  const topo = ForgeTopo.createTopology(document.getElementById("topo"), {
    layout: "tier",              // core -> distribution -> access
    data: {
      version: "forgetopo/1",
      nodes: [
        { id:"core1", label:"core1", kind:"router", role:"core", status:"up",
          interfaces:[{ id:"core1:Gi0/1", name:"Gi0/1" }] },
        { id:"acc1", label:"acc1", kind:"switch", role:"access", status:"up",
          interfaces:[{ id:"acc1:Gi1/0/1", name:"Gi1/0/1" }] }
      ],
      links: [{
        id:"l1", sourceNodeId:"core1", targetNodeId:"acc1",
        sourceInterfaceId:"core1:Gi0/1", targetInterfaceId:"acc1:Gi1/0/1",
        kind:"physical", status:"up",
        evidence:[{ type:"lldp", reporterNodeId:"core1",
                    observedAt:new Date().toISOString() }]
      }]
    },
    onNodeClick: (id) => console.log("clicked", id)
  });

  topo.highlightPath("core1", "acc1");  // light up best road
  topo.layout("force");                 // or "tier" / "preset"
</script>
```

Rules that matter:

- `id` must be **stable** (same device = same id every refresh), or
  positions/pins cannot survive. Use serial/hostname-based ids from
  your source of truth, not array indexes.
- Interface `id` is stable too (`core1:Gi0/1`), `name` is only the label.
- `role` (`core`/`distribution`/`access`) drives the tier layout.
  No role = force layout still works.
- Every link needs at least one `evidence` entry with `observedAt`.
  Old evidence (older than `ttlSeconds`, default 900) turns the link
  stale-grey, then removes it. Manual links use `type:"manual"` and
  never expire.

## Example 02 — you have collector rows (LLDP/CDP/ARP)

Real collectors do not give you nodes/links. They give neighbour rows:

```js
{ device:"core1", localPort:"Gi0/1", neighbour:"dist1",
  neighbourPort:"Gi1/0/1", protocol:"lldp" }
```

`build-topo.js` (in this folder, ~40 lines, copy it into your app)
turns rows into ForgeTopo data:

```js
const data = BuildTopoExample.rowsToTopology(rows);
const topo = ForgeTopo.createTopology(el, { layout:"tier", data });
```

Important: **do not dedupe rows yourself.** If LLDP reports the same
cable from both ends, send both rows — ForgeTopo merges them into one
link and raises confidence to 99%. Parallel cables on different ports
stay separate. An ARP-only neighbour stays a dashed inferred link.

## Live updates

When discovery runs again, patch instead of redrawing:

```js
topo.patch({
  upsertNodes: [ /* new/changed devices */ ],
  removeNodeIds: [ /* gone devices */ ],
  upsertLinks: [ /* new/changed links with fresh evidence */ ],
  removeLinkIds: []
});
```

Pinned/dragged positions and manual links survive patches.

## Other things you can call

`topo.filter({text:"core"})`, `topo.blastRadius("dist1", 2)`,
`topo.collapseGroup("site-pune")`, `topo.exportJSON()`,
`topo.exportPNG()`, `topo.fit()`, `topo.zoomBy(1.25)`.
Full API and data contract: repo root `README.md`.
