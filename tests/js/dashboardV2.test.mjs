import * as D from "./.build/dashboardEngine.mjs";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("  FAIL:", m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);
const TODAY = new Date(2026, 11, 2);   // 2 Dec 2026, the day of the screenshot
const div = (o) => ({ key: "gold_open", label: "Gold Open", color: "#123", configured: true, registered: 0, paid: 0, unpaid: 0, goalies: 0, subs: 0, teams: 0, rostered: 0, min_needed: 60, capacity: 72, format: "both", draft_slots: 4, reg_slots: 4, full_teams: 0, goalie_need: 4, stage: "teams", tiers: {}, ...o });
const shot = () => ({
  season: { year: 2027, status: "open" }, server_now: "2026-12-02 18:30:00", tournament_date: "2027-04-22", sync_failures_7d: 0,
  milestones: [{ key: "registration_opens", label: "Registration opens", date: "2026-11-16" }, { key: "registration_closes", label: "Registration closes", date: "2027-01-10" }, { key: "tournament", label: "Tournament", date: "2027-04-22" }],
  totals: { registered: 0, alternates: 0, goalies: 0, unpaid: 0, sandbagging_flags: 0 },
  metrics: { registration: { have: 0, of: 120, room: 144, capacity: 144 }, payments: null, approvals: null, rosters: null },
  divisions: [div({}), div({ key: "senior_b", label: "Senior B" })], flags: [], activity: [], last_sync: { at: "2026-12-02 15:30:00", ok: true, by: "system" },
});

console.log("plural + entries (rec 4)");
eq(D.entriesText(2), "2 form entries", "2 form entries, not entrys"); eq(D.entriesText(1), "1 form entry", "1 form entry"); eq(D.entriesText(0), "0 form entries", "0 form entries");
eq(D.plural(1, "day"), "1 day", "1 day"); eq(D.plural(3, "day"), "3 days", "3 days"); eq(D.plural(2, "goalie"), "2 goalies", "plain s");
const first = D.nextActions(shot(), { unsynced: 2 }, TODAY)[0];
ok(/^2 form entries are waiting to be imported\.$/.test(first.text), "alert text is spelled right"); eq(first.key, "unsynced", "unsynced leads when nothing is failing");
eq(D.nextActions(shot(), { unsynced: 1 }, TODAY)[0].text, "1 form entry is waiting to be imported.", "singular grammar");

console.log("red only for real problems (rec 25)");
eq(first.severity, "medium", "waiting entries are not an emergency");
const sev = (d, e, t) => D.nextActions(d, e, t).map((a) => `${a.key}:${a.severity}`);
ok(sev({ ...shot(), sync_failures_7d: 1 }, {}, TODAY).includes("sync_failed:high"), "a failed import is high");
const farOut = { ...shot(), totals: { ...shot().totals, registered: 8, sandbagging_flags: 2 }, divisions: [div({ registered: 8, goalies: 0 })] };
ok(sev(farOut, {}, TODAY).includes("flags:medium") && sev(farOut, {}, TODAY).includes("goalies_gold_open:medium"), "141 days out: flags and goalie gaps are not red");
const near = new Date(2027, 3, 1);   // 21 days before the tournament
ok(sev(farOut, {}, near).includes("flags:high") && sev(farOut, {}, near).includes("goalies_gold_open:high"), "inside 30 days they turn red");
const closing = { ...farOut, metrics: { ...farOut.metrics, registration: { have: 8, of: 120, room: 136, capacity: 144 } } };
ok(!sev(closing, {}, TODAY).some((x) => x.startsWith("regclose")), "38 days to close is not urgent yet");
const t2 = new Date(2027, 0, 1);     // 9 days before registration closes
const rc = D.nextActions(closing, {}, t2).find((a) => a.key === "regclose");
ok(rc && rc.severity === "high" && /closes in 9 days and you are 112 players short of the minimum/.test(rc.text), "closing soon + short = red, with the numbers");
ok(!D.nextActions({ ...closing, metrics: { ...closing.metrics, registration: { have: 130, of: 120, room: 14, capacity: 144 } } }, {}, t2).some((a) => a.key === "regclose"), "minimum met = no deadline alarm");
ok(D.nextActions(closing, {}, new Date(2027, 0, 20)).find((a) => a.key === "regclose").text.includes("closed 10 days ago"), "after close: says how long ago");

