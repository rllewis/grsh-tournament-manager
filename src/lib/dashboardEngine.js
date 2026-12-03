// dashboardEngine.js — pure helpers behind the Dashboard (no React, no network).
// The rule here: a number that cannot be measured is null, and the page shows "—". Never NaN, never a fake 0%.

export const WEIGHTS = { registration: 30, payments: 25, approvals: 25, rosters: 20 };
export const METRIC_LABEL = {
  registration: "Registered vs. minimum needed",
  payments: "Payments settled",
  approvals: "Players approved",
  rosters: "Draft teams ready (roster size + goalie)",
};

/** A finite number or null. */
export const num = (v) => {
  if (v === null || v === undefined || typeof v === "boolean") return null; // Number(null) is 0 — that must never pass as a real zero
  const n = typeof v === "string" && v.trim() === "" ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** "1 day" / "2 days" — pass the plural when it is irregular ("entry" → "entries"). */
export const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || `${one}s`)}`;
export const entriesText = (n) => plural(n, "form entry", "form entries");

/** have/of as a whole percent, capped 0-100, or null when it cannot be measured. */
export function pct(have, of) {
  const h = num(have), o = num(of);
  if (h === null || o === null || o <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((h / o) * 100)));
}

export const fmtPct = (p) => (p === null || p === undefined ? "—" : `${p}%`);

export const bandFor = (score) => (score === null || score === undefined ? "none" : score >= 90 ? "ready" : score >= 70 ? "track" : score >= 50 ? "attention" : "start");
// "Getting started" is calm blue on purpose: a low score early in the season is normal, not an emergency.
// Red is kept for real problems (a failed import, a deadline close with the minimum unmet).
export const BAND = {
  ready:     { label: "Tournament ready", color: "#166534", ring: "#22c55e" },
  track:     { label: "On track",         color: "#1a1a2e", ring: "#1a1a2e" },
  attention: { label: "Needs attention",  color: "#92400E", ring: "#f59e0b" },
  start:     { label: "Getting started",  color: "#1E3A8A", ring: "#3b82f6" },
  none:      { label: "Not scored yet",   color: "#4A4A58", ring: "#D0CEC6" },
};

/** The score is only shown once at least this many measures have something to count. */
export const MIN_MEASURES = 2;

/**
 * Readiness from the server's metric pairs. Measures that are null are left out and the rest re-weighted,
 * so a missing measure can never drag the score to NaN or to a misleading 0.
 * Returns { score|null, scored, basis, total, rows[] } where each row is { key, label, have, of, pct|null, weight }.
 * `scored` is false until MIN_MEASURES measures have data: the page then says "Not scored yet" instead of "0".
 */
export function readiness(metrics) {
  const m = metrics || {};
  const rows = Object.keys(WEIGHTS).map((key) => {
    const v = m[key] || null;
    const have = v ? num(v.have) : null, of = v ? num(v.of) : null;
    return { key, label: METRIC_LABEL[key], have, of, pct: v ? pct(have, of) : null, weight: WEIGHTS[key] };
  });
  const live = rows.filter((r) => r.pct !== null);
  const wsum = live.reduce((s, r) => s + r.weight, 0);
  const score = wsum > 0 ? Math.round(live.reduce((s, r) => s + r.pct * r.weight, 0) / wsum) : null;
  return { score, scored: live.length >= MIN_MEASURES, basis: live.length, total: rows.length, rows };
}

// ── time ──
const parseDb = (s) => { // "YYYY-MM-DD HH:MM:SS" from the database clock; both sides come from the same clock
  if (typeof s !== "string") return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
};

/** "5 min ago" from two database timestamps (so browser clock and time zone never matter). */
export function ago(at, now) {
  const a = parseDb(at), n = parseDb(now);
  if (a === null || n === null) return "";
  const s = Math.max(0, Math.round((n - a) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) { const h = Math.round(s / 3600); return `${h} hour${h === 1 ? "" : "s"} ago`; }
  const d = Math.round(s / 86400); return `${d} day${d === 1 ? "" : "s"} ago`;
}

/** Whole days from `today` (a Date) to a YYYY-MM-DD string, or null. Negative = in the past. */
export function daysUntil(dateStr, today = new Date()) {
  const m = typeof dateStr === "string" && dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const n = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((t - n) / 86400000);
}

export function prettyDate(dateStr) {
  const m = typeof dateStr === "string" && dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

const ACTION_LABEL = {
  player_imported: "Player imported", sync_failed: "Import failed", import_warning: "Import warning", sandbagging_review: "Sandbagging flagged",
  tournament_date_set: "Tournament date", roster_moves: "Roster moves", roster_team_created: "Team added", roster_team_updated: "Team changed",
  roster_plan_saved: "Plan saved", roster_published: "Rosters published", roster_review_link: "Review link", roster_pins: "Pairing rules",
  draft_started: "Draft started", draft_pick: "Draft pick", skill_override: "Tier changed",
};
export const actionLabel = (a) => ACTION_LABEL[a] || String(a || "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

const milestone = (d, key) => ((d && d.milestones) || []).find((m) => m.key === key) || null;

// ── what to do next ──
/**
 * Ordered, plain-language to-do list from the dashboard payload. Most urgent first.
 * Red ("high") is kept for real problems: a failed import, a registration deadline close with the minimum unmet,
 * and — only inside the last 30 days before the tournament — goalie gaps and flags waiting for a decision.
 */
export function nextActions(d, extra = {}, today = new Date()) {
  if (!d) return [];
  const out = [];
  const push = (key, severity, text, page, params) => out.push({ key, severity, text, page, params: params || "" });
  const unsynced = num(extra.unsynced);
  const tdays = daysUntil(d.tournament_date, today);
  const soon = tdays !== null && tdays >= 0 && tdays <= 30;
  const late = soon ? "high" : "medium";

  if (num(d.sync_failures_7d) > 0) push("sync_failed", "high", `${plural(d.sync_failures_7d, "import")} failed this week. Check Recent activity before syncing again.`, "grsh-tm-dashboard", "#activity");
  if (unsynced > 0) push("unsynced", "medium", `${entriesText(unsynced)} ${unsynced === 1 ? "is" : "are"} waiting to be imported.`, "grsh-tm-dashboard", "#sync");
  const close = milestone(d, "registration_closes"), reg0 = d.metrics && d.metrics.registration;
  if (close && reg0 && num(reg0.have) !== null && num(reg0.of) > num(reg0.have)) {
    const cd = daysUntil(close.date, today);
    if (cd !== null && cd <= 14) push("regclose", "high", `Registration ${cd < 0 ? `closed ${plural(-cd, "day")} ago` : cd === 0 ? "closes today" : `closes in ${plural(cd, "day")}`} and you are ${plural(num(reg0.of) - num(reg0.have), "player")} short of the minimum.`, "grsh-tm-players");
  }
  if (!d.tournament_date) push("date", "medium", "Set the tournament date so the countdown and milestones work.", "grsh-tm-dashboard", "#dates");
  const flags = num(d.totals && d.totals.sandbagging_flags);
  if (flags > 0) push("flags", late, `${plural(flags, "sandbagging flag")} waiting for a committee decision.`, "grsh-tm-players");
  const unpaid = num(d.totals && d.totals.unpaid);
  if (unpaid > 0) push("unpaid", "medium", `${plural(unpaid, "player")} still ${unpaid === 1 ? "owes" : "owe"} payment.`, "grsh-tm-players", "?f_pay=pending");
  const reg = num(d.totals && d.totals.registered), appr = d.metrics && d.metrics.approvals ? num(d.metrics.approvals.have) : null;
  if (reg > 0 && appr !== null && reg - appr > 0) push("approve", "medium", `${plural(reg - appr, "player")} not approved yet.`, "grsh-tm-players");
  (d.divisions || []).forEach((v) => {
    if (!v.configured) return;
    const link = `?division=${encodeURIComponent(v.key)}`;
    // Only the draft slots are drafted. Registered-team slots (format "teams" or "both") bring their own rosters.
    // Older payloads have no draft_slots, in which case every planned team is a draft team, as before.
    const ds = num(v.draft_slots) ?? num(v.planned_teams) ?? 0;
    const rs = num(v.reg_slots) ?? 0, inTeams = num(v.full_teams) ?? 0;
    if (v.registered > 0 && ds > 0 && v.teams === 0) push(`teams_${v.key}`, "medium", `${v.label}: no draft teams created yet.`, "grsh-tm-rosters", link);
    const needG = ds > 0 ? (num(v.goalie_need) ?? ds) - v.goalies : 0;
    if (needG > 0 && v.registered > 0) push(`goalies_${v.key}`, late, `${v.label}: needs ${plural(needG, "more goalie")} for ${plural(ds, "draft team")}.`, "grsh-tm-players");
    if (rs > 0 && inTeams < rs) push(`regteams_${v.key}`, "medium", `${v.label}: ${inTeams} of ${plural(rs, "registered team")} ${inTeams === 1 ? "is" : "are"} in.`, "grsh-tm-full-teams", `?div=${encodeURIComponent(v.key)}`);
    if (v.teams > 0 && v.stage === "draft") push(`finish_${v.key}`, "low", `${v.label}: rosters not locked yet (${v.rostered} players on ${plural(v.teams, "team")}).`, "grsh-tm-rosters", link);
    else if (v.teams > 0 && v.stage === "locked") push(`publish_${v.key}`, "low", `${v.label}: rosters are locked — ready to publish.`, "grsh-tm-rosters", link);
  });
  const order = { high: 0, medium: 1, low: 2 };
  return out.map((x, i) => ({ ...x, i })).sort((a, b) => order[a.severity] - order[b.severity] || a.i - b.i).map(({ i, ...x }) => x);
}

/**
 * The little label beside each to-do. A real value beats a vague word: "Closes in 38 days" says more than "Soon".
 * tone: "urgent" (red), "soon" (amber), "calm" (grey).
 */
export function chipFor(a, d, today = new Date()) {
  if (!a) return { label: "", tone: "calm" };
  if (a.key === "regclose") return { label: "Urgent", tone: "urgent" };
  if (/^regteams_/.test(a.key)) {
    const close = milestone(d, "registration_closes");
    if (!close) return { label: "No deadline set", tone: "calm" };
    const n = daysUntil(close.date, today);
    if (n === null) return { label: "No deadline set", tone: "calm" };
    if (n < 0) return { label: `Closed ${plural(-n, "day")} ago`, tone: "urgent" };
    if (n === 0) return { label: "Closes today", tone: "urgent" };
    return { label: `Closes in ${plural(n, "day")}`, tone: n <= 30 ? "soon" : "calm" };
  }
  if (a.severity === "high") return { label: "Urgent", tone: "urgent" };
  if (a.severity === "medium") return { label: "To do", tone: "calm" };
  return { label: "When ready", tone: "calm" };
}

/** Where a division stands against what it needs. */
export function fillState(v) {
  const have = num(v && v.registered) ?? 0, need = num(v && v.min_needed), cap = num(v && v.capacity);
  if (!need || !cap) return { state: "unknown", have, need: null, cap: null, short: null, room: null };
  return { state: have < need ? "short" : have >= cap ? "full" : "ok", have, need, cap, short: Math.max(0, need - have), room: Math.max(0, cap - have) };
}

// ───────────────────────── v2 helpers ─────────────────────────

/** Import status line. "(system)" means nothing to a volunteer, so say what it is. */
export function syncLine(last, now) {
  if (!last) return { text: "No import has run yet", ok: null };
  const who = !last.by || /^system$/i.test(last.by) ? "automatically" : `by ${last.by}`;
  const when = ago(last.at, now);
  return last.ok
    ? { text: `Imported ${who}${when ? ` ${when}` : ""}`, ok: true }
    : { text: `Last import FAILED ${when ? `${when} ` : ""}(${who})`.replace("  ", " "), ok: false };
}

/** Captain teams (registered as a group) and draft teams are different things. Count them apart. */
export function teamCounts(d, key) {
  let captainIn = 0, captainOf = 0, draftMade = 0, draftOf = 0;
  ((d && d.divisions) || []).forEach((v) => {
    if (!v.configured || (key && key !== "all" && v.key !== key)) return;
    const rs = num(v.reg_slots) ?? 0, ds = num(v.draft_slots) ?? (rs ? 0 : num(v.planned_teams) ?? 0);
    captainOf += rs; captainIn += Math.min(num(v.full_teams) ?? 0, rs || (num(v.full_teams) ?? 0));
    draftOf += ds; draftMade += num(v.teams) ?? 0;
  });
  return { captainIn, captainOf, draftMade, draftOf };
}

/** Divisions worth offering as chips: only when there is a real choice. */
export function divisionOptions(d) {
  const list = ((d && d.divisions) || []).filter((v) => v.configured).map((v) => ({ key: v.key, label: v.label }));
  return list.length >= 2 ? list : [];
}

/** Totals for one division (or the whole season for "all"/unknown keys). Flags stay season-wide: the server lists them without a reliable per-division count. */
export function scopedTotals(d, key) {
  const t = (d && d.totals) || {};
  const v = key && key !== "all" ? ((d && d.divisions) || []).find((x) => x.key === key) : null;
  if (!v) return { scoped: false, registered: num(t.registered), unpaid: num(t.unpaid), alternates: num(t.alternates), goalies: num(t.goalies), flags: num(t.sandbagging_flags) };
  return { scoped: true, label: v.label, registered: num(v.registered), unpaid: num(v.unpaid), alternates: num(v.subs), goalies: num(v.goalies), flags: num(t.sandbagging_flags) };
}

const DIV_ACTION = /^(teams|goalies|regteams|finish|publish)_(.+)$/;
const SEASON_WIDE = ["sync_failed", "unsynced", "date", "regclose"];
/** Keep season-wide problems, plus anything about the chosen division. */
export function scopeActions(actions, key) {
  if (!key || key === "all") return actions;
  return (actions || []).filter((a) => SEASON_WIDE.includes(a.key) || (DIV_ACTION.test(a.key) && a.key.match(DIV_ACTION)[2] === key));
}

/**
 * The six number tiles. A zero that cannot be a real zero (nobody has registered, so "nobody owes" proves nothing) is "unknown".
 * tone: "neutral" | "attn" | "unknown". Each tile says where it leads.
 */
export function statTiles(d, sync, opts = {}) {
  const key = opts.division || "all";
  const tt = scopedTotals(d, key), cnt = teamCounts(d, key), dErr = !!opts.dashErr, sErr = !!opts.syncErr;
  const none = tt.registered === 0, suffix = tt.scoped ? " (all divisions)" : "";
  const un = sync ? num(sync.unsynced) : null, total = sync ? num(sync.total_entries) : null;
  const tile = (o) => ({ tone: "neutral", ...o });
  return [
    tile({ id: "entries", label: "New form entries", value: sErr ? null : un, sub: sErr ? "could not load" : un > 0 ? `of ${total} total · press Sync${suffix}` : total ? `all ${total} imported${suffix}` : `none yet${suffix}`, onClick: "sync", tone: un > 0 ? "attn" : "neutral" }),
    tile({ id: "registered", label: "Registered players", value: dErr ? null : tt.registered, sub: dErr ? "could not load" : "counted toward the tournament", page: "grsh-tm-players", params: `?f_scope=registered${tt.scoped ? `&f_div=${encodeURIComponent(key)}` : ""}` }),
    tile({ id: "captain", label: "Captain teams in", value: dErr ? null : cnt.captainOf > 0 ? `${cnt.captainIn} of ${cnt.captainOf}` : null, sub: dErr ? "could not load" : cnt.captainOf > 0 ? "teams signed up as a group" : "none expected (see Settings)", page: "grsh-tm-full-teams", params: tt.scoped ? `?div=${encodeURIComponent(key)}` : "", tone: cnt.captainOf > 0 && cnt.captainIn < cnt.captainOf ? "attn" : "neutral" }),
    tile({ id: "unpaid", label: "Unpaid", value: dErr || none ? null : tt.unpaid, sub: dErr ? "could not load" : none ? "Nothing to check until players are registered" : tt.unpaid > 0 ? "payment still pending" : "nobody owes", page: "grsh-tm-players", params: `?f_pay=pending${tt.scoped ? `&f_div=${encodeURIComponent(key)}` : ""}`, tone: tt.unpaid > 0 ? "attn" : none ? "unknown" : "neutral" }),
    tile({ id: "alternates", label: "Alternates", value: dErr ? null : tt.alternates, sub: dErr ? "could not load" : "signed up as subs", page: "grsh-tm-alternates" }),
    tile({ id: "flags", label: "Sandbagging flags", value: dErr || (none && !tt.scoped) ? null : tt.flags, sub: dErr ? "could not load" : none && !tt.scoped ? "Nothing to check until players are registered" : tt.flags > 0 ? `need a committee decision${suffix}` : `none to review${suffix}`, page: "grsh-tm-players", tone: tt.flags > 0 ? "attn" : none && !tt.scoped ? "unknown" : "neutral" }),
  ];
}

/** One row per division for the fill board. */
export function fillBoard(d) {
  return ((d && d.divisions) || []).filter((v) => v.configured).map((v) => {
    const f = fillState(v), rs = num(v.reg_slots) ?? 0, ds = num(v.draft_slots) ?? (rs ? 0 : num(v.planned_teams) ?? 0);
    const teamsOnly = v.format === "teams" || (ds === 0 && rs > 0);
    return { key: v.key, label: v.label, color: v.color, teamsOnly, registered: f.have, need: f.need, cap: f.cap, state: teamsOnly ? "n/a" : f.state, short: f.short, captainIn: num(v.full_teams) ?? 0, captainOf: rs };
  });
}

/** Key dates split into what is still ahead and what is done, each with a plain status word. */
export function splitMilestones(ms, today = new Date()) {
  const rows = (ms || []).map((m) => { const dd = daysUntil(m.date, today); return { ...m, days: dd, status: dd === null ? "upcoming" : dd < 0 ? "done" : dd === 0 ? "today" : "upcoming" }; });
  return { upcoming: rows.filter((r) => r.status !== "done"), past: rows.filter((r) => r.status === "done") };
}

/** Position of "today" on a line from the first to the last date, 0–100, or null when it cannot be drawn. */
export function timelineSpan(ms, today = new Date()) {
  const ds = (ms || []).map((m) => m.date).filter((x) => daysUntil(x, today) !== null).sort();
  if (ds.length < 2) return null;
  const toN = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const a = toN(ds[0]), b = toN(ds[ds.length - 1]), n = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const at = (x) => Math.max(0, Math.min(100, ((toN(x) - a) / (b - a)) * 100));
  return { today: Math.max(0, Math.min(100, ((n - a) / (b - a)) * 100)), points: (ms || []).filter((m) => ds.includes(m.date)).map((m) => ({ ...m, at: at(m.date) })) };
}

/** What a tournament-date change will do. The other dates come from Settings, so they do not move. */
export function dateChangeNote(oldDate, newDate, today = new Date()) {
  const a = daysUntil(oldDate, today), b = daysUntil(newDate, today);
  if (b === null) return newDate === "" && a !== null ? "The countdown and the tournament line in Key dates will disappear." : "";
  if (a === null) return `The countdown will start at ${plural(b, "day")}.`;
  if (a === b) return "";
  return `The countdown changes from ${plural(a, "day")} to ${plural(b, "day")}. Registration and draft dates come from Settings and do not move.`;
}

/**
 * Registrations so far. A plain fact first; a rough projection only once there is enough to project from
 * (at least 14 days and 10 entries), because "2 in 16 days" would give a silly forecast.
 */
export function paceLine(d, totalEntries, today = new Date()) {
  const opens = milestone(d, "registration_opens"), entries = num(totalEntries);
  if (!opens || entries === null) return null;
  const n = daysUntil(opens.date, today);
  if (n === null || n >= 0) return null;
  const days = -n, reg = d.metrics && d.metrics.registration, min = reg ? num(reg.of) : null;
  const fact = `${entriesText(entries)} in ${plural(days, "day")} since registration opened${min ? ` · ${min} players needed` : ""}.`;
  if (days >= 14 && entries >= 10 && min && entries < min) {
    const perWeek = entries / (days / 7), weeks = Math.ceil((min - entries) / perWeek);
    return { kind: "projection", text: `${fact} Rough pace: about ${Math.round(perWeek * 10) / 10} a week, so about ${plural(weeks, "more week")} to reach ${min}.` };
  }
  return { kind: "fact", text: fact };
}

/** Counts-only text for the committee. No names, no emails: safe to paste or print. */
export function committeeBrief(d, sync, today = new Date()) {
  if (!d) return "";
  const L = [], t = d.totals || {}, reg = d.metrics && d.metrics.registration, cnt = teamCounts(d, "all");
  L.push(`${d.season ? `Season ${d.season.year}` : "Season"} status, ${prettyDate(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`)}`);
  const td = daysUntil(d.tournament_date, today);
  L.push(td === null ? "Tournament date: not set." : `Tournament: ${prettyDate(d.tournament_date)} (${td >= 0 ? `${plural(td, "day")} to go` : `${plural(-td, "day")} ago`}).`);
  L.push(`Registered players: ${num(t.registered) ?? "—"}${reg ? ` of ${reg.of} minimum${num(reg.capacity) ? ` (cap ${reg.capacity})` : ""}` : ""}.`);
  if (sync && num(sync.unsynced) > 0) L.push(`Form entries waiting to be imported: ${num(sync.unsynced)}.`);
  L.push(num(t.registered) > 0 ? `Unpaid: ${num(t.unpaid) ?? "—"}. Alternates: ${num(t.alternates) ?? "—"}. Sandbagging flags: ${num(t.sandbagging_flags) ?? "—"}.` : "Payments and flags: nothing to check until players are registered.");
  if (cnt.captainOf > 0) L.push(`Captain teams in: ${cnt.captainIn} of ${cnt.captainOf}.`);
  if (cnt.draftOf > 0) L.push(`Draft teams created: ${cnt.draftMade} of ${cnt.draftOf}.`);
  fillBoard(d).forEach((r) => L.push(`- ${r.label}: ${r.teamsOnly ? `${r.captainIn} of ${r.captainOf} captain teams in` : `${r.registered} players${r.need ? `, minimum ${r.need}${r.short ? `, ${r.short} short` : ""}` : ""}${r.captainOf ? `, ${r.captainIn} of ${r.captainOf} captain teams in` : ""}`}.`));
  const next = nextActions(d, { unsynced: sync ? sync.unsynced : null }, today).slice(0, 3);
  if (next.length) { L.push("Next up:"); next.forEach((a, i) => L.push(`${i + 1}. ${a.text}`)); } else L.push("Nothing needs attention right now.");
  return L.join("\n");
}

