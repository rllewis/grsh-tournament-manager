import * as E from "./.build/rosterEngine.mjs";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("  FAIL:", m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);

const tiers = ["A2","B1","B2","B3","C1","C2","R1","R2","R3","B2","C1","R1","R2","B3","C2","R1","R2","B1","C1","R3","B2","R1"];
const pos   = ["goaltender","defenseman","defenseman","center","winger","winger","center","defenseman","winger","goaltender","defenseman","center","winger","defenseman","winger","goaltender","center","defenseman","winger","center","defenseman","winger"];
const mk = () => tiers.map((t, i) => ({ id: i + 1, first_name: "P" + i, last_name: "L" + i, position: pos[i], is_goalie: pos[i] === "goaltender", skill_tier_reported: t, skill_tier_assigned: null, years_experience: 5 + i, payment_status: i === 5 ? "pending" : "paid", sandbagging_flag: i === 3 }));
const cfg = { min_roster: 7, max_roster: 12, goalie_min: 1, goalie_max: 2 };
const th = { rebalance_low: 60, review_low: 65, review_high: 80, rebalance_high: 85 };
const freshTeams = () => [{ id: 10, name: "Gold", locked: false, players: [] }, { id: 11, name: "Blue", locked: false, players: [] }, { id: 12, name: "Red", locked: false, players: [] }];

console.log("targets + slots");
eq(E.targetSize(cfg, 3, 22), 8, "22 players / 3 teams → 8");
eq(E.targetSize(cfg, 3, 9), 7, "small pool clamps up to min_roster");
eq(E.targetSize(cfg, 1, 40), 12, "clamps down to max_roster");
const tpl = E.slotTemplate(cfg, 8); eq(tpl.length, 8, "template 8 slots"); eq(tpl.filter((s) => s.pos === "goaltender").length, 1, "1 goalie slot");
const f = E.fillSlots({ players: mk().slice(0, 5) }, tpl);
ok(f.filter((x) => x.player).length === 5 && f.length === 8, "fillSlots places 5, keeps 8 slots");
ok(f.every((x) => !x.slot.pos || !x.player || (x.player.is_goalie ? "goaltender" : x.player.position) === x.slot.pos), "players only in matching positional slots");
const over = E.fillSlots({ players: mk().slice(0, 12) }, tpl); ok(over.length >= 12 && over.filter((x) => x.player).length === 12, "extras kept beyond template");

console.log("scoring / bands");
const stats = E.teamStats([{ id: 1, players: mk().slice(0, 8) }, { id: 2, players: mk().slice(8, 16) }]);
ok(stats.rows[0].norm > 0 && stats.rows[0].parity !== null, "norm + parity computed");
eq(E.bandOf(null, th), "none", "null parity → none"); eq(E.bandOf(72, th), "balanced", "72 balanced"); eq(E.bandOf(62, th), "review", "62 review"); eq(E.bandOf(50, th), "rebalance", "50 rebalance"); eq(E.bandOf(90, th), "rebalance", "90 rebalance");

console.log("proposeBalance (rebalance)");
let teams = freshTeams(), pool = mk();
const naive = (() => { const t = freshTeams(); [...pool].sort((a, b) => E.scoreOf(b) - E.scoreOf(a)).forEach((p, i) => t[i % 3].players.push(p)); return E.spreadOf(E.teamStats(t)); })();
let r = E.proposeBalance(teams, pool, [], cfg);
eq(r.moves.length, 22, "all 22 placed"); eq(Object.keys(r.assignment).length, 22, "assignment covers all");
const sizes = r.afterTeams.map((t) => t.players.length).sort(); ok(sizes[2] - sizes[0] <= 1, `sizes even ${sizes}`);
ok(r.afterTeams.every((t) => t.players.filter((p) => p.is_goalie).length >= 1), "every team has a goalie");
const sp = E.spreadOf(E.teamStats(r.afterTeams)); ok(sp <= naive + 1e-9, `spread ${sp.toFixed(2)} ≤ naive snake ${naive.toFixed(2)}`);
console.log(`   spread: proposal ${sp.toFixed(2)} vs naive-snake ${naive.toFixed(2)}`);
const again = E.proposeBalance(freshTeams(), mk(), [], cfg); eq(again.assignment, r.assignment, "deterministic");

