// Mounts the real Dashboard page (src/pages/Dashboard.jsx) in jsdom with fixture data and a stubbed fetch.
// Catches what a webpack build cannot: undefined variables, bad JSX, crashes on first render.
import { JSDOM } from "jsdom";
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const out = path.join(here, ".build", "dashboard.smoke.bundle.mjs");

await build({
  stdin: { contents: `export { default } from "./src/pages/Dashboard.jsx"; import * as React from "react"; export { React }; export { createRoot } from "react-dom/client";`, resolveDir: root, loader: "jsx" },
  outfile: out, bundle: true, format: "esm", platform: "node", jsx: "automatic",
  loader: { ".js": "jsx" }, define: { "process.env.NODE_ENV": '"development"' },
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: "silent",
});

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: "http://localhost/wp-admin/admin.php?page=grsh-tm-dashboard", pretendToBeVisual: true });
const g = globalThis;
g.window = dom.window; g.document = dom.window.document;
Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
for (const k of ["HTMLElement", "Node", "Event", "KeyboardEvent", "MouseEvent", "getComputedStyle", "localStorage", "requestAnimationFrame", "cancelAnimationFrame"]) {
  try { g[k] = dom.window[k]; } catch { /* read-only in newer Node */ }
}
g.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.grshConfig = { apiUrl: "/api", nonce: "n" };
let clipboardText = null;
Object.defineProperty(dom.window.navigator, "clipboard", { value: { writeText: async (t) => { clipboardText = t; } }, configurable: true });

// ── fixtures (dates are relative to today, so the test never goes stale) ──────
const pad = (n) => String(n).padStart(2, "0");
const iso = (off) => { const d = new Date(); d.setDate(d.getDate() + off); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const div = (o) => ({ key: "gold_open", label: "Gold Open", color: "#7a1f1f", configured: true, registered: 0, paid: 0, unpaid: 0, goalies: 0, subs: 0, teams: 0, rostered: 0, min_needed: 60, capacity: 72, format: "both", draft_slots: 4, reg_slots: 4, full_teams: 0, goalie_need: 4, stage: "teams", draft_status: "", tiers: {}, ...o });
const emptyDash = () => ({
  season: { id: 1, year: 2027, label: "Gold Rush 2027", status: "open" }, server_now: "2026-12-02 18:30:00", tournament_date: iso(141),
  milestones: [{ key: "registration_opens", label: "Registration opens", date: iso(-16) }, { key: "registration_closes", label: "Registration closes", date: iso(39) }, { key: "tournament", label: "Tournament", date: iso(141) }],
  totals: { registered: 0, alternates: 0, goalies: 0, unpaid: 0, sandbagging_flags: 0 },
  metrics: { registration: { have: 0, of: 120, room: 144, capacity: 144 }, payments: null, approvals: null, rosters: null },
  divisions: [div({}), div({ key: "senior_b", label: "Senior B", color: "#1f3a7a" })], flags: [], activity: [{ id: 1, action: "player_imported", by: "system", notes: "", at: "2026-12-02 15:30:00" }],
  last_sync: { at: "2026-12-02 15:30:00", ok: true, by: "system" }, sync_failures_7d: 0,
});
const liveDash = () => ({ ...emptyDash(), totals: { registered: 40, alternates: 3, goalies: 6, unpaid: 5, sandbagging_flags: 1 },
  metrics: { registration: { have: 40, of: 120, room: 104, capacity: 144 }, payments: { have: 35, of: 40 }, approvals: { have: 30, of: 40 }, rosters: { have: 1, of: 4 } },
  divisions: [div({ registered: 25, unpaid: 3, goalies: 4, teams: 2, rostered: 20, full_teams: 4, reg_slots: 4, draft_slots: 4, stage: "draft" }), div({ key: "senior_b", label: "Senior B", registered: 15, unpaid: 2, goalies: 2, full_teams: 4, reg_slots: 4 })],
  flags: [{ id: 7, player: "Pat Roe", tier: "C", division: "gold_open" }] });
const syncFx = (o) => ({ total_entries: 2, total_imported: 0, unsynced: 2, recent_imports: [], ...o });

let scenario = "empty", dashFx, syncState, syncPost;
const calls = [];
const stub = async (url, opts = {}) => {
  const method = (opts.method || "GET").toUpperCase(), u = String(url).replace(/^\/api/, "");
  calls.push({ method, u, body: opts.body });
  const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
  if (u === "/dashboard") return scenario === "dash-error" ? json(500, { error: "Database said no" }) : json(200, dashFx);
  if (u === "/dashboard/tournament-date") { dashFx = { ...dashFx, tournament_date: JSON.parse(opts.body).date }; return json(200, dashFx); }
  if (u === "/sync/status") return json(200, syncState);
  if (u === "/sync" && method === "POST") return syncPost();
  return json(404, { error: "unstubbed " + u });
};
g.fetch = stub; dom.window.fetch = stub;

const errors = [];
console.error = (...a) => { errors.push(a.map(String).join(" ")); };

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log("FAIL", name, "\n ", e.message); } };
const assert = (c, m) => { if (!c) throw new Error(m); };

