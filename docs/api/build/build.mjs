// Dev-time only: turns build/spec.js into plain static pages/*.html. The pages need no build step to be read or edited by hand.
//   node docs/api/build/build.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..");
const ctx = { window: {} }; vm.runInNewContext(readFileSync(join(here, "spec.js"), "utf8"), ctx);
const { pages } = ctx.window.SPEC, byId = Object.fromEntries(pages.map((p) => [p.id, p]));
const SAMPLE_ID = "4f0c9a52-8a3e-4d36-9b7e-2d51c1a0e7b4", SAMPLE_UUID = "2e3d3a38-4bac-43be-81ea-7d1d3b6d7bfa";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fill = (v) => JSON.parse(JSON.stringify(v, (k, x) => (x === "$uuid" ? SAMPLE_UUID : x === "$orderId" ? SAMPLE_ID : x)));
const code = (v) => esc(JSON.stringify(fill(v), null, 2)).replace(/(&quot;|")((?:[^"\\]|\\.)*?)\1(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?)/g, (m, q, b, colon, lit, num) =>
  b !== undefined ? (colon ? `<span class="k">"${b}"</span>${colon}` : `<span class="s">"${b}"</span>`) : lit || num ? `<span class="n">${m}</span>` : m);
const label = (p) => p.kind === "endpoint" ? `${p.method} ${p.path}` : p.kind === "event" ? p.path : p.kind === "schema" ? `schemas/${p.label}` : p.label;
const group = (p) => p.group;

// ---- mermaid
const arrow = { call: "->>", reply: "-->>", ok: "-->>", async: "-)", err: "--x" };
const mermaid = ({ participants, steps }) => ["sequenceDiagram", "  autonumber off",
  ...participants.map(([id, name]) => `  participant ${id} as ${name}`),
  ...steps.map(([f, t, text, k]) => `  ${f}${arrow[k]}${t}: ${text}`)].join("\n");
const STATES = `stateDiagram-v2
  [*] --> pending: order created
  pending --> pending: pay fails
  pending --> paid: pay succeeds
  pending --> expired: 10 min pass, worker sweep
  paid --> refund_pending: refund requested, within 14 days
  refund_pending --> refunded: provider ok, worker
  expired --> [*]
  refunded --> [*]`;

// ---- html parts
const table = (cols, rows, cell) => `<div class="tw"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${cell(r)}</tr>`).join("")}</tbody></table></div>`;
const params = (s) => `<h2>${s.title}</h2>` + table(["Name", "Type", "Description"], s.rows, ([n, t, req, d]) => `<td>${n}${req ? '<span class="req">required</span>' : ""}</td><td><span class="ty">${esc(t)}</span></td><td>${d}</td>`);
const responses = (rows) => `<h2>Responses</h2>` + table(["Status", "Code", "When"], rows, ([s, c, w]) => `<td class="${s[0] === "2" ? "s2" : "s4"}">${s}</td><td>${c}</td><td>${w}</td>`);
const diagram = (s, title) => `<div class="head"><h2>${title}</h2><span class="legend">solid = call · dashed = reply · open arrow = background · cross = rejected</span></div>
<div class="fig"><pre class="mermaid">
${esc(mermaid(s))}
</pre></div>${s.cap ? `\n<p class="cap">${s.cap}</p>` : ""}`;

function example(p) {
  const r = p.req, path = p.path.replace(":id", r.useOrderId ? SAMPLE_ID : ":id") + (r.query || "");
  const hd = { ...r.headers, ...(r.body ? { "Content-Type": "application/json" } : {}) };
  const lines = [`<b class="m">${p.method}</b> ${esc(path)}`, ...Object.entries(hd).map(([k, v]) => `<span class="k">${k}</span>: ${esc(v)}`)];
  const ex = p.example;
  return `<h2>Example</h2><div class="ex"><div><div class="cap2">REQUEST</div><pre class="out">${lines.join("\n")}${r.body ? "\n\n" + code(r.body) : ""}</pre></div>