console.log("pins");
const pins = [{ a: 1, b: 2, type: "together" }, { a: 2, b: 3, type: "together" }, { a: 4, b: 5, type: "apart" }, { a: 10, b: 16, type: "apart" }];
r = E.proposeBalance(freshTeams(), mk(), pins, cfg);
eq(r.assignment[1], r.assignment[2], "together 1-2"); eq(r.assignment[2], r.assignment[3], "together chain 2-3");
ok(r.assignment[4] !== r.assignment[5], "apart 4/5"); ok(r.assignment[10] !== r.assignment[16], "apart 10/16");
eq(E.pinViolations(pins, r.afterTeams), [], "no violations after proposal");
const forced = [{ id: 10, locked: false, players: [mk()[3]] }, { id: 11, locked: false, players: [mk()[4]] }];
eq(E.pinViolations([{ a: 4, b: 5, type: "apart" }, { a: 4, b: 5, type: "together" }], forced).length, 1, "pinViolations detects broken together");

console.log("locked teams + fill mode");
let lt = freshTeams(); const all = mk();
lt[2].locked = true; lt[2].players = all.slice(0, 7);
r = E.proposeBalance(lt, all.slice(7), [], cfg);
ok(r.moves.every((m) => m.to !== 12), "nothing moves onto the locked team");
eq(r.afterTeams.find((t) => t.id === 12).players.map((p) => p.id), all.slice(0, 7).map((p) => p.id), "locked roster untouched");
eq(E.proposeBalance(lt.map((t) => ({ ...t, locked: true })), all.slice(7), [], cfg).error, "Every team is locked.", "all locked → error");
let ft = freshTeams(); ft[0].players = all.slice(0, 3); ft[1].players = all.slice(3, 6);
r = E.proposeBalance(ft, all.slice(6), [], cfg, { mode: "fill" });
ok(r.moves.every((m) => m.from === null), "fill moves only pool players");
ok(all.slice(0, 3).every((p) => r.assignment[p.id] === 10) && all.slice(3, 6).every((p) => r.assignment[p.id] === 11), "fill keeps existing rosters");
r = E.proposeBalance(ft, all.slice(6), [], cfg, { mode: "rebalance" });
ok(r.moves.some((m) => m.from !== null) || r.moves.length > 0, "rebalance may move rostered players");

console.log("goalie edge cases");
let few = freshTeams(); const goalieless = mk().filter((p) => !p.is_goalie).slice(0, 12);
r = E.proposeBalance(few, goalieless, [], cfg); ok(r.moves.length === 12, "places everyone even with no goalies (health will flag it)");
const twoG = mk().filter((p) => p.is_goalie);
r = E.proposeBalance(freshTeams(), twoG, [], cfg); eq(new Set(Object.values(r.assignment)).size, 3, "3 goalies → 3 different teams");
const moreG = [...twoG, { ...twoG[0], id: 99 }]; r = E.proposeBalance(freshTeams(), moreG, [], cfg);
ok(r.afterTeams.every((t) => t.players.filter((p) => p.is_goalie).length <= 2), "never exceeds goalie_max");
r = E.proposeBalance([{ id: 1, locked: false, players: [] }], [], [], cfg); eq(r.moves.length, 0, "empty pool → no moves");

console.log("swap finder");
let bad = freshTeams(); const s = mk().sort((a, b) => E.scoreOf(b) - E.scoreOf(a));
bad[0].players = s.slice(0, 8); bad[1].players = s.slice(8, 16); bad[2].players = s.slice(16);
bad.forEach((t, i) => { if (!t.players.some((p) => p.is_goalie)) { /* leave: goalie constraint will steer */ } });
const sw = E.findSwaps(bad, [], cfg);
ok(sw.length > 0, "found swaps on a lopsided split"); ok(sw.every((x) => x.gain > 0.05 && x.spreadAfter <= x.spreadBefore + 1e-9 || x.gain > 0.05), "gains positive");
if (sw[0]) {
  const A = bad.find((t) => t.id === sw[0].teamA), B = bad.find((t) => t.id === sw[0].teamB);
  const sw2 = bad.map((t) => t.id === A.id ? { ...t, players: t.players.map((p) => p.id === sw[0].a.id ? sw[0].b : p) } : t.id === B.id ? { ...t, players: t.players.map((p) => p.id === sw[0].b.id ? sw[0].a : p) } : t);
  ok(E.spreadOf(E.teamStats(sw2)) < E.spreadOf(E.teamStats(bad)), "applying best swap reduces spread");
  console.log(`   best swap: spread ${sw[0].spreadBefore.toFixed(2)} → ${sw[0].spreadAfter.toFixed(2)}`);
}
const lockedSw = bad.map((t, i) => ({ ...t, locked: i === 0 })); ok(E.findSwaps(lockedSw, [], cfg).every((x) => x.teamA !== 10 && x.teamB !== 10), "swaps skip locked team");
const pinned = E.findSwaps(bad, [{ a: sw[0].a.id, b: sw[0].b.id, type: "together" }], cfg);
ok(!pinned.some((x) => x.a.id === sw[0].a.id && x.b.id === sw[0].b.id), "swap that would split nothing still allowed only if not harmful (pins respected)");