console.log("chips say something (rec 16)");
const rcTeams = D.nextActions({ ...shot(), divisions: [div({})] }, {}, TODAY).find((a) => a.key === "regteams_gold_open");
eq(D.chipFor(rcTeams, shot(), TODAY), { label: "Closes in 39 days", tone: "calm" }, "chip shows days to close, not 'Soon'");
eq(D.chipFor(rcTeams, shot(), new Date(2026, 11, 20)).tone, "soon", "inside 30 days is amber");
eq(D.chipFor(rcTeams, { ...shot(), milestones: [] }, TODAY).label, "No deadline set", "no close date says so");
eq(D.chipFor(rcTeams, shot(), new Date(2027, 0, 10)).label, "Closes today", "closes today"); eq(D.chipFor(rcTeams, shot(), new Date(2027, 0, 12)).label, "Closed 2 days ago", "closed 2 days ago");
eq(D.chipFor({ key: "x", severity: "medium" }, shot(), TODAY).label, "To do", "medium is 'To do'"); eq(D.chipFor({ key: "y", severity: "low" }, shot(), TODAY).label, "When ready", "low");
ok(!["Soon"].includes(D.chipFor({ key: "x", severity: "medium" }, shot(), TODAY).label), "the vague word is gone");

console.log("not scored yet (rec 28)");
const r0 = D.readiness(shot().metrics);
eq(r0.basis, 1, "1 of 4 measures"); eq(r0.scored, false, "one measure is not enough to score"); eq(D.readiness({ registration: { have: 5, of: 10 }, payments: { have: 1, of: 2 } }).scored, true, "two measures score");
eq(D.BAND.none.label, "Not scored yet", "label for the unscored state"); ok(D.BAND.start.color !== "#991B1B" && D.BAND.start.ring !== "#ef4444", "'Getting started' is no longer red");
ok(/Draft teams ready/.test(D.METRIC_LABEL.rosters), "rosters measure says draft teams");

console.log("sync line (rec 17)");
eq(D.syncLine({ at: "2026-12-02 15:30:00", ok: true, by: "system" }, "2026-12-02 18:30:00").text, "Imported automatically 3 hours ago", "no '(system)' jargon");
eq(D.syncLine({ at: "2026-12-02 17:30:00", ok: true, by: "Lorenzo" }, "2026-12-02 18:30:00").text, "Imported by Lorenzo 1 hour ago", "named person");
eq(D.syncLine({ at: "2026-12-02 17:30:00", ok: false, by: "system" }, "2026-12-02 18:30:00"), { text: "Last import FAILED 1 hour ago (automatically)", ok: false }, "failure is loud");
eq(D.syncLine(null, "x"), { text: "No import has run yet", ok: null }, "never run");

console.log("team words (rec 30)");
const mix = { divisions: [div({ reg_slots: 4, full_teams: 1, draft_slots: 3, teams: 2 }), div({ key: "b", label: "B", reg_slots: 0, full_teams: 0, draft_slots: 2, teams: 0 }), div({ key: "c", configured: false, reg_slots: 9, full_teams: 9 })] };
eq(D.teamCounts(mix), { captainIn: 1, captainOf: 4, draftMade: 2, draftOf: 5 }, "captain and draft teams counted apart; unconfigured ignored");
eq(D.teamCounts(mix, "b"), { captainIn: 0, captainOf: 0, draftMade: 0, draftOf: 2 }, "scoped to one division");
eq(D.teamCounts(shot()), { captainIn: 0, captainOf: 8, draftMade: 0, draftOf: 8 }, "the screenshot: 0 of 8 captain teams");
eq(D.teamCounts({ divisions: [{ configured: true, key: "x", planned_teams: 3, teams: 1 }] }), { captainIn: 0, captainOf: 0, draftMade: 1, draftOf: 3 }, "old payload = all draft");

console.log("tiles (rec 7, 8, 14)");
const sync = { total_entries: 2, unsynced: 2, recent_imports: [] };
const tiles = D.statTiles(shot(), sync);
eq(tiles.map((t) => t.id), ["entries", "registered", "captain", "unpaid", "alternates", "flags"], "six tiles; the duplicate is gone");
const T = (id) => tiles.find((t) => t.id === id);
eq(T("unpaid").value, null, "Unpaid is unknown with nobody registered"); ok(/Nothing to check until players are registered/.test(T("unpaid").sub), "and says why"); eq(T("unpaid").tone, "unknown", "unknown tone");
eq(T("flags").value, null, "Sandbagging flags unknown too"); ok(!/nobody owes|none to review/.test(T("unpaid").sub + T("flags").sub), "no false comfort");
eq(T("entries").value, 2, "entries waiting"); ok(/of 2 total/.test(T("entries").sub), "of total"); eq(T("entries").onClick, "sync", "tile focuses Sync"); eq(T("captain").value, "0 of 8", "captain teams 0 of 8");
eq(T("unpaid").params, "?f_pay=pending", "unpaid links to Players filtered to unpaid"); eq(T("registered").params, "?f_scope=registered", "registered links to registered scope");
const live = D.statTiles({ ...shot(), totals: { registered: 10, unpaid: 0, alternates: 1, goalies: 1, sandbagging_flags: 0 } }, { total_entries: 10, unsynced: 0 });
eq(live.find((t) => t.id === "unpaid").value, 0, "with players, zero owed is a real zero"); eq(live.find((t) => t.id === "unpaid").sub, "nobody owes", "now it can say nobody owes");
eq(live.find((t) => t.id === "entries").sub, "all 10 imported", "all imported"); eq(live.find((t) => t.id === "entries").tone, "neutral", "calm when nothing waits");
const bad = D.statTiles(null, null, { dashErr: "x", syncErr: "y" }); ok(bad.every((t) => t.value === null && t.sub === "could not load"), "load failure: dashes, never zeros");

