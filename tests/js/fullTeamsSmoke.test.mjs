// Mounts the real Captain Teams page (src/pages/FullTeamRosters.jsx) in jsdom with fixture data and a stubbed fetch.
// Catches what a webpack build cannot: undefined variables, bad JSX, crashes on first render.
import { JSDOM } from "jsdom";
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const out = path.join(here, ".build", "fullteams.smoke.bundle.mjs");

await build({
  stdin: { contents: `export { default } from "./src/pages/FullTeamRosters.jsx"; import * as React from "react"; export { React }; export { createRoot } from "react-dom/client";`, resolveDir: root, loader: "jsx" },
  outfile: out, bundle: true, format: "esm", platform: "node", jsx: "automatic",
  loader: { ".js": "jsx" }, define: { "process.env.NODE_ENV": '"development"' },
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: "silent",
});

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: "http://localhost/wp-admin/admin.php?page=grsh-tm-full-teams", pretendToBeVisual: true });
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

// ── fixtures ────────────────────────────────────────────────────────────────
const L = (o) => ({ id: 1, name: "Kings", division: "45a", division_label: "45A", captain_name: "Kev Weeks", captain_email: "kev@example.com",
  player_count: 9, min_players: 8, max_players: 12, goalie_count: 1, parity_score: 72, parity_action: "balanced", draft_locked: false, review_status: "",
  waivers_signed: 9, waivers_total: 9, payment: { key: "deposit", label: "Deposit paid" }, looks_test: false, test_flags: [], duplicates: [],
  created_at: "2026-11-01 10:00:00", updated_at: "2026-11-02 10:00:00", cleanup: { can_manage: true, removal: { bulk_allowed: true, reasons: [] } }, ...o });
const teamsFx = () => [
  L({ id: 1, name: "Kings", player_count: 5, goalie_count: 0, payment: { key: "none", label: "No deposit" }, waivers_signed: 3, waivers_total: 5 }),
  L({ id: 2, name: "Aces", division: "50a", division_label: "50A", captain_name: "Pat Roe", captain_email: "pat@example.com", draft_locked: true, review_status: "approved" }),
  L({ id: 3, name: "Test Team", division: "50a", division_label: "50A", captain_name: "Lorenzo", captain_email: "lorenzo+t@example.com", looks_test: true, test_flags: ["test_name"], player_count: 0, goalie_count: 0, waivers_total: 0, waivers_signed: 0, payment: { key: "none", label: "No deposit" } }),
];
const P = (rid, first, last, email, pos = "center") => ({ roster_id: rid, player_id: rid, first_name: first, last_name: last, email, position: pos, skill_tier_reported: "B1", years_experience: 5, age: 45, jersey_number: null, is_captain: false, added_by: "Kev" });
const detailFx = {
  1: () => ({ id: 1, name: "Kings", division_label: "45A", captain_name: "Kev Weeks", player_count: players[1].length, goalie_count: 0, min_players: 8, max_players: 12, skill_score: 20, parity_score: 72, parity_action: "balanced", draft_locked: false, review: { label: "Not submitted", status: "" }, players: players[1], updated_at: "2026-11-02 10:00:00" }),
  2: () => ({ id: 2, name: "Aces", division_label: "50A", captain_name: "Pat Roe", player_count: players[2].length, goalie_count: 1, min_players: 8, max_players: 12, skill_score: 21, parity_score: 70, parity_action: "balanced", draft_locked: true, review: { label: "Approved", status: "approved" }, players: players[2], updated_at: "2026-11-02 10:00:00" }),
  3: () => ({ id: 3, name: "Test Team", division_label: "50A", captain_name: "Lorenzo", player_count: 0, goalie_count: 0, min_players: 8, max_players: 12, skill_score: null, parity_score: null, parity_action: "balanced", draft_locked: false, review: { label: "", status: "" }, players: [], updated_at: null }),
};
let players;
const resetPlayers = () => { players = { 1: [P(11, "Ann", "One", "ann@x.com"), P(12, "Bo", "Two", "bo@x.com")], 2: [P(21, "Ann", "One", "Ann@x.com"), P(22, "Cy", "Three", "cy@x.com", "goaltender")] }; };
resetPlayers();
const removedFx = [{ audit_id: 9, team_id: 99, name: "Old Team", division: "45a", players: 0, removed_by: "Lorenzo", removed_at: "2026-12-01 10:00:00", can_restore: true, notes: "" }];
const overviewFx = { balance: { rows: [{ key: "45a", label: "45A", format: "teams", expected: 3, actual: 0 }, { key: "60", label: "60", format: "draft", expected: null, actual: 0 }] } };