console.log("projectMove / suggestFor / health");
const base = freshTeams(); base[0].players = mk().slice(0, 5); base[1].players = mk().slice(5, 10); base[2].players = mk().slice(10, 12);
const rest = mk().slice(12);
const pm = E.projectMove(base, rest[0], 12); ok(pm.after.n === pm.before.n + 1, "projected team grows by 1"); ok(base[2].players.length === 2, "projectMove does not mutate");
const sg = E.suggestFor(base[2], base, rest, [], cfg);
ok(sg.length === 3 && sg[0].fit >= sg[1].fit, "3 ranked suggestions"); ok(sg.every((x) => x.reasons.length), "each has a reason");
const noG = E.suggestFor({ id: 12, players: [] , locked: false}, base, rest, [], cfg, 32, 22); ok(noG[0].player.is_goalie, "team without goalie → goalie ranked first");
const blocked = E.suggestFor(base[0], base, rest, [{ a: base[0].players[0].id, b: rest[0].id, type: "apart" }], cfg, 32, 22);
ok(!blocked.some((x) => x.player.id === rest[0].id), "keep-apart partner never suggested for that team");
eq(E.teamHealth({ id: 5, players: [] }, base, [], cfg, th).score, null, "empty team has no health score (no alarm)");
const h = E.teamHealth(base[2], base, [], cfg, th); ok(h.issues.includes("Needs a goalie") || base[2].players.some((p) => p.is_goalie), "health flags missing goalie"); ok(h.score >= 0 && h.score <= 100, "score in range");

console.log("assign maps + diff (undo)");
const m1 = E.assignMap(base); const m2 = { ...m1, 1: 12, 2: undefined }; delete m2[2];
const d = E.diffAssign(m1, m2); eq(d.find((x) => x.player_id === 1).team_id, 12, "diff moves"); eq(d.find((x) => x.player_id === 2).team_id, null, "diff unassigns");
eq(E.diffAssign(m1, m1), [], "no diff when equal");
const back = E.diffAssign(m2, m1); eq(back.length, d.length, "inverse diff same size");


