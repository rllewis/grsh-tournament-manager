import * as E from "./.build/fullTeamsEngine.mjs";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("  FAIL:", m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);

const T = (o) => ({ id: 1, name: "Kings", division: "45a", division_label: "45A", captain_name: "Kev Weeks", captain_email: "kev@example.com",
  player_count: 9, min_players: 8, max_players: 12, goalie_count: 1, draft_locked: false, review_status: "", looks_test: false,
  waivers_signed: 9, waivers_total: 9, payment: { key: "deposit", label: "Deposit paid" }, duplicates: [], ...o });

console.log("attentionOf / counts");
eq(E.attentionOf(T({})), [], "a healthy team needs nothing");
eq(E.attentionOf(T({ player_count: 5 })), ["short"], "under minimum");
eq(E.attentionOf(T({ goalie_count: 0 })), ["no_goalie"], "no goalie");
eq(E.attentionOf(T({ waivers_signed: 7 })), ["waivers"], "waivers missing");
eq(E.attentionOf(T({ payment: { key: "none" } })), ["no_deposit"], "no deposit");
eq(E.attentionOf(T({ player_count: 0, goalie_count: 0, waivers_total: 0, waivers_signed: 0, payment: { key: "none" } })), ["short", "no_goalie", "no_deposit"], "empty team: no waiver nag when nobody can sign");
eq(E.attentionOf(null), ["no_goalie", "no_deposit"], "null does not throw");
const list = [T({ id: 1 }), T({ id: 2, player_count: 3 }), T({ id: 3, goalie_count: 0, payment: { key: "none" } })];
eq(E.attentionCounts(list), { short: 1, no_goalie: 1, waivers: 0, no_deposit: 1 }, "counts per reason");
eq(E.filterAndSort(list, { attn: "short" }).map((t) => t.id), [2], "attention filter");
eq(E.filterAndSort(list, { attn: "all" }).length, 3, "attention all keeps everything");

console.log("divisionCounts / strip");
eq(E.divisionCounts([T({}), T({ id: 2 }), T({ id: 3, division: "50a", division_label: "50A" })]), [{ key: "45a", label: "45A", n: 2 }, { key: "50a", label: "50A", n: 1 }], "chips with counts, first-seen order");
const s = E.stripNumbers(list);
eq([s.teams, s.players, s.short, s.noGoalie, s.noDeposit, s.approved], [3, 21, 1, 1, 1, 0], "strip numbers");

console.log("playersText");
eq(E.playersText(T({})), { text: "9 of 12", under: false, minText: "" }, "normal team stays quiet");
eq(E.playersText(T({ player_count: 5 })).minText, "needs 3 more (min 8)", "short team says how many");
eq(E.playersText({}).text, "0", "missing data is a plain 0");

console.log("teamReadiness");
let r = E.teamReadiness(T({ draft_locked: true, review_status: "approved" }));
eq([r.ok, r.total, r.pct], [5, 5, 100], "fully ready");
r = E.teamReadiness(T({ player_count: 5, goalie_count: 0 }));
eq(r.items.filter((i) => !i.ok).map((i) => i.key), ["size", "goalie", "review"], "failed checks are named");
ok(/3 more/.test(r.items[0].text), "reason says how many");
r = E.teamReadiness(T({ player_count: 0, goalie_count: 0, waivers_total: 0, waivers_signed: 0, payment: { key: "none" } }));
ok(r.items.find((i) => i.key === "waivers").ok === false && /No players/.test(r.items.find((i) => i.key === "waivers").text), "empty roster is not 'waivers complete'");

console.log("duplicatePlayers / maskEmail");
const detail = {
  1: { id: 1, name: "Kings", players: [{ first_name: "Ann", last_name: "One", email: "Ann@x.com" }, { first_name: "Bo", last_name: "Two", email: "bo@x.com" }] },
  2: { id: 2, name: "Aces", players: [{ first_name: "Ann", last_name: "One", email: "ann@x.com" }, { first_name: "No", last_name: "Mail", email: "" }] },
  3: { id: 3, name: "Bears", players: [{ first_name: "No", last_name: "Mail", email: "" }] },
};
const dups = E.duplicatePlayers(detail);
eq(dups.length, 1, "one player on two teams");
eq(dups[0].teams.map((t) => t.name), ["Kings", "Aces"], "both teams named");
eq(E.duplicatePlayers({ 1: { id: 1, name: "A", players: [{ email: "z@x.com" }, { email: "z@x.com" }] } }).length, 0, "twice on the same team is not an overlap");
eq(E.maskEmail("lorenzo@example.com"), "l***@example.com", "mask keeps first letter and domain");
eq(E.maskEmail(""), "", "empty stays empty");

console.log("chaseList / chaseText");
const chase = E.chaseList([T({ id: 1 }), T({ id: 2, draft_locked: true }), T({ id: 3, review_status: "changes_requested" }), T({ id: 4, looks_test: true })]);
eq(chase.map((c) => c.id), [1, 3], "unlocked and sent-back only; submitted and test teams are left out");
eq(E.chaseText([{ captain: "Kev", email: "k@x.com", team: "Kings", division: "45A", status: "Not submitted" }]), "Kev\tk@x.com\tKings\t45A\tNot submitted", "tab separated");
ok(/no email/.test(E.chaseText([{ captain: "Kev", email: "", team: "K", division: "D", status: "S" }])), "missing email is said out loud");

console.log("expectedRows");
const er = E.expectedRows([
  { key: "45a", label: "45A", format: "teams", expected: 6, actual: 4 },
  { key: "50a", label: "50A", format: "both", expected: 2, actual: 2 },
  { key: "60", label: "60", format: "draft", expected: null, actual: 0 },
  { key: "x", label: "X", format: "teams", expected: 3, actual: 5 },
]);
eq(er.map((r) => r.key), ["45a", "50a", "x"], "draft-only division is not expected to have captain teams");
eq(er[0].text, "45A: 4 of 6 teams registered (2 to go)", "gap text");
eq(er[1].text, "50A: all 2 teams registered", "met text");
ok(/too many/.test(er[2].text), "over-count text");

console.log("removedSummary");
eq(E.removedSummary([]), "", "nothing removed, nothing said");
eq(E.removedSummary([{ removed_at: "2026-12-01 10:00:00", removed_by: "Lorenzo" }, { removed_at: "2026-11-20 10:00:00", removed_by: "Pat" }]), "2 teams were removed. Last removal 2026-12-01 by Lorenzo.", "newest removal named");
eq(E.removedSummary([{ removed_at: "2026-12-01 10:00:00" }]).startsWith("1 team was removed"), true, "singular");

console.log("encodeFilters / decodeFilters");
eq(E.encodeFilters({ q: "", division: "all", status: "all", show: "all", sort: "division", attn: "all" }), "", "defaults leave the URL clean");
const enc = E.encodeFilters({ q: "kings", division: "45a", status: "submitted", show: "real", sort: "name", attn: "short" });
eq(E.decodeFilters("?" + enc), { q: "kings", division: "45a", status: "submitted", show: "real", sort: "name", attn: "short" }, "round trip");
eq(E.decodeFilters("?page=grsh-tm-full-teams&need=no_goalie").attn, "no_goalie", "ignores unrelated params, reads ours");
eq(E.decodeFilters("").sort, "division", "empty search gives defaults");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
