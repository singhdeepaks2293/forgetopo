// SPDX-License-Identifier: Apache-2.0
// Example: build ForgeTopo data from raw neighbour rows.
//
// Your collector (SSH/SNMP/API) usually gives rows like:
//   { device:"core1", localPort:"Gi0/1", neighbour:"dist1",
//     neighbourPort:"Gi1/0/1", protocol:"lldp" }   // lldp | cdp | arp | mac | route
//
// This file turns those rows into forgetopo/1 data. No framework needed.
// Works in browser (window.BuildTopoExample) and Node (module.exports).
(function (global) {
  "use strict";

  function interfaceId(deviceId, portName) {
    return deviceId + ":" + portName; // stable id, not just display name
  }

  function ensureNode(nodes, id, kind, role) {
    if (!nodes[id]) {
      nodes[id] = {
        id: id,
        label: id,
        kind: kind || "switch",
        role: role || undefined,
        status: "up",
        interfaces: [],
      };
    }
    return nodes[id];
  }

  function ensureInterface(node, portName) {
    if (!portName) return undefined;
    var id = interfaceId(node.id, portName);
    var found = node.interfaces.some(function (i) { return i.id === id; });
    if (!found) node.interfaces.push({ id: id, name: portName, operStatus: "up" });
    return id;
  }

  // rows: [{device, localPort, neighbour, neighbourPort, protocol,
  //         deviceKind?, deviceRole?, neighbourKind?, neighbourRole?,
  //         observedAt?}]
  // Same link reported from both ends (LLDP on core1 and on dist1)
  // becomes ONE link in ForgeTopo — you do not dedupe it yourself.
  function rowsToTopology(rows, nowIso) {
    var nodes = {};
    var links = [];
    var now = nowIso || new Date().toISOString();

    rows.forEach(function (row, index) {
      var a = ensureNode(nodes, row.device, row.deviceKind, row.deviceRole);
      var b = ensureNode(nodes, row.neighbour, row.neighbourKind, row.neighbourRole);
      links.push({
        id: "report-" + index,
        sourceNodeId: a.id,
        targetNodeId: b.id,
        sourceInterfaceId: ensureInterface(a, row.localPort),
        targetInterfaceId: ensureInterface(b, row.neighbourPort),
        kind: "physical",
        status: "up",
        evidence: [{
          type: row.protocol || "lldp", // arp/mac/route => dashed inferred
          reporterNodeId: a.id,
          observedAt: row.observedAt || now,
          ttlSeconds: 900,
        }],
      });
    });

    return {
      version: "forgetopo/1",
      nodes: Object.values(nodes),
      links: links,
    };
  }

  var api = { rowsToTopology: rowsToTopology, interfaceId: interfaceId };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.BuildTopoExample = api;
})(typeof window !== "undefined" ? window : globalThis);