console.log("v4: tab labels, position needs, explain, compare, names, blockers");
eq(E.divisionTabLabel({ assigned: 0, total: 2, pct: 0 }).text, "0 of 2 placed", "tab says what the numbers are");
eq([E.divisionTabLabel({ assigned: 0, total: 0, pct: 0 }).text, E.divisionTabLabel({ assigned: 0, total: 0, pct: 0 }).muted], ["no players", true], "an empty division is not '0%'");
const pl = mk(); const g1 = pl.find((p) => p.is_goalie); const dd = pl.filter((p) => p.position === "defenseman").slice(0, 2);
const needs = E.positionNeeds({ players: [g1, ...dd, pl.find((p) => p.position === "center")] }, cfg);
eq(needs.map((x) => [x.short, x.have, x.tone]), [["G", 1, "ok"], ["D", 2, "ok"], ["C", 1, "ok"], ["W", 0, "warn"]], "no wingers on a 5-player team is a warning");
eq(E.positionNeeds({ players: [dd[0]] }, cfg)[0].tone, "bad", "no goalie is red");
eq(E.positionNeeds({ players: [g1, pl.filter((p) => p.is_goalie)[1], pl.filter((p) => p.is_goalie)[2]] }, cfg)[0].tone, "warn", "too many goalies is amber");
eq(E.positionNeeds({ players: [dd[0]] }, cfg)[1].tone, "ok", "small teams are not nagged about skaters");
const tm = [{ id: 1, name: "Hi", locked: false, players: [pl[0], pl[1], pl[2]] }, { id: 2, name: "Lo", locked: false, players: [pl[5], pl[6], pl[8]] }];
const ex = E.explainSwap({ a: pl[0], b: pl[5], teamA: 1, teamB: 2 }, tm);
ok(/Hi averages .* and Lo .*moves .* score points of strength from Hi to Lo/.test(ex), "swap explanation names the stronger team and the points moved (" + ex + ")");
eq(E.explainSwap({ a: pl[0], b: pl[5], teamA: 1, teamB: 9 }, tm), "", "no explanation when a team is missing");
const byId = new Map(pl.map((p) => [p.id, p])); const from = { 1: 10, 2: 10, 3: 11 }, to = { 1: 10, 2: 11, 3: 11, 4: 12 };
const cp = E.comparePlans(from, to, byId, freshTeams());
eq(cp.moves.map((m) => [m.player.id, m.from, m.to]).sort((a, b) => a[0] - b[0]), [[2, 10, 11], [4, null, 12]], "compare lists only players whose team differs");
eq(E.comparePlans(from, from, byId, freshTeams()).moves, [], "identical plans differ by nothing");
ok(typeof cp.spreadFrom === "number" && typeof cp.spreadTo === "number", "compare reports spread before and after");
eq(E.comparePlans({ 999: 10 }, {}, byId, freshTeams()).moves, [], "players no longer in the division are ignored");
eq(E.currentAssign([{ id: 5, players: [{ id: 1 }, { id: 2 }] }]), { 1: 5, 2: 5 }, "current rosters as an assignment map");
eq(E.plannedTeamNames([], 3), ["Team A", "Team B", "Team C"], "team names from A");
eq(E.plannedTeamNames(["team a", "Team C"], 3), ["Team B", "Team D", "Team E"], "existing names are skipped, any case");
eq(E.plannedTeamNames([], 0), [], "none asked, none made");
eq(E.plannedTeamNames([], 28).slice(25), ["Team Z", "Team AA", "Team AB"], "past Z it carries on");
const gate = [{ key: "teams", level: "ok", text: "3 teams" }, { key: "goalies", level: "fail", text: "Needs a goalie: A" }, { key: "locked", level: "fail", text: "Lock every team" }, { key: "pool", level: "warn", text: "2 not on a team" }, { key: "unpaid", level: "warn", text: "1 not paid" }];
eq(E.blockers(gate).map((b) => [b.key, b.fix && b.fix.act]), [["goalies", "balance"], ["locked", "lockall"]], "blockers carry a one-press fix");
eq(E.warnings(gate).map((b) => [b.key, b.fix ? b.fix.act : null]), [["pool", "balance"], ["unpaid", null]], "warnings with no fix say so");
eq(E.blockers([{ key: "weird", level: "fail", text: "x" }])[0].fix, null, "unknown blockers have no fix button");
eq(E.blockers([]), [], "no gate, no blockers");
eq([E.whyDisabled("balance", { teams: 0 }), E.whyDisabled("swaps", { teams: 1 }), E.whyDisabled("undo", { undo: 0 }), E.whyDisabled("undo", { undo: 2 }), E.whyDisabled("balance", { readOnly: true, teams: 3 }).length > 10], ["Add a team first.", "Needs at least two teams.", "Nothing to undo yet.", "", true], "reasons for switched-off buttons");
ok(E.KEY_ITEMS.length >= 7 && E.KEY_ITEMS.every((k) => k.mark && k.text), "legend entries are complete");

