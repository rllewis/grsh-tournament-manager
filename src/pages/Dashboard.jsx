// Dashboard.jsx — v4
// Every number on this page comes from the server (GET /dashboard and GET /sync/status). There is no mock data:
// if something cannot be measured it shows "—", and if a request fails the card says so and offers a retry.
//
// v4 (design review): calm until something is really wrong · one filled button per state · honest "not scored yet" ·
// tiles that say "—" instead of a false zero and link to a filtered list · division chips · plain import result with reasons ·
// division fill board · season timeline with the other dates beside it · counts-only committee brief · import and email health.

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  readiness, BAND, bandFor, fmtPct, daysUntil, prettyDate, actionLabel, nextActions, fillState, num, plural, ago, MIN_MEASURES,
  chipFor, syncLine, statTiles, divisionOptions, scopeActions, fillBoard, splitMilestones, timelineSpan, dateChangeNote,
  paceLine, committeeBrief, mailHealth, newImports, skipReasons,
} from "../lib/dashboardEngine";

const API   = window.grshConfig?.apiUrl || "/wp-json/grsh/v1";
const NONCE = window.grshConfig?.nonce  || "";

const F_HEAD = "'Fraunces',Georgia,serif";        // the page title only
const F_UI   = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
const INK = "#1a1a2e", MUTED = "#4A4A58", SOFT = "#4A4A58", LINE = "#E2E0D8", PAPER = "#F6F5F0", GOLD = "#D4A017", WHITE = "#fff";
// Numbers use the sans face with lining, tabular figures so a zero never looks like the letter O.
const FIG = { fontFamily: F_UI, fontVariantNumeric: "lining-nums tabular-nums" };

const adminUrl = (page, params = "") => `/wp-admin/admin.php?page=${page}${params ? (params[0] === "?" ? "&" + params.slice(1) : params) : ""}`;

async function api(path, opts = {}) {
  try {
    const r = await fetch(`${API}${path}`, { credentials: "same-origin", ...opts, headers: { "Content-Type": "application/json", "X-WP-Nonce": NONCE, ...(opts.headers || {}) } });
    let json = null; try { json = await r.json(); } catch (e) { /* not JSON */ }
    if (!r.ok) return { ok: false, error: (json && (json.error || json.message)) || `The server answered ${r.status}.`, status: r.status };
    return { ok: true, data: json };
  } catch (e) { return { ok: false, error: "Could not reach the server. Check your connection." }; }
}

const card = { background: WHITE, border: `1px solid ${LINE}`, borderRadius: 12 };
// Only "primary" is filled. There is one primary button per state: the one that does the next thing.
const btn = (kind = "ghost", extra = {}) => ({
  fontFamily: F_UI, fontSize: 14, fontWeight: 600, padding: "8px 14px", minHeight: 36, borderRadius: 8, cursor: "pointer", lineHeight: 1.2, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6,
  border: kind === "primary" ? `1px solid ${INK}` : `1px solid #B9B7AE`, background: kind === "primary" ? INK : WHITE, color: kind === "primary" ? WHITE : INK, ...extra,
});
const CHIP = { urgent: { bg: "#FEE2E2", color: "#991B1B" }, soon: { bg: "#FEF3C7", color: "#92400E" }, calm: { bg: "#EEF0F4", color: "#3A3A4A" } };
const STAGE = { teams: { label: "Captain teams", bg: "#E0ECFF", color: "#1E3A8A" }, draft: { label: "Drafting", bg: "#F3F4F6", color: "#4B5563" }, locked: { label: "Locked", bg: "#FEF3C7", color: "#92400E" }, published: { label: "Published", bg: "#DCFCE7", color: "#166534" } };
const TONE = { ok: { c: "#166534", i: "✓" }, bad: { c: "#991B1B", i: "✕" }, warn: { c: "#92400E", i: "!" }, unknown: { c: SOFT, i: "?" }, info: { c: "#1E3A8A", i: "i" } };
const GO_LABEL = { "grsh-tm-players": "Open Players", "grsh-tm-rosters": "Open Rosters", "grsh-tm-full-teams": "Open Captain Teams", "grsh-captain-sync": "Open Captain Sync" };
const goLabel = (a) => (a.params === "#activity" ? "See Recent activity" : a.params === "#dates" ? "Set the date" : GO_LABEL[a.page] || "Open");
const hrefOf = (a) => adminUrl(a.page, a.params.startsWith("#") ? "" : a.params) + (a.params.startsWith("#") ? a.params : "");

function Card({ title, right, children, id, error, onRetry, pad = true, className }) {
  return (
    <section id={id} className={className} style={{ ...card, marginBottom: 16, overflow: "hidden" }}>
      {(title || right) && <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "12px 18px", borderBottom: `1px solid ${LINE}`, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontFamily: F_UI, fontSize: 15, fontWeight: 700, color: INK }}>{title}</h2>{right}
      </div>}
      {error ? <div role="alert" style={{ padding: 16, color: "#991B1B", fontSize: 14 }}>{error} {onRetry && <button style={btn("ghost", { marginLeft: 8, padding: "4px 10px" })} onClick={onRetry}>Retry</button>}</div>
        : <div style={pad ? { padding: 18 } : {}}>{children}</div>}
    </section>
  );
}