console.log("division scope (rec 19)");
const two = { ...shot(), totals: { registered: 30, unpaid: 4, alternates: 2, goalies: 3, sandbagging_flags: 1 }, divisions: [div({ registered: 20, unpaid: 3, subs: 1, goalies: 2 }), div({ key: "senior_b", label: "Senior B", registered: 10, unpaid: 1, subs: 1, goalies: 1 })] };
eq(D.divisionOptions(two).map((x) => x.key), ["gold_open", "senior_b"], "chips when 2+ divisions"); eq(D.divisionOptions({ divisions: [div({})] }), [], "no chips for one division");
const sc = D.scopedTotals(two, "senior_b"); eq([sc.registered, sc.unpaid, sc.alternates, sc.flags, sc.scoped], [10, 1, 1, 1, true], "scoped totals; flags stay season-wide");
eq(D.scopedTotals(two, "all").registered, 30, "all = season"); eq(D.scopedTotals(two, "nope").scoped, false, "unknown key falls back to season");
const st = D.statTiles(two, sync, { division: "senior_b" });
eq(st.find((t) => t.id === "registered").value, 10, "tile follows the chip"); ok(/all divisions/.test(st.find((t) => t.id === "entries").sub), "entries are labelled all divisions"); ok(st.find((t) => t.id === "unpaid").params.includes("f_div=senior_b"), "tile link carries the division");
const acts = D.nextActions({ ...two, divisions: [div({ registered: 20, unpaid: 3, teams: 0 }), div({ key: "senior_b", label: "Senior B", registered: 10, teams: 0 })], sync_failures_7d: 1 }, { unsynced: 2 }, TODAY);
const only = D.scopeActions(acts, "senior_b").map((a) => a.key);
ok(only.includes("sync_failed") && only.includes("unsynced") && only.includes("teams_senior_b"), "season-wide problems and this division's items stay"); ok(!only.includes("teams_gold_open") && !only.includes("unpaid") && !only.includes("flags"), "other divisions and season-wide counts drop");
eq(D.scopeActions(acts, "all"), acts, "all keeps everything");

console.log("fill board (WOW 2)");
const fb = D.fillBoard({ divisions: [div({ registered: 70 }), div({ key: "t", label: "T", format: "teams", draft_slots: 0, reg_slots: 3, full_teams: 1, min_needed: 0, capacity: 0 }), div({ key: "u", configured: false })] });
eq(fb.length, 2, "unconfigured skipped"); eq(fb[0].state, "ok", "70 of 60–72 is ok"); eq([fb[0].need, fb[0].cap], [60, 72], "minimum and cap"); eq(fb[1].teamsOnly, true, "teams-only row"); eq([fb[1].captainIn, fb[1].captainOf], [1, 3], "captain teams in");
eq(D.fillBoard({ divisions: [div({ registered: 10 })] })[0].short, 50, "50 short");

console.log("key dates (rec 21, 23, WOW 3)");
const sp = D.splitMilestones(shot().milestones, TODAY);
eq(sp.past.map((m) => m.key), ["registration_opens"], "registration opening is done"); eq(sp.past[0].status, "done", "status word"); eq(sp.upcoming.map((m) => m.key), ["registration_closes", "tournament"], "upcoming first");
eq(D.splitMilestones([{ key: "a", date: "2026-12-02" }], TODAY).upcoming[0].status, "today", "today"); eq(D.splitMilestones(null).upcoming, [], "null safe");
const tl = D.timelineSpan(shot().milestones, TODAY);
ok(tl && tl.today > 0 && tl.today < 100, "today sits inside the line"); eq(tl.points.length, 3, "three points"); eq(tl.points[0].at, 0, "first at 0"); eq(tl.points[2].at, 100, "last at 100");
eq(D.timelineSpan([{ key: "a", date: "2027-01-01" }], TODAY), null, "one date cannot draw a line"); eq(D.timelineSpan([], TODAY), null, "none");
eq(D.timelineSpan(shot().milestones, new Date(2025, 0, 1)).today, 0, "before the first date clamps to 0");
ok(/countdown changes from 141 days to 150 days/.test(D.dateChangeNote("2027-04-22", "2027-05-01", TODAY)), "date change says what moves"); ok(/do not move/.test(D.dateChangeNote("2027-04-22", "2027-05-01", TODAY)), "and what does not");
eq(D.dateChangeNote("2027-04-22", "2027-04-22", TODAY), "", "no change, no note"); ok(/disappear/.test(D.dateChangeNote("2027-04-22", "", TODAY)), "clearing says so"); ok(/start at 5 days/.test(D.dateChangeNote("", "2026-12-07", TODAY)), "first set");
eq(D.dateChangeNote("2027-04-22", "garbage", TODAY), "", "bad input says nothing");