/**
 * The import line, plus whatever WP Mail SMTP shows in the WordPress toolbar. Publish emails go out through WordPress mail,
 * and this plugin does not record mail failures, so "unknown" is a real answer and never shown as green.
 * `mail` is { found: boolean, count: number|null } read from the toolbar by the page.
 */
export function mailHealth(mail) {
  if (!mail || !mail.found) return { tone: "unknown", text: "Email: not checked here. Send a test email from Settings before you publish." };
  if (num(mail.count) > 0) return { tone: "warn", text: `Email: WP Mail SMTP is showing ${plural(mail.count, "warning")}. Open it before you publish rosters.` };
  return { tone: "info", text: "Email: WP Mail SMTP shows no warnings. That does not prove delivery; a test email in Settings does." };
}

/** Which of the freshly imported rows are new, comparing the "recent imports" list before and after a sync. */
export function newImports(before, after) {
  const seen = new Set((before || []).map((r) => r.id));
  return (after || []).filter((r) => !seen.has(r.id));
}

/** One short reason per skipped entry from POST /sync. */
export function skipReasons(errors, max = 3) {
  return (Array.isArray(errors) ? errors : []).slice(0, max).map((e) => {
    const list = Array.isArray(e && e.errors) ? e.errors : [e && e.errors];
    return `Entry ${e && e.entry_id}: ${list.filter(Boolean).map((x) => (typeof x === "string" ? x : (x && (x.message || x.error)) || JSON.stringify(x))).join("; ") || "no reason given"}`;
  });
}
