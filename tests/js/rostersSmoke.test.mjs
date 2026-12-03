// Mounts the real Rosters page in jsdom with fixture data (fetch is stubbed) and clicks through the main paths.
// Catches what a webpack build cannot: undefined variables, bad JSX, crashes on first render.
import { JSDOM } from "jsdom";
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const out = path.join(here, ".build", "rosters.smoke.bundle.mjs");

await build({
  stdin: { contents: `export { default } from "./src/pages/Rosters.jsx"; import * as React from "react"; export { React }; export { createRoot } from "react-dom/client";`, resolveDir: root, loader: "jsx" },
  outfile: out, bundle: true, format: "esm", platform: "node", jsx: "automatic",
  loader: { ".js": "jsx" }, define: { "process.env.NODE_ENV": '"development"' },
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: "silent",
});

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: "http://localhost/wp-admin/admin.php?page=grsh-tm-rosters", pretendToBeVisual: true });
const g = globalThis;
g.window = dom.window; g.document = dom.window.document;
Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
for (const k of ["HTMLElement", "Node", "Event", "KeyboardEvent", "MouseEvent", "getComputedStyle", "localStorage", "requestAnimationFrame", "cancelAnimationFrame"]) {
  try { g[k] = dom.window[k]; } catch { /* read-only in newer Node */ }
}
g.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.matchMedia = dom.window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
dom.window.scrollTo = () => {};

// ── fixtures ────────────────────────────────────────────────────────────────
const P = (id, first, last, pos, tier, years, pay = "paid") => ({ id, first_name: first, last_name: last, position: pos, is_goalie: pos === "goaltender", skill_tier_reported: tier, skill_tier_assigned: null, years_experience: years, payment_status: pay, sandbagging_flag: false, returning_seasons: [], age: 45 });
const teamsFx = () => [
  { id: 1, name: "Team A", colour: "#c0392b", locked: false, draft_order: null, captain_player_id: null, players: [P(1, "Ann", "One", "center", "A2", 10), P(2, "Bo", "Two", "defenseman", "B1", 8), P(3, "Cy", "Three", "goaltender", "B2", 6), P(4, "Di", "Four", "winger", "B3", 5)] },
  { id: 2, name: "Team B", colour: "#2980b9", locked: false, draft_order: null, captain_player_id: null, players: [P(5, "Ed", "Five", "winger", "R2", 2), P(6, "Flo", "Six", "defenseman", "R3", 1), P(7, "Gus", "Seven", "center", "R1", 0, "pending"), P(8, "Hal", "Eight", "goaltender", "R3", 1)] },
];
const poolFx = () => [P(9, "Ira", "Nine", "center", "A1", 12), P(10, "Jo", "Ten", "winger", "C1", 4, "pending"), P(11, "Kai", "Eleven", "goaltender", "B3", 7), P(12, "Lu", "Twelve", "defenseman", "R2", 3)];
const divisions = [
  { key: "45a", label: "45A", format: "both", teams: 2, assigned: 8, total: 12, pct: 67 },
  { key: "gold", label: "Gold Open", format: "teams", teams: 0, assigned: 0, total: 0, pct: 0 },
  { key: "sb", label: "Senior B", format: "both", teams: 0, assigned: 0, total: 0, pct: 0 },
  { key: "rv", label: "Review Div", format: "both", teams: 2, assigned: 8, total: 8, pct: 100 },
];
const base = (over = {}) => ({
  season_id: 1, divisions, division: "45a", division_label: "45A",
  config: { min_roster: 4, max_roster: 6, goalie_min: 1, goalie_max: 2, planned_teams: 2 }, max_player_score: 32,
  parity: { rebalance_low: 60, review_low: 65, review_high: 80, rebalance_high: 85 }, draft_status: "idle",
  teams: teamsFx(), pool: poolFx(), pins: [], locks: [], plans: [], stage: "draft",
  gate: [{ key: "locked", level: "fail", text: "Lock every team before publishing (2 still open)" }, { key: "parity", level: "warn", text: "Balance outside the target band: Team A (review)" }, { key: "pool", level: "warn", text: "4 players not on a team yet" }, { key: "min", level: "ok", text: "Team sizes are fine" }],
  review: { active: false, url: "", approvals: {}, stale: {}, moves_since_approval: 0, comments: [] },
  changes_since_publish: 0, published: { at: null, url: "", result: [] }, ...over,
});
const plans = [
  { id: "aaa111", name: "Plan one", created_at: "Dec 1", by: "Lorenzo", count: 8, assign: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 2, 6: 2, 7: 2, 8: 2 } },
  { id: "bbb222", name: "Plan two", created_at: "Dec 2", by: "Lorenzo", count: 8, assign: { 1: 1, 2: 2, 3: 1, 4: 2, 5: 1, 6: 2, 7: 1, 8: 2 } },
];
const payloads = {
  "45a": () => base({ plans }),
  sb: () => base({ division: "sb", division_label: "Senior B", teams: [], pool: [], gate: [{ key: "teams", level: "fail", text: "No teams yet — add teams for this division." }] }),
  rv: () => base({ division: "rv", division_label: "Review Div", stage: "locked", pool: [], teams: teamsFx().map((t) => ({ ...t, locked: true })),
    gate: [{ key: "locked", level: "ok", text: "All teams locked" }, { key: "review", level: "warn", text: "Committee approvals: 1 of 2 teams" }],
    review: { active: true, url: "http://localhost/?grsh_roster_review=abc", approvals: { 1: ["Ann"] }, stale: { 2: ["Bo"] }, moves_since_approval: 2, comments: [] } }),
};