console.log("pace (rec 29)");
const p1 = D.paceLine(shot(), 2, TODAY);
eq(p1.kind, "fact", "2 entries is a fact, not a forecast"); eq(p1.text, "2 form entries in 16 days since registration opened · 120 players needed.", "the plain fact");
const p2 = D.paceLine(shot(), 12, TODAY);
eq(p2.kind, "projection", "12 entries in 16 days is enough to project"); ok(/about 5\.3 a week/.test(p2.text) && /about 21 more weeks to reach 120/.test(p2.text), "rough pace and weeks");
eq(D.paceLine(shot(), 130, TODAY).kind, "fact", "minimum already met: no forecast");
eq(D.paceLine({ ...shot(), milestones: [] }, 5, TODAY), null, "no open date: nothing"); eq(D.paceLine(shot(), null, TODAY), null, "no entries count: nothing"); eq(D.paceLine(shot(), 3, new Date(2026, 10, 10)), null, "before registration opens: nothing");
eq(D.paceLine(shot(), 1, new Date(2026, 10, 17)).text.startsWith("1 form entry in 1 day"), true, "singular grammar");

console.log("committee brief (WOW 4)");
const brief = D.committeeBrief(shot(), sync, TODAY);
ok(brief.startsWith("Season 2027 status,"), "title"); ok(/Tournament: .*2027 \(141 days to go\)/.test(brief), "countdown"); ok(/Registered players: 0 of 120 minimum \(cap 144\)\./.test(brief) && !/room for/.test(brief), "registration line");
ok(/Form entries waiting to be imported: 2/.test(brief), "waiting entries"); ok(/Payments and flags: nothing to check until players are registered/.test(brief), "no false zeros"); ok(/Captain teams in: 0 of 8/.test(brief) && /Draft teams created: 0 of 8/.test(brief), "team counts apart");
ok(/- Gold Open:/.test(brief) && /Next up:\n1\. 2 form entries are waiting/.test(brief), "division lines and next up");
ok(!/@|\bemail\b/i.test(brief), "counts only: no addresses");
eq(D.committeeBrief(null, null), "", "null safe");

console.log("mail + import health (WOW 5)");
eq(D.mailHealth(null).tone, "unknown", "no toolbar item: unknown, never green"); ok(/test email from Settings/.test(D.mailHealth({ found: false }).text), "points at the test email");
eq(D.mailHealth({ found: true, count: 1 }).tone, "warn", "a warning count is a warning"); ok(/1 warning\./.test(D.mailHealth({ found: true, count: 1 }).text), "singular"); ok(/3 warnings/.test(D.mailHealth({ found: true, count: 3 }).text), "plural");
eq(D.mailHealth({ found: true, count: 0 }).tone, "info", "no warnings is info, not a promise"); ok(/does not prove delivery/.test(D.mailHealth({ found: true, count: null }).text), "honest about what it cannot know");

console.log("sync result helpers (WOW 1)");
eq(D.newImports([{ id: 1 }, { id: 2 }], [{ id: 3 }, { id: 2 }, { id: 1 }]).map((r) => r.id), [3], "only the new row"); eq(D.newImports(null, [{ id: 5 }]).length, 1, "nothing before = all new"); eq(D.newImports([{ id: 1 }], null), [], "null safe");
const why = D.skipReasons([{ entry_id: 12, errors: ["Division not recognised"] }, { entry_id: 13, errors: [{ message: "Duplicate email" }, "Missing phone"] }, { entry_id: 14, errors: [] }, { entry_id: 15, errors: ["x"] }]);
eq(why, ["Entry 12: Division not recognised", "Entry 13: Duplicate email; Missing phone", "Entry 14: no reason given"], "one line per skipped entry, capped at 3"); eq(D.skipReasons(null), [], "null safe");

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
