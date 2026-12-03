// Players page helpers: one definition of "warning" and the plain-language ("Smart") search.
// Pure functions only (tested in tests/js/playerSearch.test.mjs). Runs entirely in the browser:
// nothing typed into Smart search is sent anywhere.
import { computeScore } from "./playerScoring";

export const isRegistered = (p) => p.registered_this_season !== false;

export const isSub = (p) => p.player_type === "sub";

/** Positions to show for a player: the single saved position, else the list a sub ticked on the form. */
export const positionsOf = (p) => (p.position ? [p.position] : Array.isArray(p.sub_positions) ? p.sub_positions : []);

/** What is blank on a current-season registrant. Subs are never asked for a position: the form hides it for them. */
export const missingInfo = (p) => {
  if (!isRegistered(p)) return [];
  const out = [];
  if (positionsOf(p).length === 0 && !isSub(p)) out.push("position");
  if (!p.division_requested) out.push("division");
  if (!p.age) out.push("age");
  return out;
};

/** A current-season registrant with no position (subs excepted), division or age on file. */
export const needsInfo = (p) => missingInfo(p).length > 0;

/** Asked for 45A but is under 45. */
export const ageBad = (p) => p.division_requested === "45a" && !!p.age && Number(p.age) < 45;

/** The single definition of "warning" used by the Warnings chip, the filter, the row icon and the search. */
export const isWarn = (p) => !!p.sandbagging_flag || needsInfo(p) || ageBad(p);

/** Plain-English reasons a row is flagged (for tooltips and screen readers). */
export function warnReasons(p) {
  const r = [];
  if (p.sandbagging_flag) r.push("Sandbagging review: tier and division don't match");
  const miss = missingInfo(p);
  if (miss.includes("division")) r.push("No division");
  if (miss.includes("position")) r.push("No position");
  if (miss.includes("age")) r.push("No age on file");
  if (ageBad(p)) r.push(`Age ${p.age} is under 45 for 45A`);
  return r;
}

const score = (p) => computeScore(p.skill_tier_reported, p.years_experience, p.committee_score_adjustment);
const NOT_PAID = /\b(?:unpaid|pending)\b|\b(?:haven'?t|hasn'?t|have not|has not|not|yet to|didn'?t)\s+(?:yet\s+)?paid\b/i;

// Each entry: re (what to look for), label (what we tell the admin we understood), test (who matches).
export const NL_PATTERNS = [
  { re: /\b([a-c]|r)\s*tier\b/i, label: (m) => `${m[1].toUpperCase()} tier`, test: (m, p) => (p.skill_tier_reported || "").toLowerCase().startsWith(m[1].toLowerCase()) },
  { re: NOT_PAID, label: () => "Unpaid", test: (_, p) => p.payment_status === "pending" },
  { re: /(?<!\byet\s)(?<!\b(?:haven'?t|hasn'?t|not|didn'?t)\s)\bpaid\b/i, label: () => "Paid", test: (_, p) => p.payment_status === "paid" },
  { re: /gold[\s-]*open/i, label: () => "Gold Open", test: (_, p) => p.division_requested === "gold_open" },
  { re: /\b45\s*a\b/i, label: () => "45A", test: (_, p) => p.division_requested === "45a" },
  { re: /senior\s+b\b/i, label: () => "Senior B", test: (_, p) => p.division_requested === "senior_b" },
  { re: /senior\s+c\b/i, label: () => "Senior C", test: (_, p) => p.division_requested === "senior_c" },
  { re: /\bwomen'?s?\b/i, label: () => "Women's", test: (_, p) => p.division_requested === "womens" },
  { re: /\bwingers?\b/i, label: () => "Winger", test: (_, p) => positionsOf(p).includes("winger") },
  { re: /\bdefen/i, label: () => "Defense", test: (_, p) => positionsOf(p).includes("defenseman") },
  { re: /\bcenters?\b/i, label: () => "Center", test: (_, p) => positionsOf(p).includes("center") },
  { re: /\bgoalies?\b|\bgoaltenders?\b/i, label: () => "Goalie", test: (_, p) => positionsOf(p).includes("goaltender") },
  { re: /\bsandbag/i, label: () => "Sandbagging flag", test: (_, p) => !!p.sandbagging_flag },
  { re: /\bwarnings?\b/i, label: () => "Any warning", test: (_, p) => isWarn(p) },
  { re: /\bnot\s+approved\b/i, label: () => "Not approved", test: (_, p) => p.status !== "approved" },
  { re: /(?<!\bnot\s)\bapproved\b/i, label: () => "Approved", test: (_, p) => p.status === "approved" },
  { re: /\bnot\s+draft[\s-]*eligible\b/i, label: () => "Not draft eligible", test: (_, p) => p.status !== "draft_eligible" },
  { re: /(?<!\bnot\s)\bdraft[\s-]*eligible\b/i, label: () => "Draft eligible", test: (_, p) => p.status === "draft_eligible" },
  { re: /(?<!\bnot\s)(?<!\bun)\bregistered\b/i, label: () => "Registered", test: (_, p) => p.status === "registered" },
  { re: /\breturning\b/i, label: () => "Returning", test: (_, p) => p.history_seasons > 0 },
  { re: /\bnew\s+players?\b/i, label: () => "New player", test: (_, p) => p.history_seasons === 0 },
  { re: /\bover\s+(\d+)\b/i, label: (m) => `Age over ${m[1]}`, test: (m, p) => parseInt(p.age || 0, 10) > parseInt(m[1], 10) },
  { re: /\bunder\s+(\d+)\b/i, label: (m) => `Age under ${m[1]}`, test: (m, p) => parseInt(p.age || 0, 10) < parseInt(m[1], 10) },
  { re: /\bscore\D*?(\d+(?:\.\d+)?)/i, label: (m) => `Score ${m[1]}+`, test: (m, p) => score(p) >= parseFloat(m[1]) },
  { re: /\bincomplete\b/i, label: () => "Missing info", test: (_, p) => needsInfo(p) },
  { re: /\bsubs?\b|\balternates?\b/i, label: () => "Sub", test: (_, p) => p.player_type === "sub" },
];

/** Which rules a query switches on, in plain words. Empty means "plain text search". */
export function nlExplain(query) {
  const q = String(query || "").trim();
  if (!q) return [];
  return NL_PATTERNS.map((x) => { const m = q.match(x.re); return m ? x.label(m) : null; }).filter(Boolean);
}

/** Smart search. If no rule matches, falls back to a plain name/email/tier text match. */
export function nlSearch(query, players) {
  const q = String(query || "").trim();
  if (!q) return players;
  const rules = NL_PATTERNS.map((x) => { const m = q.match(x.re); return m ? (p) => x.test(m, p) : null; }).filter(Boolean);
  if (!rules.length) {
    const needle = q.toLowerCase();
    return players.filter((p) => `${p.first_name} ${p.last_name} ${p.email} ${p.skill_tier_reported}`.toLowerCase().includes(needle));
  }
  return players.filter((p) => rules.every((fn) => fn(p)));
}