const calls = [];
let failNextPatch = false;
const stub = async (url, opts = {}) => {
  const method = (opts.method || "GET").toUpperCase(), u = String(url);
  calls.push({ method, url: u });
  const div = (u.match(/division=([^&]+)/) || [])[1] || "45a";
  const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
  if (method === "PATCH" && failNextPatch) { failNextPatch = false; return json(500, { error: "Server said no" }); }
  if (u.includes("/rosters/publish-preview")) return json(200, { dry_run: true, will_send: 2, will_skip: 0, recipients: [{ name: "Ann One", team: "Team A", to: "a***@x.com" }, { name: "Ed Five", team: "Team B", to: "e***@x.com" }], skipped: [], sample_subject: "s", sample_body: "b" });
  if (u.includes("/rosters/publish") && method === "POST") return json(200, { ...payloads.rv(), publish_result: { sent: 2, failed: 0, skipped: 0 } });
  const mk = payloads[div] || payloads["45a"];
  return json(200, mk());
};
g.fetch = stub; dom.window.fetch = stub;

const errors = [];
const origErr = console.error;
console.error = (...a) => { errors.push(a.map(String).join(" ")); };

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log("FAIL", name, "\n ", e.message); } };
const assert = (c, m) => { if (!c) throw new Error(m); };

