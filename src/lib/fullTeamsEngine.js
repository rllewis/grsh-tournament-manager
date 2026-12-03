// Full Team Rosters (admin list): status words, filtering, sorting and the bulk-remove plan.
// Pure functions only (tested in tests/js/fullTeamsEngine.test.mjs).

export const STATUS_LABELS = {
  not_submitted: "Not submitted",
  sent_back: "Sent back",
  submitted: "Submitted",
  under_review: "Under review",
  approved: "Approved",
  change_pending: "Change requested",
};

/** One status per team, so the list never shows two competing pills. */
export function statusOf(team) {
  const rs = team && team.review_status ? String(team.review_status) : "";
  let key;
  if (!team || !team.draft_locked) key = rs === "changes_requested" ? "sent_back" : "not_submitted";
  else if (rs === "under_review") key = "under_review";
  else if (rs === "approved") key = "approved";
  else if (rs === "change_pending") key = "change_pending";
  else key = "submitted";
  return { key, label: STATUS_LABELS[key] };
}

const norm = (s) => String(s == null ? "" : s).trim().toLowerCase();

/** Search box: name, captain, captain email, division. */
export function matchesQuery(team, q) {
  const needle = norm(q);
  if (!needle) return true;
  return [team.name, team.captain_name, team.captain_email, team.division_label]
    .some((v) => norm(v).includes(needle));
}

export const SORTS = [
  { key: "division", label: "Division, then name" },
  { key: "name", label: "Name A to Z" },
  { key: "newest", label: "Newest first" },
  { key: "players_low", label: "Fewest players first" },
];

const byName = (a, b) => norm(a.name).localeCompare(norm(b.name));

/** f = { q, division, status, show: "all" | "test" | "real", sort }. Returns a new array. */
export function filterAndSort(teams, f = {}) {
  const list = (Array.isArray(teams) ? teams : []).filter((t) => {
    if (!matchesQuery(t, f.q)) return false;
    if (f.division && f.division !== "all" && t.division !== f.division) return false;
    if (f.status && f.status !== "all" && statusOf(t).key !== f.status) return false;
    if (f.attn && f.attn !== "all" && !attentionOf(t).includes(f.attn)) return false;
    if (f.show === "test" && !t.looks_test) return false;
    if (f.show === "real" && t.looks_test) return false;
    return true;
  });
  const sorters = {
    name: byName,
    newest: (a, b) => (norm(b.created_at) > norm(a.created_at) ? 1 : norm(b.created_at) < norm(a.created_at) ? -1 : byName(a, b)),
    players_low: (a, b) => (a.player_count - b.player_count) || byName(a, b),
    division: (a, b) => norm(a.division_label).localeCompare(norm(b.division_label)) || byName(a, b),
  };
  return list.sort(sorters[f.sort] || sorters.division);
}

/** Numbers for the one-line summary under the page title. */
export function summarize(teams) {
  const list = Array.isArray(teams) ? teams : [];
  return {
    total: list.length,
    notSubmitted: list.filter((t) => statusOf(t).key === "not_submitted").length,
    needReview: list.filter((t) => ["submitted", "change_pending"].includes(statusOf(t).key)).length,
    looksTest: list.filter((t) => t.looks_test).length,
    duplicates: list.filter((t) => Array.isArray(t.duplicates) && t.duplicates.length > 0).length,
  };
}

export function testTeamIds(teams) {
  return (Array.isArray(teams) ? teams : []).filter((t) => t.looks_test).map((t) => t.id);
}

/**
 * What a bulk remove would do with the picked teams. Only teams Captain Sync's bulk delete accepts
 * (no players, no payment, no deposit entry, no history) are removable; the rest are kept with the
 * reason, and are removed one at a time from their own page where the full impact is shown.
 */
export function bulkPlan(teams, selectedIds) {
  const picked = new Set(selectedIds || []);
  const removable = [], kept = [];
  (Array.isArray(teams) ? teams : []).forEach((t) => {
    if (!picked.has(t.id)) return;
    const removal = t.cleanup && t.cleanup.removal;
    if (removal && removal.bulk_allowed) removable.push({ id: t.id, name: t.name });
    else kept.push({
      id: t.id, name: t.name,
      reasons: removal && removal.reasons && removal.reasons.length ? removal.reasons : ["its removal details could not be read"],
    });
  });
  return { removable, kept };
}