let scenario = "populated";
const calls = [];
const stub = async (url, opts = {}) => {
  const method = (opts.method || "GET").toUpperCase(), u = String(url).replace(/^\/api/, "");
  calls.push({ method, u, body: opts.body });
  const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
  if (u === "/admin/full-teams") return scenario === "error" ? json(500, { error: "Database said no" }) : json(200, scenario === "empty" ? [] : teamsFx());
  if (u === "/admin/full-teams/removed") return json(200, removedFx);
  if (u === "/captain-sync/overview") return json(200, overviewFx);
  let m = u.match(/^\/admin\/full-teams\/(\d+)\/players\/(\d+)$/);
  if (m && method === "DELETE") { players[m[1]] = players[m[1]].filter((p) => p.roster_id !== Number(m[2])); return json(200, detailFx[m[1]]()); }
  m = u.match(/^\/admin\/full-teams\/(\d+)\/players$/);
  if (m && method === "POST") { const b = JSON.parse(opts.body); players[m[1]].push(P(99, b.first_name, b.last_name, b.email)); return json(200, detailFx[m[1]]()); }
  m = u.match(/^\/admin\/full-teams\/(\d+)$/);
  if (m) return json(200, detailFx[m[1]]());
  return json(404, { error: "unstubbed " + u });
};
g.fetch = stub; dom.window.fetch = stub;

const errors = [];
const origErr = console.error;
console.error = (...a) => { errors.push(a.map(String).join(" ")); };

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log("FAIL", name, "\n ", e.message); } };
const assert = (c, m) => { if (!c) throw new Error(m); };

const mod = await import(pathToFileURL(out).href);
const Page = mod.default, React = mod.React, createRoot = mod.createRoot;
const act = React.act || React.unstable_act;
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 30)); }); };
const click = async (el) => { await act(async () => { el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); }); await flush(); };
const key = async (k, el = window) => { await act(async () => { el.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true })); }); };
const byText = (sel, re) => [...document.querySelectorAll(sel)].find((e) => re.test(e.textContent));
const body = () => document.body.textContent;
let root_ = null;
const mount = async (name) => {
  scenario = name; resetPlayers();
  if (root_) { await act(async () => { root_.unmount(); }); }
  document.body.innerHTML = '<div id="root"></div>';
  window.history.replaceState(null, "", "/wp-admin/admin.php?page=grsh-tm-full-teams");
  root_ = createRoot(document.getElementById("root"));
  await act(async () => { root_.render(React.createElement(Page)); });
  await flush();
};

console.log("full teams smoke: populated list");
let crashed = null;
try { await mount("populated"); } catch (e) { crashed = e; }
t("renders without throwing", () => { if (crashed) throw crashed; });
t("title is Captain Teams and a plain-language subtitle replaces the jargon", () => {
  assert(document.querySelector("h1").textContent === "Captain Teams", "title");
  assert(/Teams a captain signed up as a group/.test(body()) && !/pre-formed/.test(body()), "subtitle");
});
t("related links row", () => { for (const p of ["grsh-tm-invite-captain", "grsh-captain-sync", "grsh-tm-rosters"]) assert(document.querySelector(`a[href="admin.php?page=${p}"]`), p); });
t("summary strip", () => { const l = document.querySelector('[role="list"][aria-label="Totals"]'); assert(l && /Teams/.test(l.textContent) && /Short of players/.test(l.textContent) && /No goalie/.test(l.textContent), "no strip"); });
t("checked time and Refresh", () => assert(/checked \d/.test(body()) && byText("button", /^Refresh$/), "no freshness line"));
t("roster size reads '5 of 12' and says how many are missing", () => { assert(/5 of 12/.test(body()), "5 of 12"); assert(/needs 3 more \(min 8\)/.test(body()), "needs 3 more"); });
t("readiness column", () => assert(/of 5/.test(body()), "no readiness"));
t("status chips carry an icon and the word", () => assert(/○\s*Not submitted/.test(body()) && /✓\s*Approved/.test(body()), "icon + text"));
t("division chips with counts", () => { const g2 = document.querySelector('[role="group"][aria-label="Division"]'); assert(g2 && /45A\s*1/.test(g2.textContent) && /50A\s*2/.test(g2.textContent), "chips"); });
t("needs-attention chips only show reasons that exist", () => { const g2 = document.querySelector('[role="group"][aria-label="Needs attention"]'); assert(g2 && /No goalie/.test(g2.textContent) && /Waivers missing/.test(g2.textContent), "chips"); });
t("removed section is muted, named, and summarised", () => { assert(/Removed teams \(1\)/.test(body()) && /1 team was removed\. Last removal 2026-12-01 by Lorenzo/.test(body()), "removed summary"); });