function Gauge({ ready }) {
  const { score, scored, basis, total } = ready;
  const band = BAND[scored ? bandFor(score) : "none"];
  const r = 64, c = 2 * Math.PI * r, arc = c * 0.75, dash = scored ? (score / 100) * arc : 0;
  const label = scored ? `Readiness ${score} out of 100, ${band.label}, based on ${basis} of ${total} measures` : `Readiness not scored yet: ${basis} of ${total} measures have data`;
  return (
    <div style={{ textAlign: "center", flexShrink: 0, width: 190 }}>
      <svg width="170" height="150" viewBox="0 0 170 150" role="img" aria-label={label}>
        <g transform="rotate(135 85 85)">
          <circle cx="85" cy="85" r={r} fill="none" stroke="#EEECE4" strokeWidth="12" strokeDasharray={`${arc} ${c - arc}`} strokeLinecap="round" />
          <circle cx="85" cy="85" r={r} fill="none" stroke={band.ring} strokeWidth="12" strokeDasharray={`${dash} ${c - dash}`} strokeLinecap="round" />
        </g>
        <text x="85" y="90" textAnchor="middle" style={{ ...FIG, fontSize: 40, fontWeight: 700, fill: band.color }}>{scored ? score : "—"}</text>
        <text x="85" y="110" textAnchor="middle" style={{ fontFamily: F_UI, fontSize: 12, fill: SOFT }}>{scored ? "out of 100" : "not scored"}</text>
      </svg>
      <div style={{ fontFamily: F_UI, fontWeight: 700, fontSize: 14, color: band.color, marginTop: -6 }}>{band.label}</div>
      <div style={{ fontFamily: F_UI, fontSize: 12, color: SOFT, marginTop: 2 }}>{scored ? `Based on ${basis} of ${total} measures` : `Needs ${MIN_MEASURES} measures with data; ${basis} so far`}</div>
    </div>
  );
}