/** The remove dialog's confirm button: reason, exact team name, and the tick when the team holds players or money. */
export function canConfirmRemove({ reason, typedName, teamName, needsAck, acknowledged }) {
  if (String(reason || "").trim().length < 3) return false;
  if (norm(typedName) !== norm(teamName) || norm(teamName) === "") return false;
  if (needsAck && !acknowledged) return false;
  return true;
}

/** "7/11" style waiver text, "—" when the roster is empty so an empty team is not shown as 0/0 failures. */
export function waiverText(team) {
  const total = Number(team && team.waivers_total) || 0;
  if (total === 0) return "—";
  return `${Number(team.waivers_signed) || 0}/${total}`;
}

export function waiversComplete(team) {
  const total = Number(team && team.waivers_total) || 0;
  return total > 0 && Number(team.waivers_signed) === total;
}

/** Short reason text for the Test? badge tooltip. */
export function testReason(team) {
  const flags = (team && team.test_flags) || [];
  const parts = [];
  if (flags.includes("test_name")) parts.push('a name with "test", "demo" or similar');
  if (flags.includes("alias_email")) parts.push("a captain email with a + alias");
  return parts.length ? `Looks like test data: ${parts.join(" and ")}.` : "";
}

export function duplicateText(team) {
  const d = (team && team.duplicates) || [];
  if (!d.length) return "";
  return d.map((o) => `${o.same_division ? "same division" : o.division_label}${o.captain_name ? ", captain " + o.captain_name : ""}`).join("; ");
}

// ─── v2: what needs attention, readiness, overlap, chase list ───────────────────────────────

/** Things an admin has to chase on one team. Only keys the page filters on. */
export function attentionOf(team) {
  const t = team || {};
  const out = [];
  if ((Number(t.player_count) || 0) < (Number(t.min_players) || 0)) out.push("short");
  if ((Number(t.goalie_count) || 0) < 1) out.push("no_goalie");
  const wt = Number(t.waivers_total) || 0;
  if (wt > 0 && (Number(t.waivers_signed) || 0) < wt) out.push("waivers");
  if (!t.payment || t.payment.key === "none") out.push("no_deposit");
  return out;
}

export const ATTENTION_LABELS = {
  short: "Short of minimum players",
  no_goalie: "No goalie",
  waivers: "Waivers missing",
  no_deposit: "No deposit",
};

export function attentionCounts(teams) {
  const c = { short: 0, no_goalie: 0, waivers: 0, no_deposit: 0 };
  (Array.isArray(teams) ? teams : []).forEach((t) => attentionOf(t).forEach((k) => { c[k]++; }));
  return c;
}

/** Division chips: [{key,label,n}] in first-seen order. */
export function divisionCounts(teams) {
  const out = [];
  (Array.isArray(teams) ? teams : []).forEach((t) => {
    const hit = out.find((d) => d.key === t.division);
    if (hit) hit.n++; else out.push({ key: t.division, label: t.division_label, n: 1 });
  });
  return out;
}

/** Strip under the title. Players and short rosters are counted over real teams only when hideTest is true. */
export function stripNumbers(teams) {
  const list = Array.isArray(teams) ? teams : [];
  const a = attentionCounts(list);
  return {
    teams: list.length,
    players: list.reduce((n, t) => n + (Number(t.player_count) || 0), 0),
    short: a.short,
    noGoalie: a.no_goalie,
    waiversOpen: a.waivers,
    noDeposit: a.no_deposit,
    approved: list.filter((t) => statusOf(t).key === "approved").length,
  };
}

/** "9 of 12" with the minimum named only when the team is under it, so the normal case stays quiet. */
export function playersText(team) {
  const n = Number(team && team.player_count) || 0, max = Number(team && team.max_players) || 0, min = Number(team && team.min_players) || 0;
  const base = max > 0 ? `${n} of ${max}` : String(n);
  return { text: base, under: min > 0 && n < min, minText: min > 0 && n < min ? `needs ${min - n} more (min ${min})` : "" };
}