<div><div class="cap2">RESPONSE <em class="${ex.status < 300 ? "s2" : "s4"}">● ${ex.status} ${ex.text}</em></div><pre class="out">${code(ex.json)}</pre></div></div>`;
}

const INIT = `<script type="module">
  import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.esm.min.mjs";
  mermaid.initialize({ startOnLoad: true, theme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "neutral",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", themeVariables: { fontSize: "12px" },
    sequence: { useMaxWidth: true, mirrorActors: false, width: 120, height: 34, actorMargin: 24, messageMargin: 30, messageFontSize: 12, actorFontSize: 12 } });
</script>`;

function render(p) {
  let h = "";
  if (p.kind === "endpoint" || p.kind === "event") {
    const m = p.kind === "event" ? "EVT" : p.method;
    h += `<div class="route"><b class="m-${m}">${m === "EVT" ? "EVENT" : m}</b><span>${esc(p.path)}</span>${p.uc ? `<span class="uc">assessment §${p.uc}</span>` : ""}</div>\n`;
  }
  h += `<h1>${esc(p.title)}</h1>\n<p class="lead">${p.lead}</p>\n`;
  (p.seqs || []).forEach((s) => { h += diagram(s, s.title || "Sequence") + "\n"; });
  if (p.id === "order-lifecycle") h += `<div class="head"><h2>Transitions</h2><span class="legend">paymentStatus</span></div>\n<div class="fig"><pre class="mermaid">\n${STATES}\n</pre></div>\n`;
  if (p.handlers) h += `<h2>Handled by</h2>` + table(["Handler", "What it does"], p.handlers, ([a, b]) => `<td>${a}</td><td>${b}</td>`) + "\n";
  for (const t of p.tables || []) h += `<h2>${t.title}</h2>` + table(t.cols, t.rows, (r) => r.map((c) => `<td>${c}</td>`).join("")) + "\n";
  for (const s of p.sections || []) h += params(s) + "\n";
  if (p.kind === "endpoint") h += example(p) + "\n";
  if (p.panel) h += `<h2>${p.panel.title === "PAYLOAD" ? "Payload" : "Example"}</h2><pre class="out">${code(p.panel.json)}</pre>\n`;
  if (p.responses) h += responses(p.responses) + "\n";
  const rel = (p.tabs || []).filter((id) => byId[id]);
  if (rel.length) h += `<h2>Related</h2><div class="chips">${rel.map((id) => `<a href="${id}.html">${esc(label(byId[id]))}</a>`).join("")}</div>\n`;
  if (p.src) h += `<div class="src">${p.src.map(([a, href]) => `<a href="${href.replace("../../", "../../../")}" target="_blank" rel="noopener">${a} ↗</a>`).join("")}</div>\n`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)} · Fena Orders docs</title>
<link rel="stylesheet" href="../page.css">
</head>
<body>
<article>
${h}</article>
${INIT}
</body>
</html>
`;
}

mkdirSync(join(root, "pages"), { recursive: true });
for (const p of pages) writeFileSync(join(root, "pages", `${p.id}.html`), render(p));

// ---- index shell: sidebar + iframe, no script
const groups = [...new Set(pages.map(group))];
const link = (p) => {
  const lead = p.kind === "endpoint" ? `<b class="m-${p.method}">${p.method}</b>${esc(p.path)}` : p.kind === "event" ? `<b class="m-EVT">EVT</b>${esc(p.path)}` : p.kind === "schema" ? `<span class="ic">{ }</span>${esc(p.label)}` : `<span class="ic">▸</span>${esc(p.label)}`;
  return `    <a href="pages/${p.id}.html" target="content">${lead}</a>`;
};
const first = pages.find((p) => p.id === "assessment-map");
writeFileSync(join(root, "index.html"), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fena Orders · docs</title>
<link rel="stylesheet" href="shell.css">
</head>
<body>
<header><span class="brand"><i></i>fena <span>/docs</span></span><span class="sub">Orders module · use cases as sequence diagrams</span></header>
<div class="app">
  <nav aria-label="Documentation">
${groups.map((g) => `    <h6>${g}</h6>\n${pages.filter((p) => p.group === g).map(link).join("\n")}`).join("\n")}
  </nav>
  <iframe name="content" src="pages/${first.id}.html" title="Documentation page"></iframe>
</div>
</body>
</html>
`);
console.log(`${pages.length} pages written`);
