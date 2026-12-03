import * as E from "./.build/playerSearch.mjs";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("  FAIL:", m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);
const P = (id, o) => ({ id, first_name: "F" + id, last_name: "L" + id, email: `p${id}@x.test`, age: 50, position: "winger", division_requested: "gold_open", skill_tier_reported: "B1", years_experience: 10, committee_score_adjustment: 0, payment_status: "paid", status: "approved", player_type: "primary", sandbagging_flag: false, history_seasons: 1, registered_this_season: true, ...o });
const ids = (l) => l.map((p) => p.id);

console.log("warnings: one definition");
ok(!E.isWarn(P(1)), "complete registrant is not a warning");
ok(E.isWarn(P(2, { sandbagging_flag: true })), "sandbagging is a warning");
ok(E.isWarn(P(3, { division_requested: null })), "missing division is a warning");
ok(E.isWarn(P(4, { position: null })), "missing position is a warning");
ok(E.isWarn(P(5, { age: null })), "missing age is a warning");
ok(E.isWarn(P(6, { division_requested: "45a", age: 41 })), "under 45 in 45A is a warning");
ok(!E.isWarn(P(7, { registered_this_season: false, position: null, age: null })), "returning (not registered) players are not warned for missing info");
eq(E.warnReasons(P(8, { position: null, age: null })), ["No position", "No age on file"], "reasons list what is missing");
eq(E.warnReasons(P(9)), [], "no reasons when fine");
ok(!E.isWarn(P(10, { player_type: "sub", position: null })), "a sub without a position is not a warning (the form hides it for subs)");
ok(E.isWarn(P(11, { player_type: "sub", position: null, age: null })), "a sub is still warned for a missing age");
eq(E.missingInfo(P(12, { player_type: "sub", position: null, division_requested: null, age: null })), ["division", "age"], "subs are never asked for a position");
eq(E.missingInfo(P(13, { position: null, division_requested: null, age: null })), ["position", "division", "age"], "primary players are asked for all three");
eq(E.missingInfo(P(14, { registered_this_season: false, position: null, age: null })), [], "returning players are not asked");

console.log("sub positions");
eq(E.positionsOf(P(20, { position: "winger" })), ["winger"], "a saved position wins");
eq(E.positionsOf(P(21, { player_type: "sub", position: null, sub_positions: ["center", "winger"] })), ["center", "winger"], "a sub's ticked list is used");
eq(E.positionsOf(P(22, { position: null })), [], "nothing saved means empty");
ok(!E.isWarn(P(23, { position: null, sub_positions: ["goaltender"] })), "a primary with a sub_positions list is not flagged for position");
eq(ids(E.nlSearch("goalies", [P(24, { position: null, sub_positions: ["goaltender"] }), P(25, { position: "center" })])), [24], "smart search finds a sub who can play goalie");

console.log("smart search: payment wording");
const pool = [
  P(1, { payment_status: "paid" }),
  P(2, { payment_status: "pending" }),
  P(3, { payment_status: "pending", position: "center" }),
  P(4, { payment_status: "waived", status: "draft_eligible" }),
];
eq(ids(E.nlSearch("unpaid", pool)), [2, 3], "unpaid = pending only (used to return nobody)");
eq(ids(E.nlSearch("who haven't paid", pool)), [2, 3], "haven't paid = pending");
eq(ids(E.nlSearch("has not yet paid", pool)), [2, 3], "has not yet paid = pending");
eq(ids(E.nlSearch("paid", pool)), [1], "paid = paid only");
eq(ids(E.nlSearch("Gold Open wingers who haven't paid", pool)), [2], "suggestion text returns unpaid wingers");

console.log("smart search: status wording");
eq(ids(E.nlSearch("approved but not draft eligible", pool)), [1, 2, 3], "approved + not draft eligible");
eq(ids(E.nlSearch("draft eligible", pool)), [4], "draft eligible");
eq(ids(E.nlSearch("approved", pool)), [1, 2, 3], "approved");

console.log("smart search: other rules");
const mix = [P(1, { age: 52, skill_tier_reported: "A2" }), P(2, { age: 44, skill_tier_reported: "R1", position: "goaltender" }), P(3, { age: 47, division_requested: "senior_b", player_type: "sub" })];
eq(ids(E.nlSearch("A tier players over 50", mix)), [1], "A tier over 50");
eq(ids(E.nlSearch("all goalies", mix)), [2], "goalies");
eq(ids(E.nlSearch("under 45", mix)), [2], "under 45");
eq(ids(E.nlSearch("senior b", mix)), [3], "senior b");
eq(ids(E.nlSearch("subs", mix)), [3], "subs");
eq(ids(E.nlSearch("", mix)), [1, 2, 3], "empty query returns everyone");
eq(ids(E.nlSearch("F2", mix)), [2], "no rule matches: falls back to name text search");
eq(ids(E.nlSearch("sandbagging warnings", [P(1, { sandbagging_flag: true }), P(2, { position: null }), P(3)])), [1], "sandbagging = flag only");
eq(ids(E.nlSearch("warnings", [P(1, { sandbagging_flag: true }), P(2, { position: null }), P(3)])), [1, 2], "warnings = any warning");

console.log("explain");
eq(E.nlExplain("Gold Open wingers who haven't paid"), ["Unpaid", "Gold Open", "Winger"], "explains what was understood");
eq(E.nlExplain("zzz"), [], "nothing understood = plain text");
eq(E.nlExplain(""), [], "empty");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