const mod = await import(pathToFileURL(out).href);
const Page = mod.default, React = mod.React, createRoot = mod.createRoot;
const act = React.act || React.unstable_act;
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 30)); }); };
const click = async (el) => { await act(async () => { el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); }); await flush(); };
const byText = (sel, re) => [...document.querySelectorAll(sel)].find((e) => re.test(e.textContent));
const body = () => document.body.textContent;
const FILLED = (el) => /rgb\(26, 26, 46\)|#1a1a2e/i.test(el.style.background);
let root_ = null;
const mount = async (name, o = {}) => {
  scenario = name; dashFx = o.dash || emptyDash(); syncState = o.sync || syncFx(); syncPost = o.post || (async () => ({ ok: true, status: 200, json: async () => ({ success: true, imported: 0, skipped: 0, errors: [], message: "No new entries to import." }) }));
  if (root_) { await act(async () => { root_.unmount(); }); }
  document.body.innerHTML = '<div id="root"></div>';
  window.history.replaceState(null, "", "/wp-admin/admin.php?page=grsh-tm-dashboard" + (o.search || ""));
  root_ = createRoot(document.getElementById("root"));
  await act(async () => { root_.render(React.createElement(Page)); });
  await flush();
};

console.log("dashboard smoke: the screenshot (no players yet)");
let crashed = null;
try { await mount("empty"); } catch (e) { crashed = e; }
t("renders without throwing", () => { if (crashed) throw crashed; });
t("title and plain season pill", () => { assert(document.querySelector("h1").textContent === "Season 2027 Overview", "title"); assert(/SEASON 2027 · OPEN/.test(body()), "pill"); assert(FILLED(document.querySelector("header span")) === false, "pill is not a dark block"); });
t("alert is spelled right and calm", () => {
  assert(/2 form entries are waiting to be imported\./.test(body()), "alert text"); assert(!/entrys/.test(body()), "typo is back");
  const sec = document.getElementById("next"); assert(/rgb\(26, 26, 46\)|#1a1a2e/i.test(sec.style.borderLeft), "border should be neutral, not red: " + sec.style.borderLeft);
});
t("exactly one filled button, and it names the job", () => {
  const filled = [...document.querySelectorAll("button:not([aria-pressed]), a")].filter(FILLED);
  assert(filled.length === 1, `filled buttons: ${filled.length}`); assert(filled[0].id === "sync-primary" && /^Sync 2 entries now$/.test(filled[0].textContent), "primary label: " + filled[0].textContent);
  assert(!FILLED(document.getElementById("sync-btn")), "header Sync should be an outline button"); assert(!/Go there/.test(body()), "vague 'Go there' is gone");
});
t("chips say when, not 'Soon'", () => { assert(!/\bSoon\b/.test(body()), "'Soon' is back"); assert(/Closes in 39 days/.test(body()), "no deadline chip"); assert(/Gold Open: 0 of 4 registered teams are in/.test(body()), "division line"); });
t("division line links to Captain Teams for that division, plus Invite a captain", () => {
  const a = byText("a", /Gold Open: 0 of 4 registered teams are in/); assert(a && /grsh-tm-full-teams/.test(a.getAttribute("href")) && /div=gold_open/.test(a.getAttribute("href")), "href " + (a && a.getAttribute("href")));
  assert(document.querySelector('a[href*="grsh-tm-invite-captain"]'), "invite link");
});
t("health strip: import in plain words, email honest", () => {
  const h = document.querySelector('[aria-label="Import and email health"]'); assert(h, "no strip"); assert(/Imported automatically 3 hours ago/.test(h.textContent) && !/\(system\)/.test(body()), "import line: " + h.textContent);
  assert(/Email: not checked here/.test(h.textContent), "email should be unknown without a toolbar item"); assert(h.querySelector('a[href*="grsh-tm-settings"]'), "settings link");
});
t("readiness: not scored yet, short summary", () => {
  assert(/Not scored yet\./.test(document.getElementById("readiness").textContent) && /1 of 4 measures have data/.test(body()), "summary");
  assert(!document.querySelector('svg[role="img"]'), "gauge hidden until details are opened"); assert(/2 form entries in 16 days since registration opened · 120 players needed\./.test(body()), "pace fact");
});
t("tiles: six, no false comfort, each leads somewhere", () => {
  const tiles = [...document.querySelectorAll('[aria-label="Key numbers"] > *')]; assert(tiles.length === 6, "tile count " + tiles.length);
  assert(!/nobody owes|none to review/.test(body()), "false comfort"); assert(/Nothing to check until players are registered/.test(byText('[role="listitem"]', /Unpaid/).textContent), "unpaid explains");
  assert(/^—/.test(byText('[role="listitem"]', /Unpaid/).textContent.replace(/^Unpaid →?/, "")) || /—/.test(byText('[role="listitem"]', /Unpaid/).textContent), "dash value");
  assert(/f_pay=pending/.test(byText('[role="listitem"]', /Unpaid/).getAttribute("href")), "unpaid href"); assert(/grsh-tm-full-teams/.test(byText('[role="listitem"]', /Captain teams in/).getAttribute("href")), "captain href");
  assert(/0 of 8/.test(byText('[role="listitem"]', /Captain teams in/).textContent), "0 of 8"); assert(/of 2 total/.test(byText('[role="listitem"]', /New form entries/).textContent), "entries tile");
  assert(/^BUTTON$/.test(byText('[role="listitem"]', /New form entries/).tagName), "entries tile is a button that focuses Sync");
});
t("numbers use the sans face so 0 is not an O", () => { const v = byText('[role="listitem"] div', /^\d+$|^—$/); assert(v && /system-ui/.test(v.style.fontFamily) && !/Fraunces/.test(v.style.fontFamily), "font: " + (v && v.style.fontFamily)); });
t("key dates: timeline, upcoming first, past collapsed", () => {
  const k = document.getElementById("dates"); assert(k && /Registration closes/.test(k.textContent) && /Tournament/.test(k.textContent), "dates");
  assert(k.querySelector('[role="img"][aria-label^="Timeline"]'), "timeline"); const d = k.querySelector("details"); assert(d && !d.open && /Show 1 past date/.test(d.textContent), "past collapsed");
  assert(/Upcoming/.test(k.textContent), "status word"); assert(/to finish before the season moves on/.test(k.textContent) || /Nothing is waiting/.test(k.textContent), "next-date line");
  assert(/Next: Registration closes, in 39 days\./.test(k.textContent), "next line: " + k.textContent.slice(0, 200));
});
t("fill board: one row per division", () => {
  const rows = [...document.querySelectorAll('table tbody tr')]; assert(rows.length === 2, "rows " + rows.length); assert(/Gold Open/.test(rows[0].textContent) && /60 · 72/.test(rows[0].textContent) && /0 of 4/.test(rows[0].textContent), "row text: " + rows[0].textContent);
  assert(/60 short/.test(rows[0].textContent), "short");
});
t("captain teams and draft teams are named apart", () => { assert(/Captain teams in/.test(body()) && /Division details/.test(body()), "labels"); assert(!/Registered teams/.test(body()), "old label"); });
t("committee brief is counts only and copies", async () => { assert(/Counts only\. No names or emails\./.test(body()), "note"); });
await click(byText("button", /^Copy brief$/));
t("copy brief sends nothing, copies text", () => { assert(clipboardText && clipboardText.startsWith("Season 2027 status,"), "clipboard: " + clipboardText); assert(/Copied\. Nothing was sent\./.test(body()), "status"); assert(!calls.some((c) => c.method === "POST"), "no POST made"); });

console.log("dashboard smoke: details and division chips");
await click(byText("button", /^Show details$/));
t("details show gauge, bars and honest wording", () => {
  const svg = document.querySelector('svg[role="img"]'); assert(svg && /not scored yet: 1 of 4 measures have data/.test(svg.getAttribute("aria-label")), "gauge label");
  const bars = [...document.querySelectorAll('[role="progressbar"]')]; assert(bars.length === 4, "bars " + bars.length); assert(bars.filter((b) => b.getAttribute("aria-valuetext") === "Not measurable yet").length === 3, "3 not measurable");
  assert(/0 of 120 minimum · cap 144/.test(body()), "minimum and cap"); assert(!/\(30%\)/.test(body()), "weights moved out of the row"); assert(/Needs 2 measures with data; 1 so far/.test(body()), "needs line");
  assert(!/room for 144 more/.test(body()), "old wording"); assert(/Draft teams ready/.test(body()), "draft teams label");
});
await click(byText("button", /^Senior B$/));
t("division chip re-scopes and goes in the address bar", () => {
  assert(/div=senior_b/.test(window.location.search), "url: " + window.location.search); assert(byText("button", /^Senior B$/).getAttribute("aria-pressed") === "true", "pressed");
  assert(!/Gold Open: 0 of 4/.test(document.getElementById("next").textContent) && /Senior B: 0 of 4/.test(document.getElementById("next").textContent), "alert scoped"); assert(/2 form entries are waiting/.test(body()), "season-wide item stays");
  assert(/all divisions/.test(byText('[role="listitem"]', /New form entries/).textContent), "entries labelled all divisions"); assert(/Readiness covers all divisions/.test(body()), "readiness note");
});
await click(byText("button", /^All divisions$/));
t("All divisions clears the address", () => assert(!/div=/.test(window.location.search), "url " + window.location.search));

console.log("dashboard smoke: import result");
const rows = [{ id: 11, name: "Ann One", type: "primary", division: "gold_open", position: "center", status: "pending", time: "just now" }, { id: 12, name: "Bo Two", type: "primary", division: "gold_open", position: "winger", status: "paid", time: "just now" }];
await mount("sync-ok", { post: async () => { syncState = syncFx({ unsynced: 0, total_imported: 2, recent_imports: rows }); return { ok: true, status: 200, json: async () => ({ success: true, imported: 2, skipped: 0, errors: [] }) }; } });
await click(document.getElementById("sync-primary"));
t("result strip names who was added and where to review", () => {
  const s = document.querySelector('[role="status"]'); assert(s && /2 registrations added\./.test(s.textContent) && /Added: Ann One, Bo Two/.test(s.textContent), "strip: " + (s && s.textContent)); assert(s.querySelector('a[href*="grsh-tm-players"]'), "review link");
  assert(!/Sync 2 entries now/.test(body()), "primary action moved on"); assert(/all 2 imported/.test(body()), "tile updated");
});
await click(byText("button", /^Dismiss$/));
t("dismiss removes the strip", () => assert(!byText("div", /registrations added/), "still there"));

await mount("sync-skip", { post: async () => ({ ok: true, status: 200, json: async () => ({ success: true, imported: 0, skipped: 2, errors: [{ entry_id: 5, errors: ["Division not recognised"] }, { entry_id: 6, errors: ["Duplicate email"] }] }) }) });
await click(document.getElementById("sync-primary"));
t("skipped entries show the reasons", () => {
  const s = document.querySelector('[role="status"]'); assert(/0 registrations added · 2 skipped\./.test(s.textContent), "headline: " + s.textContent); assert(/Entry 5: Division not recognised/.test(s.textContent) && /Entry 6: Duplicate email/.test(s.textContent), "reasons");
  assert(/stay under “New form entries”/.test(s.textContent), "stays waiting"); assert(!s.querySelector('a[href*="grsh-tm-players"]'), "no review link when nothing added");
});

await mount("sync-fail", { post: async () => ({ ok: false, status: 500, json: async () => ({ error: "WPForms is not active" }) }) });
await click(document.getElementById("sync-primary"));
t("failed import is loud and offers Retry", () => { const s = document.querySelector('[role="status"]'); assert(/Import did not run: WPForms is not active/.test(s.textContent) && byText("button", /^Retry$/), "strip: " + s.textContent); });

console.log("dashboard smoke: players are registered");
await mount("live", { dash: liveDash(), sync: syncFx({ total_entries: 40, unsynced: 0, total_imported: 40 }) });
t("scored, with the gauge open and weights out of the rows", () => {
  assert(document.querySelector('svg[role="img"]') && /Readiness \d+ out of 100/.test(document.querySelector('svg[role="img"]').getAttribute("aria-label")), "gauge label"); assert(!byText("button", /^Show details$/), "no collapse once there is data");
  assert(/40 of 120 minimum · cap 144/.test(body()), "registration line"); assert(/1 of 4 draft teams have enough players and a goalie/.test(body()), "draft teams line");
});
t("real zero is allowed once players exist", () => { assert(/payment still pending/.test(byText('[role="listitem"]', /Unpaid/).textContent) && /5/.test(byText('[role="listitem"]', /Unpaid/).textContent), "unpaid 5"); assert(/need a committee decision/.test(body()), "flag text"); });
t("nothing waiting: next step is a link, and says where", () => {
  const sec = document.getElementById("next"); const go = sec.querySelector("a"); assert(go, "no link"); assert(!/Go there/.test(sec.textContent), "vague label");
});
t("no stale 'Sync' primary and brief has real counts", () => { assert(!document.getElementById("sync-primary"), "sync primary should be gone"); assert(/Registered players: 40 of 120 minimum \(cap 144\)/.test(byText("pre", /status/).textContent), "brief"); });
t("past dates collapsed and fill board shows on track or short", () => { assert(/Show 1 past date/.test(document.getElementById("dates").textContent), "past"); assert(/35 short|On track|short/.test(document.querySelector("table").textContent), "board"); });

console.log("dashboard smoke: toolbar and date editor");
await mount("toolbar");
document.body.insertAdjacentHTML("afterbegin", '<div id="wpadminbar"><ul><li id="wp-admin-bar-wp-mail-smtp-menu"><a class="ab-item" href="#">WP Mail SMTP <div class="x">1</div></a></li></ul></div>');
await act(async () => { window.dispatchEvent(new dom.window.Event("focus")); }); await flush();
t("WP Mail SMTP warning count shows in the strip", () => { const h = document.querySelector('[aria-label="Import and email health"]'); assert(/WP Mail SMTP is showing 1 warning\. Open it before you publish rosters\./.test(h.textContent), "strip: " + h.textContent); });
await click(byText("button", /^Change tournament date$/));
await act(async () => { const inp = document.querySelector('input[type="date"]'); const set = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value").set; set.call(inp, iso(150)); inp.dispatchEvent(new dom.window.Event("input", { bubbles: true })); });
await flush();
t("date change says what moves and what does not", () => { assert(/countdown changes from 141 days to 150 days\. Registration and draft dates come from Settings and do not move\./.test(body()), "note: " + document.getElementById("dates").textContent.slice(0, 300)); });

console.log("dashboard smoke: load failure");
await mount("dash-error");
t("failure is shown and tiles do not pretend zero", () => { assert(/The dashboard could not load: Database said no/.test(body()) && byText("button", /^Retry$/), "alert"); assert(/could not load/.test(byText('[role="listitem"]', /Registered players/).textContent), "tile"); assert(!/Not scored yet/.test(body()), "no invented summary"); });

console.log("dashboard smoke: health");
t("no runtime errors or React warnings in any scenario", () => assert(errors.length === 0, errors.slice(0, 3).join("\n")));

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