console.log("v5: player locks");
{
  const mk = (id, tier, pos = "winger") => ({ id, first_name: "F" + id, last_name: "L" + id, position: pos, is_goalie: pos === "goaltender", skill_tier_reported: tier, skill_tier_assigned: null, years_experience: 3, payment_status: "paid", returning_seasons: [] });
  const A = [mk(1, "A"), mk(2, "A"), mk(3, "A"), mk(4, "B")], B = [mk(5, "D"), mk(6, "D"), mk(7, "C"), mk(8, "D")];
  const teams = [{ id: 10, name: "Team A", locked: false, captain_player_id: 1, players: A }, { id: 11, name: "Team B", locked: false, captain_player_id: null, players: B }];
  const cfg = { min_roster: 2, max_roster: 12, goalie_min: 0, goalie_max: 2, planned_teams: 2 };
  const byId = new Map([...A, ...B].map((p) => [p.id, p]));
  const free = E.proposeBalance(teams, [], [], cfg, { mode: "rebalance" });
  const held = E.proposeBalance(teams, [], [], cfg, { mode: "rebalance", locks: [1, 2, 5] });
  ok(!held.moves.some((m) => [1, 2, 5].includes(m.player_id)), "auto-balance never moves a locked player");
  ok(free.moves.length >= held.moves.length, "locks only reduce what can move");
  ok(held.assignment[1] === 10 && held.assignment[2] === 10 && held.assignment[5] === 11, "locked players stay on their teams in the proposal");
  const sw = E.findSwaps(teams, [], cfg, { locks: [1, 2, 3, 4, 5, 6, 7, 8] });
  eq(sw.length, 0, "no swaps when everyone is locked");
  const sw2 = E.findSwaps(teams, [], cfg, { locks: [1] });
  ok(sw2.every((x) => x.a.id !== 1 && x.b.id !== 1), "swaps skip a locked player");
  const pins = [{ a: 1, b: 5, type: "together" }, { a: 2, b: 3, type: "apart" }];
  const sum = E.lockSummary(teams, pins, [2, 99], byId);
  eq(sum.held, 1, "unknown locked id ignored, one real lock counted");
  eq(sum.broken, 2, "each broken rule is counted once");
  const r1 = sum.rows.find((r) => r.player.id === 1);
  ok(r1.captain && r1.rules[0].met === false && r1.rules[0].otherTeam === "Team B", "captain row shows its broken together rule and where the partner is");
  ok(sum.rows[0].broken > 0, "broken rows sort first");
  eq(E.lockSummary(teams, [], [], byId).rows.map((r) => r.player.id), [1], "a captain with no rules still shows");
  eq(E.lockBlock(2, 11, teams, [2]), "Locked to Team A. Unlock the player first.", "moving a locked player is refused with a reason");
  eq(E.lockBlock(2, 10, teams, [2]), null, "dropping on the same team is fine");
  eq(E.lockBlock(3, 11, teams, [2]), null, "unlocked player moves freely");
  const un = [{ id: 20, name: "T", locked: true, players: [mk(30, "B")] }];
  eq(E.lockSummary(un, [], [], new Map([[30, mk(30, "B")]])).onLockedTeams, 1, "players on a locked team are counted, not listed");
}