console.log("full teams smoke: filters");
const noGoalie = byText('[role="group"][aria-label="Needs attention"] button', /No goalie/);
await click(noGoalie);
t("attention filter narrows the list and is pressed", () => { assert(noGoalie.getAttribute("aria-pressed") === "true", "not pressed"); assert(/Kings/.test(body()) && !/Aces/.test(document.querySelector("[style*='overflow-x']").textContent), "Aces still shown"); });
t("filter is kept in the address bar", () => assert(/need=no_goalie/.test(window.location.search) && /page=grsh-tm-full-teams/.test(window.location.search), window.location.search));
await click(byText("button", /^Clear filters$/));
t("clear filters restores everything and cleans the URL", () => { assert(/Aces/.test(body()), "Aces back"); assert(!/need=/.test(window.location.search), "URL not cleaned"); });
await key("/");
t("'/' focuses search", () => assert(document.activeElement && /Search teams/.test(document.activeElement.getAttribute("aria-label") || ""), "not focused"));

console.log("full teams smoke: checks and lists");
await click(byText("button", /Check for players on two teams/));
t("overlap check finds the player on two teams, with the email masked", () => { assert(/Ann One/.test(body()) && /a\*\*\*@x\.com/.test(body()) && /Kings and Aces/.test(body()), "no overlap row"); assert(!/ann@x\.com/i.test(body()), "raw email shown"); });
await click(byText("button", /Captains who have not submitted/));
t("chase list says nothing is sent and leaves out test teams", () => { assert(/Nothing is sent from here/.test(body()), "no promise"); assert(/Kev Weeks/.test(body()) && !/Lorenzo, Test Team/.test(body()), "wrong rows"); });
await click(byText("button", /^Copy list/));
t("copy puts a tab-separated list on the clipboard and says nothing was sent", () => { assert(/Kev Weeks\tkev@example\.com\tKings/.test(clipboardText || ""), "clipboard: " + clipboardText); assert(/Nothing was sent/.test(body()), "no notice"); });
await click(byText("button", /Removed teams \(1\)/));
t("removed panel opens with who, when and Restore", () => { assert(/Old Team/.test(body()) && /removed by Lorenzo/.test(body()) && byText("button", /^Restore$/), "removed rows"); });

console.log("full teams smoke: team detail");
await click(document.querySelector('[role="button"]'));
t("detail shows a readiness card with the reasons", () => { const c = document.querySelector('[aria-label="Ready for scheduling"]'); assert(c && /more player/.test(c.textContent) && /No goalie yet/.test(c.textContent), "readiness card"); });
await click(document.querySelector('button[aria-label^="Remove Ann One"]'));
t("removing a player is one click with an Undo bar", () => { assert(/Removed Ann One\./.test(body()) && byText("button", /^Undo$/), "no undo"); assert(!document.querySelector('button[aria-label^="Remove Ann One"]'), "still listed"); });
await click(byText("button", /^Undo$/));
t("Undo puts the same player back with the same email", () => {
  const post = calls.filter((c) => c.method === "POST" && /\/players$/.test(c.u)).pop();
  assert(post && JSON.parse(post.body).email === "ann@x.com" && JSON.parse(post.body).first_name === "Ann", "re-add payload");
  assert(document.querySelector('button[aria-label^="Remove Ann One"]'), "Ann not back");
});

console.log("full teams smoke: approval buttons");
await click(byText("button", /Back to all teams/));
const aces = [...document.querySelectorAll('[role="button"]')].find((e) => /Aces/.test(e.textContent));
await click(aces);
t("one filled primary action in review controls", () => {
  const approve = byText("button", /^Approve$/), under = byText("button", /^Mark under review$/);
  assert(approve && under, "buttons");
  assert(approve.style.background !== under.style.background, "Approve and the others should differ in weight");
});

console.log("full teams smoke: empty division season");
await mount("empty");
t("empty state explains and offers one next step", () => {
  assert(/No captain teams yet/.test(body()), "heading");
  assert(!/No full-team registrations yet/.test(body()), "old wording");
  const a = [...document.querySelectorAll('a[href="admin.php?page=grsh-tm-invite-captain"]')].find((x) => /^Invite a captain$/.test(x.textContent));
  assert(a, "primary link");
});
t("empty state shows what Settings expects, from Captain Sync", () => assert(/45A: 0 of 3 teams registered \(3 to go\)/.test(body()) && !/\b60:/.test(body()), "expected rows"));
t("zero teams plus removed teams is explained", () => assert(/1 team was removed earlier this season/.test(body()), "removed hint"));
t("no list chrome in the empty state", () => assert(!document.querySelector('[aria-label="Search teams (press / to focus)"]'), "toolbar shown"));

console.log("full teams smoke: load failure");
await mount("error");
t("a failed load is not shown as 'no teams'", () => {
  const a = document.querySelector('[role="alert"]');
  assert(a && /did not load: Database said no/.test(a.textContent) && /not the same as having no teams/.test(a.textContent), "alert");
  assert(byText("button", /^Retry$/), "retry");
  assert(!/No captain teams yet/.test(body()), "empty state shown on error");
});

console.log("full teams smoke: health");
t("no runtime errors logged", () => assert(errors.filter((e) => !/not wrapped in act|Warning: An update/.test(e)).length === 0, errors.slice(0, 3).join(" | ")));
console.error = origErr;
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
