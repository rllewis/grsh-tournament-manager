import assert from "node:assert/strict";
import * as I from "./.build/playerInsights.mjs";

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log("FAIL", name, "\n ", e.message); } };
const NOW = new Date("2026-12-10T12:00:00");
const ago = (d) => new Date(NOW.getTime() - d * 86400000).toISOString().slice(0, 19).replace("T", " ");

console.log("insights: dates and rules");
t("parseWhen reads MySQL time", () => assert.equal(I.parseWhen("2026-12-01 08:00:00").getFullYear(), 2026));
t("parseWhen null on junk", () => { assert.equal(I.parseWhen(""), null); assert.equal(I.parseWhen("nope"), null); });
t("imported record by notes", () => assert.ok(I.isImportedRecord({ notes: "Created from historical import" })));
t("form registration excludes imports", () => {
  assert.ok(I.isFormRegistration({ registered_at: ago(2) }));
  assert.ok(!I.isFormRegistration({ registered_at: ago(2), imported_at: ago(2) }));
  assert.ok(!I.isFormRegistration({ registered_at: ago(2), notes: "historical import" }));
  assert.ok(!I.isFormRegistration({ registered_at: ago(2), registered_this_season: false }));
});
t("invitedNotOpened needs 7 days, no open, not registered", () => {
  const p = { id: 1, registered_this_season: false };
  assert.ok(I.invitedNotOpened(p, { 1: { sent_at: ago(8), opened_at: null } }, NOW));
  assert.ok(!I.invitedNotOpened(p, { 1: { sent_at: ago(3), opened_at: null } }, NOW));
  assert.ok(!I.invitedNotOpened(p, { 1: { sent_at: ago(9), opened_at: ago(8) } }, NOW));
  assert.ok(!I.invitedNotOpened(p, {}, NOW));
  assert.ok(!I.invitedNotOpened({ id: 1 }, { 1: { sent_at: ago(9) } }, NOW));
});
t("unpaidForDays ignores waived and recent", () => {
  assert.ok(I.unpaidForDays({ payment_status: "pending", registered_at: ago(8) }, NOW));
  assert.ok(!I.unpaidForDays({ payment_status: "pending", registered_at: ago(2) }, NOW));
  assert.ok(!I.unpaidForDays({ payment_status: "waived", registered_at: ago(20) }, NOW));
  assert.ok(!I.unpaidForDays({ payment_status: "pending" }, NOW));
});

console.log("insights: timeline");
t("timeline orders and labels", () => {
  const ev = I.playerTimeline({ registered_at: ago(1), payment_status: "paid", payment_method: "card", amount_paid: 150 }, { sent_at: ago(5), opened_at: ago(4), send_count: 1, open_count: 1 });
  assert.deepEqual(ev.map((e) => e.kind), ["invite", "invite", "register", "pay"]);
  assert.match(ev[3].label, /Paid by card/);
  assert.equal(ev[3].when, null);
});
t("timeline marks imports", () => {
  const ev = I.playerTimeline({ registered_at: ago(1), imported_at: ago(1), notes: "x" }, null);
  assert.equal(ev[0].kind, "import");
});
t("timeline empty for bare returning player", () => assert.equal(I.playerTimeline({ registered_this_season: false }, null).length, 0));

console.log("insights: division health");
const mk = (n, extra) => Array.from({ length: n }, (_, i) => ({ id: i + (extra.base || 0), division_requested: extra.div, registered_at: ago(extra.age ?? 30), payment_status: "paid", position: "forward", ...extra.p }));
t("pace projects a fill date from recent form sign-ups", () => {
  const players = [...mk(10, { div: "45A", age: 30, base: 0 }), ...mk(7, { div: "45A", age: 3, base: 100 })];
  const h = I.divisionHealth({ players, caps: { "45A": 48 }, order: ["45A"], labels: { "45A": "45A" }, now: NOW })[0];
  assert.equal(h.registered, 17);
  assert.equal(h.recent, 7);
  assert.equal(h.projection.kind, "date");
  assert.equal(h.projection.days, Math.ceil(31 / (7 / 14)));
});
t("too few recent sign-ups gives no projection", () => {
  const h = I.divisionHealth({ players: mk(10, { div: "45A", age: 30 }), caps: { "45A": 48 }, order: ["45A"], now: NOW })[0];
  assert.equal(h.projection.kind, "unknown");
});
t("imports never count as pace", () => {
  const imp = mk(20, { div: "45A", age: 1, p: { imported_at: ago(1) } });
  const h = I.divisionHealth({ players: imp, caps: { "45A": 48 }, order: ["45A"], now: NOW })[0];
  assert.equal(h.recent, 0);
});
t("flags: over cap, no goalie, filling fast, unpaid", () => {
  const players = mk(50, { div: "45A", age: 30, p: { payment_status: "pending" } });
  const h = I.divisionHealth({ players, caps: { "45A": 48 }, order: ["45A"], now: NOW })[0];
  const txt = h.flags.map((f) => f.text).join("|");
  assert.match(txt, /Over capacity by 2/);
  assert.match(txt, /No goalies/);
  assert.match(txt, /50 not paid/);
  assert.ok(!/Filling fast/.test(txt), "over cap is not 'filling fast'");
});
t("full division", () => {
  const h = I.divisionHealth({ players: mk(48, { div: "45A", p: { position: "goaltender" } }), caps: { "45A": 48 }, order: ["45A"], now: NOW })[0];
  assert.equal(h.projection.kind, "full");
  assert.equal(h.pct, 100);
});
t("no cap set", () => {
  const h = I.divisionHealth({ players: mk(3, { div: "Gold" }), caps: {}, order: ["Gold"], now: NOW })[0];
  assert.equal(h.projection.kind, "none");
  assert.equal(h.pct, null);
});
t("returning players are not counted as registered", () => {
  const players = [{ id: 1, division_requested: "45A", registered_this_season: false, position: "goaltender" }];
  assert.equal(I.divisionHealth({ players, caps: { "45A": 48 }, order: ["45A"], now: NOW })[0].registered, 0);
});

t("team-based divisions get no cap, pace or goalie warning", () => {
  const h = I.divisionHealth({ players: mk(6, { div: "gold" }), caps: { gold: 30 }, order: ["gold"], teamOnly: ["gold"], now: NOW })[0];
  assert.equal(h.teamOnly, true);
  assert.equal(h.flags.length, 0);
  assert.equal(h.projection.kind, "teams");
  assert.equal(h.pct, null);
});

console.log("insights: recipients");
t("recipientEmails dedupes and drops blanks", () => {
  assert.deepEqual(I.recipientEmails([{ email: "A@x.com" }, { email: "a@x.com " }, { email: "" }, {}]), ["a@x.com"]);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