const mod = await import(pathToFileURL(out).href);
const Rosters = mod.default, React = mod.React, createRoot = mod.createRoot;
const act = React.act || React.unstable_act;
const host = document.getElementById("root");
const root_ = createRoot(host);
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 30)); }); };
const click = async (el) => { await act(async () => { el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); }); await flush(); };
const key = async (k, el = window) => { await act(async () => { el.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true })); }); };
const byText = (sel, re) => [...document.querySelectorAll(sel)].find((e) => re.test(e.textContent));
const allByText = (sel, re) => [...document.querySelectorAll(sel)].filter((e) => re.test(e.textContent));
const setVal = async (el, v) => { const set = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value").set; await act(async () => { set.call(el, v); el.dispatchEvent(new dom.window.Event("input", { bubbles: true })); }); };
const body = () => document.body.textContent;

let crashed = null;
try { await act(async () => { root_.render(React.createElement(Rosters)); }); await flush(); } catch (e) { crashed = e; }

console.log("rosters smoke: populated draft board");
t("renders without throwing", () => { if (crashed) throw crashed; });
t("title and teams", () => { assert(/Rosters/.test(body()), "no title"); assert(/Team A/.test(body()) && /Team B/.test(body()), "no teams"); });
t("team-only division with nothing to draft is hidden, with a pointer", () => {
  assert(allByText('[role="tab"]', /Gold Open/).length === 0, "Gold Open tab still shown");
  assert(/Not shown: Gold Open/.test(body()) && /Full Team Rosters/.test(body()), "no pointer");
});
t("tabs: roving tabindex and a divisions label", () => {
  const tabs = [...document.querySelectorAll('[role="tablist"][aria-label="Divisions"] [role="tab"]')];
  assert(tabs.length === 3, `expected 3 tabs, got ${tabs.length}`);
  assert(tabs.filter((x) => x.getAttribute("tabindex") === "0").length === 1, "exactly one tab should be tabbable");
});
t("stepper marks the current step", () => assert(document.querySelector('[aria-current="step"]') && /Draft/.test(document.querySelector('[aria-current="step"]').textContent), "no aria-current"));
t("readiness meter shows green checks", () => { const p = document.querySelector('[role="progressbar"]'); assert(p && p.getAttribute("aria-valuenow") === "1" && p.getAttribute("aria-valuemax") === "4", "bad meter"); });
t("draft-stage blockers are a calm to-do list, not a red alarm", () => {
  assert(/To do before you can publish \(1\)/.test(body()), "no calm heading");
  assert(!/to fix before you can publish/.test(body()), "red wording still shown at draft");
});
t("supply check", () => assert(/Supply check:/.test(body()) && /enough to fill them/.test(body()), "no supply line"));
t("spread is a number and teams-by-band is shown", () => { assert(/Spread\s*\d+\.\d\s*pts/.test(body()), "no numeric spread"); assert(/\d of 2 balanced/.test(body()), "no band count"); });
t("team codes and unpaid count", () => { assert(/T1/.test(body()) && /T2/.test(body()), "no codes"); assert(/1 unpaid/.test(body()), "no unpaid count on Team B"); });
t("one Print cards and one Reveal mode button, no combined 'Print / Reveal'", () => {
  assert(byText("button", /^Print cards$/) && byText("button", /^Reveal mode$/), "missing");
  assert(!/Print \/ Reveal/.test(body()), "old combined button still there");
});
t("Auto-balance is enabled when teams exist", () => assert(byText("button", /^Auto-balance/).getAttribute("aria-disabled") === "false", "should be enabled"));
t("player rows are keyboard buttons with a full label", () => {
  const r = document.querySelector('[role="button"][aria-label*="Ten"]') || document.querySelector('[role="button"][aria-label*="payment not paid"]');
  assert(r && r.getAttribute("tabindex") === "0", "row not focusable");
  assert(/payment not paid/.test(document.querySelector('[role="button"][aria-label*="payment not paid"]').getAttribute("aria-label")), "label lacks payment state");
});
t("unpaid shows a $ chip, not just a colour dot", () => assert(document.querySelector('[role="img"][aria-label^="Payment"]'), "no payment chip"));

console.log("rosters smoke: filters");
const goal = byText('[role="group"][aria-label="Filter the pool"] button', /^Goalies/);
await click(goal);
t("goalie chip toggles and the count line appears", () => { assert(goal.getAttribute("aria-pressed") === "true", "not pressed"); assert(/Showing 1 of 4 in the pool/.test(body()), "no count line"); });
const unp = byText('[role="group"][aria-label="Filter the pool"] button', /^Unpaid/);
await click(unp);
t("filters combine (goalies AND unpaid -> none)", () => assert(/No one matches that filter/.test(body()), "should be empty"));
await click(byText("button", /^Clear filters$/));
t("clear filters restores the pool", () => assert(!/Showing \d of/.test(body()) && /Nine/.test(body()), "filters not cleared"));
await key("/");
t("'/' focuses the search box", () => assert(document.activeElement && /Search players/.test(document.activeElement.getAttribute("aria-label") || ""), "search not focused"));

console.log("rosters smoke: fairness lens");
const nine = document.querySelector('[role="button"][aria-label*="Nine"]');
await act(async () => { const ev = new dom.window.Event("dragstart", { bubbles: true }); ev.dataTransfer = { setData() {}, effectAllowed: "" }; nine.dispatchEvent(ev); });
t("dragging a strong player marks the weaker team 'Best fit' with a spread preview", () => { assert(/Best fit/.test(body()), "no best fit"); assert(/Spread \d+\.\d → \d+\.\d/.test(body()), "no spread preview"); });
await act(async () => { nine.dispatchEvent(new dom.window.Event("dragend", { bubbles: true })); });
t("preview goes away when the drag ends", () => assert(!/Best fit/.test(body()), "still showing"));

console.log("rosters smoke: auto-balance, plans, keyboard");
await click(byText("button", /^Auto-balance/));
t("auto-balance rows explain themselves", () => { const d = document.querySelector('[role="dialog"][aria-label="Auto-balance"]'); assert(d, "no dialog"); assert(/Why:/.test(d.textContent), "no 'Why:' lines"); });
await key("Escape");
await click(byText("button", /^Plans/));
t("plans list shows each plan's spread", () => { const d = document.querySelector('[role="dialog"]'); assert(d && /Plan one/.test(d.textContent) && /spread\s*\d+\.\d/.test(d.textContent), "no per-plan spread"); assert(/Most even/.test(d.textContent), "no 'Most even' badge"); });
await key("Escape");
await act(async () => { document.querySelector('[role="button"][aria-label*="Nine"]').dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
t("Enter on a player opens the details panel (non-drag way to move them)", () => assert(document.querySelector('[role="complementary"][aria-label="Player details"]') && /MOVE TO/.test(body()), "no details panel"));
await key("Escape");
t("Escape closes the details panel", () => assert(!document.querySelector('[role="complementary"][aria-label="Player details"]'), "still open"));

console.log("rosters smoke: a failed save is not silent");
failNextPatch = true;
await click(byText("button", /^Lock$/));
t("persistent 'did not save' banner", () => { const a = document.querySelector('[role="alert"]'); assert(a && /did not save/.test(a.textContent) && /Server said no/.test(a.textContent), "no banner"); });
await click(byText("button", /^Dismiss$/));
t("banner can be dismissed", () => assert(!document.querySelector('[role="alert"]'), "still there"));

console.log("rosters smoke: empty division");
await click(byText('[role="tab"]', /Senior B/));
t("empty state wording is honest", () => {
  assert(/No teams in Senior B yet/.test(body()), "no empty state");
  assert(!/Everyone is on a team/.test(body()), "false 'Everyone is on a team' message");
  assert(/No players are registered in Senior B yet/.test(body()), "no 'nobody registered' message");
});
t("exactly one primary create button; no duplicate 'Add teams' in the banner", () => {
  assert(allByText("button", /^Create 2 teams$/).length === 1, "expected one Create button");
  assert(!byText("button", /^Add teams$/), "banner still has Add teams");
  assert(byText("button", /or add one team by name/), "no quiet add-one link");
});
t("spread shows a dash, not 0.0, until teams have players", () => assert(/Spread\s*–/.test(body()) && !/Spread\s*0\.0/.test(body()), "spread should be a dash"));
t("disabled tools say why, visibly", () => {
  const ab = byText("button", /^Auto-balance/);
  assert(ab.getAttribute("aria-disabled") === "true", "not aria-disabled");
  assert(/unlock once this division has teams/.test(body()), "no visible reason");
});
await click(byText("button", /^Auto-balance/));
t("pressing a disabled tool explains instead of doing nothing", () => assert(/Add a team first/.test(body()), "no explanation toast"));
t("supply line is informational when nobody has registered", () => assert(/No players are registered in this division yet\./.test(document.querySelector('[role="note"]')?.textContent || body()), "no supply info"));

console.log("rosters smoke: committee sign-off + typed publish");
await click(byText('[role="tab"]', /Review Div/));
await click(byText('[role="group"][aria-label="Roster stages"] button', /Locked/));
t("approvals given before a change are shown as out of date", () => {
  const d = document.querySelector('[role="dialog"][aria-label="Review & publish"]');
  assert(d, "no publish dialog");
  assert(/2 roster changes since the latest approval/.test(d.textContent), "no change banner");
  assert(/approved by Ann/.test(d.textContent) && /out of date: Bo/.test(d.textContent), "approval rows wrong");
});
await click(byText("button", /^Preview emails$/));
t("dry run groups recipients by team and says nothing is sent", () => { const d = document.querySelector('[role="dialog"]'); assert(/Show recipients by team/.test(d.textContent) && /separate from Constant Contact/.test(d.textContent), "dry run wording"); });
const before = calls.filter((c) => c.method === "POST" && /\/rosters\/publish$/.test(c.url)).length;
await click(byText("button", /^Publish & email players$/));
t("publishing needs a typed PUBLISH, and nothing is sent yet", () => {
  const d = document.querySelector('[role="dialog"]');
  assert(/Type PUBLISH to confirm|Type\s*PUBLISH/.test(d.textContent), "no typed confirmation");
  assert(byText("button", /^Publish & email$/).disabled === true, "confirm should be disabled");
  assert(calls.filter((c) => c.method === "POST" && /\/rosters\/publish$/.test(c.url)).length === before, "publish was sent without confirmation");
});
await setVal(document.querySelector('input[aria-label="Type PUBLISH to confirm"]'), "publish");
await click(byText("button", /^Publish & email$/));
t("typing PUBLISH (any case) sends it once", () => assert(calls.filter((c) => c.method === "POST" && /\/rosters\/publish$/.test(c.url)).length === before + 1, "publish not sent exactly once"));

console.log("rosters smoke: health");
t("no runtime errors logged", () => assert(errors.filter((e) => !/not wrapped in act|Warning: An update/.test(e)).length === 0, errors.slice(0, 3).join(" | ")));
console.error = origErr;
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