console.log("v6 helpers");
{
  const P = (id, tier, position, years = 5, pay = "paid") => ({ id, first_name: "F" + id, last_name: "L" + id, position, is_goalie: position === "goaltender", skill_tier_reported: tier, skill_tier_assigned: null, years_experience: years, payment_status: pay });
  const c6 = { min_roster: 4, max_roster: 6, goalie_min: 1, goalie_max: 2 };
  const A = { id: 1, name: "Alpha", locked: false, players: [P(1, "A2", "center", 10), P(2, "B1", "defenseman", 8)] };
  const B = { id: 2, name: "Bravo", locked: false, players: [P(3, "R2", "winger", 2), P(4, "R3", "defenseman", 1)] };

  eq(E.spreadText(E.teamStats([{ id: 1, players: [] }, { id: 2, players: [] }])), "–", "an empty board shows a dash, not 0.0");
  ok(/^\d+\.\d$/.test(E.spreadText(E.teamStats([A, B]))), "spread text is a number once teams have players");
  const bc = E.bandCounts(E.teamStats([A, B, { id: 3, players: [] }]), th); eq(bc.total, 2, "band counts skip empty teams");
  eq(bc.balanced + bc.review + bc.rebalance, 2, "every counted team lands in a band");

  eq(E.supplyCheck({ pool: [], teams: [], cfg: c6, planned: 0 }), null, "no team count known -> no supply check");
  const s0 = E.supplyCheck({ pool: [], teams: [], cfg: c6, planned: 4 });
  ok(s0.tone === "info" && s0.need === 16 && /No players/.test(s0.text), "nobody registered yet is an info line, not a warning");
  const pool6 = [P(10, "B2", "goaltender"), P(11, "C1", "center", 5, "pending"), P(12, "C2", "winger")];
  const s1 = E.supplyCheck({ pool: pool6, teams: [], cfg: c6, planned: 2 });
  eq([s1.need, s1.have, s1.paid, s1.short, s1.goalies, s1.goalieNeed, s1.tone], [8, 3, 2, 5, 1, 2, "warn"], "supply: 3 players for 2 teams x 4 is 5 short, 1 of 2 goalies");
  ok(/5 short/.test(s1.text) && /goalies 1 of 2/.test(s1.text), "supply text names the shortfall");
  const s2 = E.supplyCheck({ pool: [P(10, "B2", "goaltender"), P(11, "C1", "center")], teams: [], cfg: { ...c6, min_roster: 2 }, planned: 1 });
  ok(s2.tone === "ok" && /enough to fill/.test(s2.text), "enough players and goalies is ok");
  eq(E.supplyCheck({ pool: [], teams: [A, B], cfg: c6, planned: 9 }).n, 2, "existing teams win over the planned count");

  eq(E.readiness([{ level: "ok" }, { level: "warn" }, { level: "fail" }, { level: "ok" }]), { ok: 2, fail: 1, warn: 1, total: 4, pct: 50 }, "readiness counts green checks");
  eq(E.readiness([]).pct, 0, "no checks -> 0%");

  const pc = P(1, "A2", "center", 10, "paid"), pp = P(2, "B1", "winger", 5, "pending");
  ok(E.playerMatches(pc, { pos: ["center"] }) && !E.playerMatches(pc, { pos: ["winger"] }), "position filter");
  ok(E.playerMatches(pc, { pos: ["winger", "center"] }), "positions are multi-select");
  ok(!E.playerMatches(pc, { unpaid: true }) && E.playerMatches(pp, { unpaid: true }), "unpaid-only filter");
  ok(E.playerMatches(pc, { q: "L1" }) && E.playerMatches(pc, { q: "a2" }) && !E.playerMatches(pc, { q: "zz" }), "search matches name and tier");
  ok(!E.hasFilter({}) && !E.hasFilter({ q: "  " }) && E.hasFilter({ pos: ["center"] }) && E.hasFilter({ unpaid: true }), "hasFilter");
  eq(E.teamCode(0), "T1", "team codes start at T1");

  const strong = P(20, "A1", "center", 12);
  const dp = E.dropPreview([A, B], strong, 32, c6);
  ok(dp.byTeam[2].delta > dp.byTeam[1].delta, "a strong player helps the weaker team more than the stronger one");
  eq(dp.best, 2, "best drop is the weaker team");
  const dpLocked = E.dropPreview([A, { ...B, locked: true }], strong, 32, c6);
  ok(dpLocked.byTeam[2] === undefined, "locked teams get no preview");
  const withG = { ...A, players: [...A.players, P(30, "B3", "goaltender")] };
  const dg = E.dropPreview([withG, B], P(31, "R3", "goaltender"), 32, c6);
  eq(dg.best, 2, "a goalie's best drop is the team without one");
  ok(dg.byTeam[2].needsGoalie && !dg.byTeam[1].needsGoalie, "goalie need is flagged");
  eq(E.dropPreview([A, B], A.players[0], 32, c6).byTeam[1].same, true, "dropping on their own team is marked as the same team");

  const tm = [{ ...A, name: "Alpha" }, { ...B, name: "Bravo" }];
  const noG = E.explainMove({ player: P(40, "B2", "goaltender"), from: null, to: 2 }, tm, c6);
  ok(/no goalie yet/.test(noG), "goalie reason");
  ok(/adds strength/.test(E.explainMove({ player: strong, from: null, to: 2 }, tm, c6)), "strong player to the weaker team adds strength");
  ok(/evens it out/.test(E.explainMove({ player: P(41, "R3", "winger", 0), from: null, to: 1 }, tm, c6)), "weak player to the stronger team evens it out");
  ok(/back to the pool/.test(E.explainMove({ player: strong, from: 1, to: null }, tm, c6)), "pool return is explained");
  ok(/Fills an open spot on Solo/.test(E.explainMove({ player: P(42, "C1", "winger"), from: null, to: 9 }, [{ id: 9, name: "Solo", players: [P(43, "C1", "defenseman")] }], { ...c6, goalie_min: 0 })), "fallback reason");

  const dv = [{ key: "gold", format: "teams", total: 0, teams: 0 }, { key: "45a", format: "both", total: 0, teams: 0 }, { key: "sb", format: "teams", total: 3, teams: 0 }, { key: "x" }];
  eq(E.visibleDivisions(dv, "45a").shown.map((d) => d.key), ["45a", "sb", "x"], "team-only divisions with nothing to draft are hidden");
  eq(E.visibleDivisions(dv, "45a").hidden.map((d) => d.key), ["gold"], "hidden list");
  eq(E.visibleDivisions(dv, "gold").shown.map((d) => d.key), ["gold", "45a", "sb", "x"], "the open division always stays visible");
  eq(E.visibleDivisions([{ key: "old" }], "").shown.length, 1, "an older server without a format shows everything");

  const ar = E.approvalRows({ approvals: { 1: ["Ann"] }, stale: { 2: ["Bo"] } }, tm);
  eq([ar[0].fresh, ar[0].stale, ar[1].fresh, ar[1].stale], [["Ann"], [], [], ["Bo"]], "approval rows split current and out-of-date approvals");
  eq(E.approvalRows(null, tm)[0].fresh, [], "no review -> empty");
}

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