/** Readiness for scheduling: five plain checks, each with the reason when it fails. */
export function teamReadiness(team) {
  const t = team || {};
  const att = attentionOf(t);
  const items = [
    { key: "size", ok: !att.includes("short"), text: att.includes("short") ? `${Math.max(0, (Number(t.min_players) || 0) - (Number(t.player_count) || 0))} more player(s) needed` : "Enough players" },
    { key: "goalie", ok: !att.includes("no_goalie"), text: att.includes("no_goalie") ? "No goalie yet" : "Has a goalie" },
    { key: "waivers", ok: (Number(t.waivers_total) || 0) > 0 && !att.includes("waivers"), text: (Number(t.waivers_total) || 0) === 0 ? "No players to sign waivers" : att.includes("waivers") ? `${(Number(t.waivers_total) || 0) - (Number(t.waivers_signed) || 0)} waiver(s) missing` : "All waivers signed" },
    { key: "deposit", ok: !att.includes("no_deposit"), text: att.includes("no_deposit") ? "No deposit recorded" : (t.payment && t.payment.label) || "Deposit recorded" },
    { key: "review", ok: statusOf(t).key === "approved", text: statusOf(t).key === "approved" ? "Approved" : `Review: ${statusOf(t).label}` },
  ];
  const okN = items.filter((i) => i.ok).length;
  return { items, ok: okN, total: items.length, pct: Math.round((okN / items.length) * 100) };
}

/**
 * Players who appear on more than one captain team, matched by email. `detail` is { [teamId]: team-with-players }.
 * Returns [{ email, name, teams:[{id,name}] }]; players without an email are skipped (a name alone is not proof).
 */
export function duplicatePlayers(detail) {
  const seen = {};
  Object.values(detail || {}).forEach((t) => {
    (t && t.players ? t.players : []).forEach((p) => {
      const e = norm(p.email);
      if (!e) return;
      (seen[e] = seen[e] || { email: e, name: `${p.first_name || ""} ${p.last_name || ""}`.trim(), teams: [] }).teams.push({ id: t.id, name: t.name });
    });
  });
  return Object.values(seen).filter((x) => new Set(x.teams.map((t) => t.id)).size > 1);
}

/** Show an address without handing it to anyone looking over a shoulder: a***@example.com. */
export function maskEmail(email) {
  const s = String(email || ""), at = s.indexOf("@");
  if (at < 1) return s;
  return `${s[0]}***${s.slice(at)}`;
}

/** Captains whose team has not been submitted (not submitted or sent back), for a review-only list. Nothing is sent from here. */
export function chaseList(teams) {
  return (Array.isArray(teams) ? teams : [])
    .filter((t) => ["not_submitted", "sent_back"].includes(statusOf(t).key) && !t.looks_test)
    .map((t) => ({ id: t.id, team: t.name, division: t.division_label, captain: t.captain_name || "", email: t.captain_email || "", status: statusOf(t).label }));
}

/** Plain text for pasting into a spreadsheet or Constant Contact: one captain per line. */
export function chaseText(rows) {
  return (rows || []).map((r) => [r.captain || "(no captain name)", r.email || "(no email)", r.team, r.division, r.status].join("\t")).join("\n");
}

/** Captain Sync's expected-vs-registered rows, reduced to the divisions that take captain teams. */
export function expectedRows(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => r && r.format !== "draft" && r.expected !== null && r.expected !== undefined)
    .map((r) => ({ key: r.key, label: r.label, expected: r.expected, actual: r.actual, delta: r.actual - r.expected,
      text: r.actual === r.expected ? `${r.label}: all ${r.expected} teams registered` : r.actual < r.expected ? `${r.label}: ${r.actual} of ${r.expected} teams registered (${r.expected - r.actual} to go)` : `${r.label}: ${r.actual} teams for ${r.expected} slots (${r.actual - r.expected} too many)` }));
}

/** One line about the Recently removed list, newest first. */
export function removedSummary(items) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return "";
  const last = [...list].sort((a, b) => String(b.removed_at || "").localeCompare(String(a.removed_at || "")))[0];
  const when = last.removed_at ? String(last.removed_at).slice(0, 10) : "";
  return `${list.length} team${list.length === 1 ? " was" : "s were"} removed. Last removal${when ? " " + when : ""}${last.removed_by ? " by " + last.removed_by : ""}.`;
}

/** Filters <-> URL, so a filtered view can be bookmarked or sent to the committee. No database. */
const URL_KEYS = { q: "q", division: "div", status: "st", show: "show", sort: "sort", attn: "need" };
const DEFAULTS = { q: "", division: "all", status: "all", show: "all", sort: "division", attn: "all" };
export function encodeFilters(f) {
  const p = new URLSearchParams();
  Object.keys(URL_KEYS).forEach((k) => { if (f && f[k] && f[k] !== DEFAULTS[k]) p.set(URL_KEYS[k], f[k]); });
  return p.toString();
}
export function decodeFilters(search) {
  const p = new URLSearchParams(String(search || "").replace(/^\?/, ""));
  const out = { ...DEFAULTS };
  Object.keys(URL_KEYS).forEach((k) => { const v = p.get(URL_KEYS[k]); if (v) out[k] = v; });
  return out;
}