// What an import did, in plain words. It stays until you dismiss it, so it is never missed.
function ResultStrip({ result, onDismiss, onRetry }) {
  if (!result) return null;
  const bad = !!result.error || (result.data && result.data.errors && result.data.errors.length > 0);
  const d = result.data || {}, imported = num(d.imported) ?? 0, skipped = num(d.skipped) ?? 0, added = result.added || [];
  const reasons = skipReasons(d.errors);
  return (
    <div role="status" style={{ ...card, padding: "12px 16px", marginBottom: 14, borderColor: bad ? "#FCA5A5" : "#86EFAC", background: bad ? "#FEF2F2" : "#F0FDF4", color: bad ? "#991B1B" : "#166534", fontSize: 14 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          {result.error ? <b>Import did not run: {result.error}</b>
            : imported === 0 && skipped === 0 ? <b>{d.message || "Nothing new to import."}</b>
            : <b>{plural(imported, "registration")} added{skipped ? ` · ${skipped} skipped` : ""}.</b>}
          {(num(d.ages_filled) ?? 0) > 0 && <div style={{ marginTop: 4, color: INK }}>Also filled in {plural(num(d.ages_filled), "missing age")} from the form entries.</div>}
          {(num(d.positions_filled) ?? 0) > 0 && <div style={{ marginTop: 4, color: INK }}>Also filled in positions for {plural(num(d.positions_filled), "sub")} from the form entries.</div>}
          {added.length > 0 && <div style={{ marginTop: 4, color: INK }}>Added: {added.map((r) => r.name).join(", ")}{imported > added.length ? ` and ${imported - added.length} more` : ""}</div>}
          {reasons.length > 0 && <ul style={{ margin: "6px 0 0", paddingLeft: 18, color: INK }}>{reasons.map((x) => <li key={x}>{x}</li>)}</ul>}
          {skipped > 0 && <div style={{ marginTop: 4, color: INK }}>Skipped entries stay under “New form entries” until the problem is fixed.</div>}
        </div>
        <div className="grsh-noprint" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {imported > 0 && <a style={btn("ghost", { padding: "5px 12px" })} href={adminUrl("grsh-tm-players", "?f_scope=registered")}>Review in Players →</a>}
          {result.error && <button style={btn("ghost", { padding: "5px 12px" })} onClick={onRetry}>Retry</button>}
          <button style={btn("ghost", { padding: "5px 12px" })} onClick={onDismiss}>Dismiss</button>
        </div>
      </div>
    </div>
  );
}

// Import and email health in one line each. Unknown is shown as unknown, never as green.
function HealthStrip({ dash, mail }) {
  const sl = syncLine(dash.last_sync, dash.server_now), fails = num(dash.sync_failures_7d) ?? 0, mh = mailHealth(mail);
  const items = [
    { key: "import", tone: sl.ok === false || fails > 0 ? "bad" : sl.ok === null ? "unknown" : "ok", text: `${sl.text}${fails > 0 ? ` · ${plural(fails, "failed import")} this week` : ""}.` },
    { key: "mail", tone: mh.tone, text: mh.text, link: adminUrl("grsh-tm-settings") },
  ];
  return (
    <div role="region" aria-label="Import and email health" style={{ display: "flex", gap: "6px 22px", flexWrap: "wrap", fontSize: 13, marginBottom: 14, color: INK }}>
      {items.map((i) => (
        <span key={i.key} style={{ display: "inline-flex", gap: 6, alignItems: "baseline" }}>
          <span aria-hidden="true" style={{ color: TONE[i.tone].c, fontWeight: 700, width: 14, textAlign: "center" }}>{TONE[i.tone].i}</span>
          <span style={{ color: i.tone === "bad" || i.tone === "warn" ? TONE[i.tone].c : MUTED }}>{i.text}</span>
          {i.link && <a className="grsh-noprint" href={i.link} style={{ color: INK }}>Open Settings</a>}
        </span>
      ))}
    </div>
  );
}

const ROW_LINK = { registration: "grsh-tm-players", payments: "grsh-tm-players", approvals: "grsh-tm-players", rosters: "grsh-tm-rosters" };
const ROW_NOTE = {
  registration: (r, m) => `${r.have} of ${r.of} minimum${m && num(m.capacity) ? ` · cap ${m.capacity}` : ""}`,
  payments: (r) => `${r.have} of ${r.of} paid or waived`,
  approvals: (r) => `${r.have} of ${r.of} approved`,
  rosters: (r) => `${r.have} of ${r.of} draft teams have enough players and a goalie`,
};
const ROW_NOTE_EMPTY = { registration: "Set teams and roster sizes in Settings to measure this.", payments: "No registered players yet.", approvals: "No registered players yet.", rosters: "No draft teams created yet." };

// Reads the WP Mail SMTP warning count from the WordPress toolbar. Best effort: if the item is not there, the answer is "unknown".
function readMail() {
  try {
    const bar = document.getElementById("wpadminbar"); if (!bar) return { found: false, count: null };
    const item = bar.querySelector('[id*="wp-mail-smtp"]'); if (!item) return { found: false, count: null };
    const label = ((item.querySelector("a") || item).textContent || "").replace(/\s+/g, " ").trim();
    const m = label.match(/(\d+)\s*$/);
    return { found: true, count: m ? parseInt(m[1], 10) : 0 };
  } catch (e) { return { found: false, count: null }; }
}

export default function Dashboard() {
  const [dash, setDash]       = useState(null);
  const [dashErr, setDashErr] = useState("");
  const [sync, setSync]       = useState(null);     // /sync/status
  const [syncErr, setSyncErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [result, setResult]   = useState(null);
  const [dateEdit, setDateEdit] = useState(false);
  const [dateVal, setDateVal] = useState("");
  const [dateMsg, setDateMsg] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [readyOpen, setReadyOpen] = useState(false);
  const [scope, setScope]     = useState(() => { try { return new URLSearchParams(window.location.search).get("div") || "all"; } catch (e) { return "all"; } });
  const [mail, setMail]       = useState(null);
  const [copied, setCopied]   = useState("");
  const [fetchedAt, setFetchedAt] = useState(0);
  const busy = useRef(false);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([api("/dashboard"), api("/sync/status")]);
    if (a.ok) { setDash(a.data); setDashErr(""); } else setDashErr(a.error);
    if (b.ok) { setSync(b.data); setSyncErr(""); } else setSyncErr(b.error);
    setFetchedAt(Date.now()); setLoading(false);
    return b.ok ? b.data : null;
  }, []);

  useEffect(() => { load(); }, [load]);
  // refresh when you come back to the tab, so you never act on a view that is hours old
  useEffect(() => {
    const h = () => { if (document.visibilityState === "visible" && Date.now() - fetchedAt > 60000) load(); };
    document.addEventListener("visibilitychange", h); return () => document.removeEventListener("visibilitychange", h);
  }, [fetchedAt, load]);
  // the toolbar badge can arrive after the page, so look again shortly and whenever the tab regains focus
  useEffect(() => {
    const h = () => setMail(readMail());
    h(); const t = setTimeout(h, 1500); window.addEventListener("focus", h);
    return () => { clearTimeout(t); window.removeEventListener("focus", h); };
  }, [loading]);
  // the chosen division lives in the address bar so a view can be bookmarked
  useEffect(() => {
    try { const u = new URL(window.location.href); if (scope && scope !== "all") u.searchParams.set("div", scope); else u.searchParams.delete("div"); window.history.replaceState({}, "", u); } catch (e) { /* no history */ }
  }, [scope]);

  const doSync = async () => {
    if (busy.current) return;                 // a double click must not start a second import
    busy.current = true; setSyncing(true); setResult(null);
    const before = sync ? sync.recent_imports || [] : [];
    const r = await api("/sync", { method: "POST" });
    const fresh = await load();
    setResult(r.ok ? { data: r.data, added: newImports(before, fresh ? fresh.recent_imports : []) } : { error: r.error });
    setSyncing(false); busy.current = false;
  };

  const saveDate = async (v) => {
    setDateMsg("");
    const r = await api("/dashboard/tournament-date", { method: "POST", body: JSON.stringify({ date: v }) });
    if (r.ok) { setDash(r.data); setDateEdit(false); } else setDateMsg(r.error);
  };

  const options = useMemo(() => divisionOptions(dash), [dash]);
  const scopeKey = options.some((o) => o.key === scope) ? scope : "all";
  const scopeLabel = (options.find((o) => o.key === scopeKey) || {}).label || "";
  const ready = useMemo(() => readiness(dash && dash.metrics), [dash]);
  const allActions = useMemo(() => nextActions(dash, { unsynced: sync ? sync.unsynced : null }), [dash, sync]);
  const actions = useMemo(() => scopeActions(allActions, scopeKey), [allActions, scopeKey]);
  const tiles = useMemo(() => statTiles(dash, sync, { division: scopeKey, dashErr: dash ? "" : dashErr, syncErr: sync ? "" : syncErr }), [dash, sync, scopeKey, dashErr, syncErr]);
  const pace = useMemo(() => (dash ? paceLine(dash, sync ? sync.total_entries : null) : null), [dash, sync]);
  const brief = useMemo(() => committeeBrief(dash, sync), [dash, sync]);
  const board = useMemo(() => fillBoard(dash), [dash]);
  const dates = useMemo(() => splitMilestones(dash ? dash.milestones : []), [dash]);
  const line = useMemo(() => timelineSpan(dash ? dash.milestones : []), [dash]);
  const days = dash ? daysUntil(dash.tournament_date) : null;

  const copyBrief = async () => {
    try { await navigator.clipboard.writeText(brief); setCopied("Copied. Nothing was sent."); } catch (e) { setCopied("Could not copy. Select the text and copy it by hand."); }
    setTimeout(() => setCopied(""), 4000);
  };

  if (loading) return <div style={{ padding: 40, fontFamily: F_UI, color: MUTED }}>Loading the dashboard…</div>;

  const t = dash ? dash.totals : null;
  const noPlayers = !!t && t.registered === 0;
  const top = actions[0], moreRows = showAll ? actions.slice(1) : actions.slice(1, 3);
  const nextDate = dates.upcoming.find((m) => m.status !== "done");
  const toDo = allActions.filter((a) => a.severity !== "low").length;
  const syncCount = sync ? num(sync.unsynced) ?? 0 : 0;
  const compact = noPlayers && !readyOpen;

  return (
    <div className="grsh-dash" style={{ fontFamily: F_UI, color: INK, padding: "20px 24px 60px" }}>
      <style>{`
        .grsh-dash{max-width:1300px}
        .grsh-dash a,.grsh-dash button,.grsh-dash section,.grsh-dash [id]{scroll-margin-top:64px}
        .grsh-card-link:hover{background:#FAFAF8!important}
        .grsh-dash a:focus-visible,.grsh-dash button:focus-visible,.grsh-dash summary:focus-visible{outline:3px solid ${GOLD};outline-offset:2px}
        .grsh-bar{transition:width .5s ease}
        .grsh-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
        .grsh-shell>*{grid-column:1;min-width:0}
        @media(min-width:1500px){
          .grsh-dash{max-width:1700px}
          .grsh-shell{display:grid;grid-template-columns:minmax(0,1fr) 340px;column-gap:20px;align-items:start}
          .grsh-shell>.grsh-rail{grid-column:2;grid-row:1 / span 9;position:sticky;top:44px}
        }
        @media(max-width:1400px){.grsh-actions{width:100%}}
        @media(max-width:900px){.grsh-two{grid-template-columns:1fr!important}.grsh-ready{flex-direction:column!important;align-items:stretch!important}}
        @media(prefers-reduced-motion:reduce){.grsh-dash *{transition:none!important;animation:none!important}}
        @media print{body *{visibility:hidden!important}.grsh-printable,.grsh-printable *{visibility:visible!important}.grsh-printable{position:absolute;left:0;top:0;width:100%}.grsh-noprint{display:none!important}.grsh-shell{display:block!important}}
      `}</style>

      <div className="grsh-printable">
        <div className="grsh-shell">
        {/* header: who and when on the left, what you can do on the right */}
        <header style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <span style={{ border: `1px solid ${INK}`, color: INK, fontSize: 12, fontWeight: 700, letterSpacing: ".06em", borderRadius: 99, padding: "3px 12px" }}>
            SEASON {dash ? dash.season.year : "—"}{dash && dash.season.status ? ` · ${dash.season.status.toUpperCase()}` : ""}
          </span>
          <h1 style={{ margin: 0, fontFamily: F_HEAD, fontSize: 28 }}>{dash ? `Season ${dash.season.year} Overview` : "Season Overview"}</h1>
          {days !== null ? (
            <span title={prettyDate(dash.tournament_date)} style={{ background: days <= 30 && days >= 0 ? "#FEF3C7" : PAPER, border: `1px solid ${LINE}`, borderRadius: 99, padding: "4px 12px", fontSize: 13 }}>
              <b style={{ ...FIG, fontSize: 16 }}>{Math.abs(days)}</b> day{Math.abs(days) === 1 ? "" : "s"} {days >= 0 ? "to" : "since"} the tournament
            </span>
          ) : dash && <a href="#dates" className="grsh-noprint" style={{ fontSize: 13, color: "#92400E" }}>Set the tournament date</a>}
          <span style={{ flex: 1 }} />
          <div className="grsh-noprint grsh-actions" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <button id="sync-btn" style={btn("ghost", { opacity: syncing ? 0.7 : 1 })} disabled={syncing} onClick={doSync}>{syncing ? "Importing…" : "Sync from WPForms"}</button>
            <button style={btn()} onClick={() => window.print()}>Print summary</button>
          </div>
        </header>

        {dash && <HealthStrip dash={dash} mail={mail} />}
        <ResultStrip result={result} onDismiss={() => setResult(null)} onRetry={doSync} />

        {dashErr && !dash && <Card title="Dashboard data" error={`The dashboard could not load: ${dashErr}`} onRetry={load} />}

        {/* division chips: one choice that re-scopes the tiles and the to-do list */}
        {dash && options.length > 0 && (
          <div className="grsh-noprint" role="group" aria-label="Show one division" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
            <span style={{ fontSize: 13, color: SOFT, fontWeight: 600 }}>Show:</span>
            {[{ key: "all", label: "All divisions" }, ...options].map((o) => (
              <button key={o.key} aria-pressed={scopeKey === o.key} onClick={() => setScope(o.key)} style={btn("ghost", { padding: "5px 14px", background: scopeKey === o.key ? INK : WHITE, color: scopeKey === o.key ? WHITE : INK, borderColor: scopeKey === o.key ? INK : "#B9B7AE" })}>{o.label}</button>
            ))}
          </div>
        )}

        {/* do this next */}
        {dash && (
          <section id="next" aria-label="Do this next" style={{ ...card, marginBottom: 16, padding: "14px 18px", borderLeft: `5px solid ${top ? (top.severity === "high" ? "#DC2626" : INK) : "#22c55e"}` }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: SOFT, letterSpacing: ".06em", marginBottom: 6 }}>DO THIS NEXT{scopeKey !== "all" ? ` · ${scopeLabel.toUpperCase()} (season-wide problems stay visible)` : ""}</div>
            {!top ? <div style={{ fontSize: 16, color: "#166534", fontWeight: 600 }}>Nothing needs your attention right now.</div> : (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 17, fontWeight: 700, flex: 1, minWidth: 240 }}>{top.text}</span>
                  {top.key === "unsynced"
                    ? <button className="grsh-noprint" id="sync-primary" style={btn("primary", { opacity: syncing ? 0.7 : 1 })} disabled={syncing} onClick={doSync}>{syncing ? "Importing…" : `Sync ${plural(syncCount, "entry", "entries")} now`}</button>
                    : <a className="grsh-noprint" style={btn("primary")} href={hrefOf(top)}>{goLabel(top)} →</a>}
                </div>
                {moreRows.length > 0 && (
                  <div style={{ marginTop: 10 }}>
                    {moreRows.map((a) => {
                      const chip = chipFor(a, dash), cs = CHIP[chip.tone];
                      return (
                        <div key={a.key} style={{ display: "flex", gap: 8, alignItems: "center", padding: "4px 0", fontSize: 14 }}>
                          <span style={{ background: cs.bg, color: cs.color, borderRadius: 99, padding: "1px 10px", fontSize: 12, fontWeight: 700, minWidth: 84, textAlign: "center", whiteSpace: "nowrap" }}>{chip.label}</span>
                          <a href={hrefOf(a)} style={{ color: INK, flex: 1 }}>{a.text}</a>
                          {/^regteams_/.test(a.key) && <a className="grsh-noprint" href={adminUrl("grsh-tm-invite-captain")} style={{ color: INK, fontSize: 13 }}>Invite a captain</a>}
                        </div>
                      );
                    })}
                  </div>
                )}
                {actions.length > 3 && <button className="grsh-noprint" aria-expanded={showAll} style={{ ...btn("ghost"), padding: "3px 12px", fontSize: 13, marginTop: 6, minHeight: 30 }} onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `+${actions.length - 3} more`}</button>}
              </>
            )}
          </section>
        )}

        {/* readiness: a short summary until there is something to measure */}
        {dash && (
          <Card title="Tournament readiness" id="readiness" right={compact ? <button className="grsh-noprint" aria-expanded="false" style={btn("ghost", { padding: "4px 12px", fontSize: 13, minHeight: 30 })} onClick={() => setReadyOpen(true)}>Show details</button> : noPlayers ? <button className="grsh-noprint" aria-expanded="true" style={btn("ghost", { padding: "4px 12px", fontSize: 13, minHeight: 30 })} onClick={() => setReadyOpen(false)}>Hide details</button> : null}>
            {compact ? (
              <div>
                <div style={{ fontSize: 15 }}><b>Not scored yet.</b> {ready.basis} of {ready.total} measures have data. Payments, approvals and draft teams appear once players are registered.</div>
                {pace && <div style={{ fontSize: 14, color: MUTED, marginTop: 6 }}>{pace.text}</div>}
              </div>
            ) : (<>
              {scopeKey !== "all" && <div style={{ fontSize: 13, color: SOFT, marginBottom: 10 }}>Readiness covers all divisions.</div>}
              <div className="grsh-ready" style={{ display: "flex", gap: 28, alignItems: "center" }}>
                <Gauge ready={ready} />
                <div style={{ flex: 1, display: "grid", gap: 14 }}>
                  {ready.rows.map((row) => {
                    const m = dash.metrics[row.key];
                    const col = row.pct === null ? SOFT : row.pct >= 90 ? "#166534" : row.pct >= 70 ? INK : row.pct >= 50 ? "#92400E" : "#1E3A8A";
                    return (
                      <a key={row.key} href={adminUrl(ROW_LINK[row.key])} className="grsh-card-link" style={{ textDecoration: "none", color: INK, display: "block", padding: "2px 4px", borderRadius: 6 }} title={`${row.label} — counts ${row.weight}% of the readiness score. Click to open.`}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, fontWeight: 600 }}>
                          <span>{row.label}</span><span style={{ ...FIG, color: col }}>{fmtPct(row.pct)}</span>
                        </div>
                        <div role="progressbar" aria-label={row.label} aria-valuemin={0} aria-valuemax={100} {...(row.pct === null ? {} : { "aria-valuenow": row.pct })} aria-valuetext={row.pct === null ? "Not measurable yet" : `${row.pct} percent`} style={{ height: 8, background: "#EEECE4", borderRadius: 99, margin: "5px 0", overflow: "hidden" }}>
                          <div className="grsh-bar" style={{ width: `${row.pct === null ? 0 : row.pct}%`, height: "100%", background: col }} />
                        </div>
                        <div style={{ fontSize: 13, color: SOFT }}>{m ? ROW_NOTE[row.key](m, row.key === "registration" ? m : null) : ROW_NOTE_EMPTY[row.key]}</div>
                      </a>
                    );
                  })}
                  {pace && <div style={{ fontSize: 13, color: MUTED, padding: "0 4px" }}>{pace.text}</div>}
                </div>
              </div>
              <details style={{ marginTop: 14, fontSize: 13, color: MUTED }}>
                <summary style={{ cursor: "pointer", fontWeight: 600 }}>How is this calculated?</summary>
                <p style={{ margin: "8px 0 0" }}>Each measure is a simple count, like “7 of 7 paid”. The score is the weighted average of the measures that can be measured: registration 30%, payments 25%, approvals 25%, draft teams 20%. A measure with nothing to count yet is left out instead of counted as zero, and the score is not shown until at least {MIN_MEASURES} measures have data. “Minimum needed” is the number of draft teams times the minimum roster size for each division, from Settings. Captain teams (teams that signed up as a group) are not part of this count; they are tracked under “Captain teams in”.</p>
              </details>
            </>)}
          </Card>
        )}

        {/* number tiles: one neutral border, amber only when something needs doing; each leads somewhere */}
        <div role="list" aria-label="Key numbers" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))", gap: 10, marginBottom: 16 }}>
          {tiles.map((s) => {
            const attn = s.tone === "attn", unk = s.value === null;
            const body = (
              <>
                <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 4, background: attn ? "#B45309" : "#CBCDD6", borderRadius: "12px 12px 0 0" }} />
                <div style={{ fontSize: 13, color: SOFT, fontWeight: 600, marginTop: 6 }}>{s.label}{(s.page || s.onClick) && <span aria-hidden="true"> →</span>}</div>
                <div style={{ ...FIG, fontSize: 32, fontWeight: 700, color: attn ? "#92400E" : unk ? SOFT : INK, lineHeight: 1.15 }}>{unk ? "—" : s.value}</div>
                <div style={{ fontSize: 13, color: s.sub === "could not load" ? "#991B1B" : SOFT }}>{s.sub}</div>
              </>
            );
            const st = { ...card, position: "relative", padding: "12px 14px", textDecoration: "none", color: INK, display: "block", textAlign: "left", cursor: "pointer", font: "inherit" };
            return s.onClick
              ? <button key={s.id} role="listitem" className="grsh-card-link" onClick={() => { const b = document.getElementById("sync-primary") || document.getElementById("sync-btn"); if (b) b.focus(); }} style={st}>{body}</button>
              : <a key={s.id} role="listitem" className="grsh-card-link" href={adminUrl(s.page, s.params)} style={st}>{body}</a>;
          })}
        </div>

        {/* key dates: a timeline with today marked; the other dates come from Settings */}
        {dash && (
          <Card id="dates" className="grsh-rail" title="Key dates" right={!dateEdit && <button className="grsh-noprint" style={btn("ghost", { padding: "4px 10px", fontSize: 13, minHeight: 30 })} onClick={() => { setDateVal(dash.tournament_date); setDateEdit(true); }}>{dash.tournament_date ? "Change tournament date" : "Set tournament date"}</button>}>
            {dateEdit && (
              <div className="grsh-noprint" style={{ marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <label style={{ fontSize: 14 }}>Tournament date <input type="date" value={dateVal} onChange={(e) => setDateVal(e.target.value)} style={{ marginLeft: 6, padding: 6, border: `1px solid ${LINE}`, borderRadius: 8 }} /></label>
                  <button style={btn("primary")} onClick={() => saveDate(dateVal)}>Save</button>
                  <button style={btn()} onClick={() => setDateEdit(false)}>Cancel</button>
                  {dash.tournament_date && <button style={btn()} onClick={() => saveDate("")}>Clear date</button>}
                </div>
                <div role="status" style={{ fontSize: 13, color: MUTED, marginTop: 6 }}>{dateChangeNote(dash.tournament_date, dateVal)}</div>
                {dateMsg && <div role="alert" style={{ color: "#991B1B", fontSize: 13, marginTop: 4 }}>{dateMsg}</div>}
              </div>
            )}
            {dates.upcoming.length + dates.past.length === 0 ? <div style={{ color: SOFT, fontSize: 14 }}>No dates set yet. Registration and draft dates come from Settings; the tournament date is set here.</div> : (
              <>
                {line && <Timeline line={line} />}
                {nextDate && <div style={{ fontSize: 13, color: MUTED, margin: "4px 0 10px" }}>Next: {nextDate.label}, {relDays(nextDate.days)}. {toDo > 0 ? `${plural(toDo, "item")} in “Do this next” to finish before the season moves on.` : "Nothing is waiting on you."}</div>}
                <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>{dates.upcoming.map((m) => <DateRow key={m.key} m={m} />)}</ol>
                {dates.past.length > 0 && (
                  <details style={{ marginTop: 10, fontSize: 13 }}>
                    <summary style={{ cursor: "pointer", fontWeight: 600, color: MUTED }}>Show {plural(dates.past.length, "past date")}</summary>
                    <ol style={{ listStyle: "none", margin: "8px 0 0", padding: 0, display: "grid", gap: 8 }}>{dates.past.map((m) => <DateRow key={m.key} m={m} />)}</ol>
                  </details>
                )}
              </>
            )}
          </Card>
        )}

        {/* division fill board: where each division stands, on one screen */}
        {dash && board.length > 0 && (
          <Card title="Division fill" pad={false} right={<span style={{ fontSize: 13, color: SOFT }}>Minimum and cap come from Settings.</span>}>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                <thead><tr style={{ textAlign: "left", color: SOFT, fontSize: 13 }}>
                  <th scope="col" style={{ padding: "8px 18px", fontWeight: 600 }}>Division</th><th scope="col" style={{ padding: "8px 10px", fontWeight: 600 }}>Players</th>
                  <th scope="col" style={{ padding: "8px 10px", fontWeight: 600 }}>Minimum · cap</th><th scope="col" style={{ padding: "8px 10px", fontWeight: 600 }}>Status</th><th scope="col" style={{ padding: "8px 18px 8px 10px", fontWeight: 600 }}>Captain teams in</th>
                </tr></thead>
                <tbody>
                  {board.map((r) => {
                    const pctBar = r.cap ? Math.min(100, (r.registered / r.cap) * 100) : 0;
                    const status = r.teamsOnly ? "Captain teams only" : r.state === "short" ? `${r.short} short` : r.state === "ok" ? "On track" : r.state === "full" ? "Full" : "Set a minimum in Settings";
                    return (
                      <tr key={r.key} style={{ borderTop: `1px solid ${LINE}` }}>
                        <th scope="row" style={{ padding: "10px 18px", textAlign: "left", borderLeft: `4px solid ${r.color || LINE}` }}><a href={adminUrl("grsh-tm-players", `?f_div=${encodeURIComponent(r.key)}`)} style={{ color: INK, fontWeight: 700 }}>{r.label}</a></th>
                        <td style={{ padding: "10px", ...FIG, minWidth: 110 }}>{r.teamsOnly ? "—" : <><b>{r.registered}</b>{r.cap ? <div aria-hidden="true" style={{ height: 6, background: "#EEECE4", borderRadius: 99, marginTop: 4 }}><div className="grsh-bar" style={{ width: `${pctBar}%`, height: "100%", borderRadius: 99, background: r.state === "short" ? "#B45309" : INK }} /></div> : null}</>}</td>
                        <td style={{ padding: "10px", ...FIG }}>{r.teamsOnly || !r.need ? "—" : `${r.need} · ${r.cap}`}</td>
                        <td style={{ padding: "10px", color: r.state === "short" ? "#92400E" : MUTED }}>{status}</td>
                        <td style={{ padding: "10px 18px 10px 10px", ...FIG }}>{r.captainOf ? `${r.captainIn} of ${r.captainOf}` : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {/* divisions */}
        {dash && (
          <Card title="Division details" pad={false} right={<span style={{ fontSize: 13, color: SOFT }}>Bar = registered. Marker = minimum needed.</span>}>
            {dash.divisions.length === 0 ? <div style={{ padding: 18, color: SOFT }}>No divisions are switched on in Settings.</div> : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(250px,1fr))" }}>
                {dash.divisions.filter((v) => scopeKey === "all" || v.key === scopeKey).map((v) => {
                  const f = fillState(v), tot = Object.values(v.tiers).reduce((a, b) => a + b, 0);
                  const st = STAGE[v.stage] || STAGE.draft;
                  const pctBar = f.cap ? Math.min(100, (f.have / f.cap) * 100) : 0, mark = f.cap ? (f.need / f.cap) * 100 : null;
                  // Follow the division's format from Settings: "draft", "teams" (captain-registered) or "both".
                  const fmt = v.format || "draft";
                  const ds = v.draft_slots ?? v.planned_teams, rs = v.reg_slots || 0, inTeams = v.full_teams || 0;
                  const isTeams = fmt === "teams" || (v.configured && ds === 0 && rs > 0);   // nothing to draft here
                  const isBoth = !isTeams && fmt === "both" && rs > 0;
                  const goalieNeed = v.goalie_need ?? ds;
                  const s1 = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
                  const caption = !v.configured ? "" : isTeams ? s1(rs, "captain team") : isBoth ? `${ds} draft + ${s1(rs, "captain team")}` : s1(ds, "draft team");
                  const teamsBar = rs ? Math.min(100, (inTeams / rs) * 100) : 0;
                  const small = btn("ghost", { padding: "5px 10px", fontSize: 13 });
                  return (
                    <div key={v.key} style={{ minWidth: 0, padding: "16px 18px", borderRight: `1px solid ${LINE}`, borderBottom: `1px solid ${LINE}`, borderTop: `4px solid ${v.color}` }}>
                      <div style={{ marginBottom: 6 }}>
                        <span style={{ display: "inline-block", background: st.bg, color: st.color, borderRadius: 99, padding: "2px 10px", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" }}>{v.draft_status === "active" || v.draft_status === "paused" ? `Draft ${v.draft_status}` : st.label}</span>
                      </div>
                      <h3 style={{ margin: 0, fontFamily: F_HEAD, fontSize: 18, lineHeight: 1.2, color: v.color, minHeight: 44, overflowWrap: "anywhere" }}>{v.label}</h3>
                      {caption && <div style={{ fontSize: 13, color: SOFT, marginTop: 2 }} title="From Settings → Divisions">{caption}</div>}
                      {isTeams ? (
                        <>
                          <div style={{ fontSize: 14, margin: "8px 0 4px" }}><b style={{ ...FIG, fontSize: 24 }}>{inTeams}</b> of {rs} captain team{rs === 1 ? "" : "s"} in</div>
                          {rs > 0 && <div style={{ height: 8, background: "#EEECE4", borderRadius: 99, margin: "6px 0 10px" }} title={`${inTeams} of ${rs} captain teams`}><div className="grsh-bar" style={{ width: `${teamsBar}%`, height: "100%", borderRadius: 99, background: inTeams < rs ? "#B45309" : v.color }} /></div>}
                          {inTeams < rs && <div style={{ fontSize: 13, color: "#92400E" }}>{rs - inTeams} team{rs - inTeams === 1 ? "" : "s"} still to register</div>}
                          {v.registered > 0 && <div style={{ fontSize: 13, color: "#92400E", marginTop: 4 }}>{v.registered} individual player{v.registered === 1 ? " is" : "s are"} registered here, but this division has no draft. Move them or change the division's format in Settings.</div>}
                        </>
                      ) : (<>
                      <div style={{ fontSize: 14, margin: "8px 0 4px" }}><b style={{ ...FIG, fontSize: 24 }}>{v.registered}</b> player{v.registered === 1 ? "" : "s"} registered{f.need ? <span style={{ color: SOFT }}> · need {f.need}, room for {f.room} more</span> : <span style={{ color: SOFT }}> · set teams in Settings</span>}</div>
                      {f.cap ? (
                        <div style={{ position: "relative", height: 8, background: "#EEECE4", borderRadius: 99, margin: "6px 0 10px" }} title={`${f.have} registered; minimum ${f.need}; capacity ${f.cap}`}>
                          <div className="grsh-bar" style={{ width: `${pctBar}%`, height: "100%", borderRadius: 99, background: f.state === "short" ? "#B45309" : v.color }} />
                          <div style={{ position: "absolute", top: -3, left: `${mark}%`, height: 14, width: 2, background: INK }} />
                        </div>
                      ) : null}
                      {f.state === "short" && <div style={{ fontSize: 13, color: "#92400E" }}>{f.short} short of the minimum</div>}
                      </>)}
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 12px", fontSize: 13, margin: "10px 0" }}>
                        {!isTeams && <span><b>{v.paid}</b> of {v.registered} paid{v.unpaid > 0 ? <span style={{ color: "#92400E" }}> ({v.unpaid} owe)</span> : ""}</span>}
                        {!isTeams && <span><b>{v.goalies}</b> goalie{v.goalies === 1 ? "" : "s"}{goalieNeed ? <span style={{ color: v.goalies < goalieNeed ? "#92400E" : SOFT }}> (need {goalieNeed})</span> : ""}</span>}
                        <span><b>{v.subs}</b> alternate{v.subs === 1 ? "" : "s"}</span>
                        {!isTeams && <span><b>{v.teams}</b> of {ds} draft team{ds === 1 ? "" : "s"} · {v.rostered} rostered</span>}
                        {isBoth && <span><b>{inTeams}</b> of {rs} captain team{rs === 1 ? "" : "s"} in</span>}
                      </div>
                      {!isTeams && tot > 0 && (
                        <div aria-label="Skill tier mix" style={{ marginBottom: 10 }}>
                          <div style={{ display: "flex", height: 8, borderRadius: 99, overflow: "hidden", gap: 1 }}>
                            {[["A", "#E8A0A0"], ["B", "#EDBA94"], ["C", "#EAD08A"], ["R", "#9CB8EC"]].filter(([k]) => v.tiers[k] > 0).map(([k, c]) => <div key={k} title={`Tier ${k}: ${v.tiers[k]}`} style={{ flex: v.tiers[k], background: c, minWidth: 4 }} />)}
                          </div>
                          <div style={{ fontSize: 13, color: SOFT, marginTop: 3 }}>Tiers: {["A", "B", "C", "R"].filter((k) => v.tiers[k] > 0).map((k) => `${k} ${v.tiers[k]}`).join(" · ")}{v.tiers["?"] > 0 ? ` · unrated ${v.tiers["?"]}` : ""}</div>
                        </div>
                      )}
                      <div className="grsh-noprint" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {!isTeams && <a style={small} href={adminUrl("grsh-tm-rosters", `?division=${encodeURIComponent(v.key)}`)}>Rosters</a>}
                        {!isTeams && <a style={small} href={adminUrl("grsh-tm-draft")}>Draft</a>}
                        {(isTeams || isBoth) && <a style={small} href={adminUrl("grsh-tm-full-teams", `?div=${encodeURIComponent(v.key)}`)}>Captain Teams</a>}
                        {isTeams && <a style={small} href={adminUrl("grsh-captain-sync")}>Captain Sync</a>}
                        <a style={small} href={adminUrl("grsh-tm-players", `?f_div=${encodeURIComponent(v.key)}`)}>Players</a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        )}

        <div className="grsh-two" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          {/* flags */}
          <Card title={dash && dash.flags.length ? `Sandbagging flags (${dash.totals.sandbagging_flags})` : "Sandbagging flags"} error={dashErr && !dash ? dashErr : ""} onRetry={load} pad={false}>
            {dash && (dash.flags.length === 0 ? <div style={{ padding: 18, color: SOFT, fontSize: 14 }}>{noPlayers ? "Nothing to check until players are registered." : "No flagged players."}</div> : dash.flags.map((f) => (
              <a key={f.id} href={adminUrl("grsh-tm-players")} className="grsh-card-link" style={{ display: "block", padding: "10px 18px", borderBottom: `1px solid ${LINE}`, textDecoration: "none", color: INK }}>
                <b>{f.player}</b><div style={{ fontSize: 13, color: SOFT }}>Rated {f.tier || "?"}, asked for {String(f.division).replace(/_/g, " ")}</div>
              </a>
            )))}
          </Card>
          {/* recent registrations */}
          <Card title="Recent registrations" error={syncErr && !sync ? syncErr : ""} onRetry={load} pad={false} right={<a href={adminUrl("grsh-tm-players")} style={{ fontSize: 13, color: INK }}>View all →</a>}>
            {sync && ((sync.recent_imports || []).length === 0 ? <div style={{ padding: 18, color: SOFT, fontSize: 14 }}>No registrations yet.</div> : sync.recent_imports.map((r) => (
              <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 18px", borderBottom: `1px solid ${LINE}`, fontSize: 14 }}>
                <div style={{ flex: 1, minWidth: 0 }}><b>{r.name}</b>{r.type === "sub" && <span style={{ marginLeft: 6, fontSize: 12, background: "#EDE9FE", color: "#4C1D95", padding: "1px 6px", borderRadius: 4 }}>ALT</span>}<div style={{ fontSize: 13, color: SOFT }}>{String(r.division || "").replace(/_/g, " ")}{r.position && r.position !== "—" ? ` · ${r.position}` : ""}{r.time ? ` · ${r.time}` : ""}</div></div>
                <span style={{ fontSize: 12, fontWeight: 700, padding: "2px 8px", borderRadius: 99, background: r.status === "paid" ? "#DCFCE7" : r.status === "pending" ? "#FEF3C7" : "#EDE9FE", color: r.status === "paid" ? "#166534" : r.status === "pending" ? "#92400E" : "#4C1D95" }}>{r.status}</span>
              </div>
            )))}
          </Card>
        </div>

        {/* activity */}
        {dash && (
          <Card id="activity" title="Recent activity" right={<span style={{ fontSize: 13, color: SOFT }}>From the audit log</span>} pad={false}>
            {dash.activity.length === 0 ? <div style={{ padding: 18, color: SOFT, fontSize: 14 }}>Nothing logged yet.</div> : dash.activity.map((a) => (
              <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 18px", borderBottom: `1px solid ${LINE}`, fontSize: 14 }}>
                <span aria-hidden="true" style={{ width: 14, textAlign: "center", fontWeight: 700, color: a.action === "sync_failed" ? "#991B1B" : "#8A8A96" }}>{a.action === "sync_failed" ? "✕" : "•"}</span>
                <div style={{ flex: 1 }}><b>{actionLabel(a.action)}</b>{a.notes ? <span style={{ color: MUTED }}> — {a.notes}</span> : null}</div>
                <span style={{ fontSize: 13, color: SOFT }}>{a.by ? `${a.by} · ` : ""}{ago(a.at, dash.server_now)}</span>
              </div>
            ))}
          </Card>
        )}

        {/* committee brief: counts only, so it is safe to paste into an email or print */}
        {dash && (
          <Card id="brief" title="Committee brief" right={<button className="grsh-noprint" style={btn("ghost", { padding: "4px 12px", fontSize: 13, minHeight: 30 })} onClick={copyBrief}>Copy brief</button>}>
            <pre style={{ whiteSpace: "pre-wrap", fontFamily: F_UI, fontSize: 14, margin: 0, lineHeight: 1.5 }}>{brief}</pre>
            <div style={{ fontSize: 13, color: SOFT, marginTop: 8 }}>Counts only. No names or emails. Copying sends nothing.</div>
            <div role="status" aria-live="polite" style={{ fontSize: 13, color: "#166534", minHeight: 18 }}>{copied}</div>
          </Card>
        )}
        </div>
      </div>
    </div>
  );
}

const relDays = (d) => (d === null ? "" : d === 0 ? "today" : d < 0 ? `${plural(-d, "day")} ago` : `in ${plural(d, "day")}`);

// One key date with an icon, a word and the distance, so status never rests on colour alone.
function DateRow({ m }) {
  const done = m.status === "done", today = m.status === "today";
  const word = done ? "Done" : today ? "Today" : "Upcoming", color = done ? "#166534" : today ? "#991B1B" : "#92400E";
  return (
    <li style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, flexWrap: "wrap" }}>
      <span aria-hidden="true" style={{ width: 16, textAlign: "center", color, fontWeight: 700 }}>{done ? "✓" : today ? "●" : "○"}</span>
      <b>{m.label}</b><span>{prettyDate(m.date)}</span>
      <span style={{ color: SOFT }}>{relDays(m.days)}</span>
      <span style={{ fontSize: 12, fontWeight: 700, color }}>{word}</span>
    </li>
  );
}

// A line from the first date to the last, a dot for each date, and a marker for today.
function Timeline({ line }) {
  return (
    <div role="img" aria-label={`Timeline of ${line.points.length} dates: ${line.points.map((p) => `${p.label} ${prettyDate(p.date)}`).join(", ")}`} style={{ position: "relative", height: 46, margin: "4px 8px 6px" }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 14, height: 4, background: LINE, borderRadius: 2 }} />
      <div style={{ position: "absolute", left: 0, width: `${line.today}%`, top: 14, height: 4, background: "#B9B7AE", borderRadius: 2 }} />
      {line.points.map((p) => <span key={p.key} title={`${p.label}: ${prettyDate(p.date)}`} style={{ position: "absolute", left: `${p.at}%`, top: 10, width: 12, height: 12, marginLeft: -6, borderRadius: 6, background: INK, border: "2px solid #fff", boxShadow: `0 0 0 1px ${INK}` }} />)}
      <span style={{ position: "absolute", left: `${line.today}%`, top: 2, width: 2, height: 28, marginLeft: -1, background: "#B45309" }} />
      <span style={{ position: "absolute", left: `${line.today}%`, top: 31, transform: "translateX(-50%)", fontSize: 12, fontWeight: 700, color: "#92400E" }}>Today</span>
    </div>
  );
}
