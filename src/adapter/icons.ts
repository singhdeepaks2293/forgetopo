// SPDX-License-Identifier: Apache-2.0
// Original geometric device glyphs drawn for ForgeTopo. No vendor icons,
// no copied artwork. Simple strokes so they stay readable at small zoom.
import type { NodeKind } from "../core/types.js";

const GLYPHS: Record<NodeKind, string> = {
  router:
    '<circle cx="24" cy="24" r="10"/><path d="M24 4v8M24 36v8M4 24h8M36 24h8"/>' +
    '<path d="M20 8l4-4 4 4M20 40l4 4 4-4M8 20l-4 4 4 4M40 20l4 4-4 4"/>',
  switch:
    '<rect x="6" y="14" width="36" height="20" rx="3"/>' +
    '<path d="M14 27h16M26 23l4 4-4 4M34 21H18M22 17l-4 4 4 4"/>',
  firewall:
    '<rect x="7" y="10" width="34" height="28" rx="2"/>' +
    '<path d="M7 19h34M7 29h34M18 10v9M30 10v9M13 19v10M25 19v10M37 19v10M18 29v9M30 29v9"/>',
  host:
    '<rect x="8" y="9" width="32" height="23" rx="2"/><path d="M18 41h12M24 32v9"/>',
  cloud:
    '<path d="M14 36a8 8 0 1 1 2-15.7A11 11 0 0 1 37 24a7 7 0 0 1-2 12z"/>',
  site:
    '<path d="M24 43S11 31 11 20a13 13 0 1 1 26 0c0 11-13 23-13 23z"/><circle cx="24" cy="20" r="5"/>',
  rack:
    '<rect x="13" y="5" width="22" height="38" rx="2"/><path d="M13 15h22M13 24h22M13 33h22"/>' +
    '<circle cx="18" cy="10" r="1.4"/><circle cx="18" cy="20" r="1.4"/><circle cx="18" cy="29" r="1.4"/>',
  group:
    '<rect x="6" y="10" width="36" height="28" rx="4" stroke-dasharray="5 4"/>' +
    '<circle cx="17" cy="24" r="4"/><circle cx="31" cy="24" r="4"/><path d="M21 24h6"/>',
};

export function iconDataUri(kind: NodeKind, stroke = "#1f2937"): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" ` +
    `fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">` +
    `${GLYPHS[kind]}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
