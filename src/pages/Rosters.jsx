// Rosters.jsx — v3
// Real data, autosaved. Every action is saved to the server as it happens and the server sends back the whole
// division, so this page and the Draft page can never drift apart. No mock players, no fake Save button.
//
// Features: ghost slots · drag-over impact preview · sticky balance bar · auto-balance with per-move review ·
//           swap finder · keep-together / keep-apart rules · plans + autosave + undo · player peek card ·
//           committee review link + publish gate · publish with SportsPress dry run · print cards + reveal mode.

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { formatReturningBadge, scoreBreakdown, TIER_DESCRIPTIONS } from "../lib/playerScoring";
import {
  POS_LABEL, POS_SHORT, tierOf, scoreOf, teamStats, bandOf, spreadOf, targetSize, slotTemplate, fillSlots,
  pinViolations, assignMap, diffAssign, proposeBalance, findSwaps, projectMove, suggestFor, teamHealth,
  divisionTabLabel, lockSummary, lockBlock, positionNeeds, explainSwap, comparePlans, currentAssign, plannedTeamNames, blockers as blockersOf, warnings as warningsOf, whyDisabled, KEY_ITEMS,
  spreadText, bandCounts, supplyCheck, readiness, playerMatches, hasFilter, teamCode, dropPreview, explainMove, visibleDivisions, approvalRows,
} from "../lib/rosterEngine";

const API   = window.grshConfig?.apiUrl || "/wp-json/grsh/v1";
const NONCE = window.grshConfig?.nonce  || "";

const F_HEAD = "'Fraunces',Georgia,serif";
const F_NUM  = "'DM Mono',monospace";
const F_UI   = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
const INK = "#1a1a2e", MUTED = "#555566", SOFT = "#6b6b7b", LINE = "#E2E0D8", PAPER = "#F6F5F0", GOLD = "#D4A017", WHITE = "#fff";

const POS_COLOR = {
  defenseman: { bg: "#E8F0FE", color: "#1A3F8F" }, center: { bg: "#E8F8EF", color: "#1A5C35" },
  winger: { bg: "#FDF3E8", color: "#7A4A18" },     goaltender: { bg: "#FCE8E8", color: "#7A1818" },
};
const TIER_COLOR = (t) => {
  if (!t) return { bg: "#F3F4F6", color: "#4B5563" };
  const f = t[0];
  if (f === "A") return { bg: "#FCE8E8", color: "#7A1818" };
  if (f === "B") return { bg: "#FEF0E8", color: "#7A4518" };
  if (f === "C") return { bg: "#FEF9E7", color: "#6B4E0E" };
  return { bg: "#E8F0FE", color: "#1A3F8F" };
};
const BAND = {
  balanced:  { label: "Balanced",  color: "#166534", bg: "#DCFCE7" },
  review:    { label: "Review",    color: "#92400E", bg: "#FEF3C7" },
  rebalance: { label: "Rebalance", color: "#991B1B", bg: "#FEE2E2" },
  none:      { label: "—",         color: SOFT,      bg: "#F3F4F6" },
};
const STAGES = [
  { key: "draft", label: "Draft" }, { key: "review", label: "Committee review" },
  { key: "locked", label: "Locked" }, { key: "published", label: "Published" },
];
const fullName = (p) => `${p.first_name} ${p.last_name}`.trim();
const effPos = (p) => (p.is_goalie ? "goaltender" : p.position || "");
const hhmm = () => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

// ─── small UI pieces ─────────────────────────────────────────────────────────
const btn = (kind = "ghost", extra = {}) => ({
  fontFamily: F_UI, fontSize: 13, fontWeight: 600, padding: "7px 12px", borderRadius: 8, cursor: "pointer", lineHeight: 1.2,
  border: kind === "primary" ? `1px solid ${INK}` : kind === "danger" ? "1px solid #B91C1C" : `1px solid ${LINE}`,
  background: kind === "primary" ? INK : kind === "danger" ? "#B91C1C" : WHITE,
  color: kind === "primary" || kind === "danger" ? WHITE : INK, ...extra,
});
const chip = (c, extra = {}) => ({ display: "inline-block", fontSize: 12, fontWeight: 700, padding: "2px 7px", borderRadius: 999, background: c.bg, color: c.color, whiteSpace: "nowrap", ...extra });

function PosDot({ p }) {
  const c = POS_COLOR[effPos(p)] || { bg: "#F3F4F6", color: SOFT };
  return <span title={POS_LABEL[effPos(p)] || "No position"} style={{ ...chip(c), width: 20, textAlign: "center", padding: "2px 0", fontFamily: F_NUM }}>{POS_SHORT[effPos(p)] || "?"}</span>;
}

function PlayerRow({ p, dense, onPeek, draggable, onDragStart, onDragEnd, captain, pinned, held, selected, dim }) {
  const tier = tierOf(p), tc = TIER_COLOR(tier), rb = formatReturningBadge((p.returning_seasons || []).length);
  return (
    <div draggable={draggable} onDragStart={onDragStart} onDragEnd={onDragEnd} onClick={() => onPeek && onPeek(p)}
      role="button" tabIndex={0} onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && onPeek) { e.preventDefault(); onPeek(p); } }}
      aria-label={`${fullName(p)}, ${POS_LABEL[effPos(p)] || "no position"}, tier ${tier || "none"}${p.payment_status !== "paid" ? ", payment not paid" : ""}. Press Enter for details and Move to.`}
      style={{ display: "flex", alignItems: "center", gap: 7, padding: dense ? "5px 8px" : "7px 10px", background: selected ? "#FFF8E1" : WHITE, opacity: dim ? 0.35 : 1,
        border: `1px solid ${selected ? GOLD : LINE}`, borderRadius: 8, cursor: draggable ? "grab" : "pointer", fontFamily: F_UI, fontSize: 13, color: INK, userSelect: "none" }}>
      <PosDot p={p} />
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 600 }}>
        {fullName(p)}{captain && <span title="Captain" style={{ marginLeft: 5, color: GOLD, fontWeight: 800 }}>C</span>}
      </span>
      {held && <span role="img" aria-label="Locked to this team" title="Locked to this team: auto-balance and swaps will not move them" style={{ fontSize: 12 }}>🔒</span>}
      {pinned && <span role="img" aria-label="Has a keep-together or keep-apart rule" title="Has a keep-together / keep-apart rule" style={{ fontSize: 12 }}>📌</span>}
      {p.payment_status !== "paid" && <span role="img" aria-label={`Payment ${p.payment_status}`} title={`Payment: ${p.payment_status}`} style={chip({ bg: "#FEE2E2", color: "#991B1B" }, { padding: "1px 5px", fontFamily: F_NUM })}>$</span>}
      {p.sandbagging_flag && <span role="img" aria-label="Sandbagging flag" title="Sandbagging flag" style={{ fontSize: 12 }}>⚑</span>}
      {rb && <span title="Returning player" style={chip({ bg: "#F3E8FF", color: "#6B21A8" })}>{rb}</span>}
      <span title={`Skill tier ${tier || "unassigned"}`} style={chip(tc)}>{tier || "—"}</span>
      <span title="Player score (tier + years)" style={{ fontFamily: F_NUM, fontSize: 12, color: MUTED, width: 34, textAlign: "right" }}>{scoreOf(p).toFixed(1)}</span>
    </div>
  );
}

function Modal({ title, onClose, children, width = 560, footer }) {
  useEffect(() => { const h = (e) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(20,20,40,.45)", zIndex: 100000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}
        style={{ background: WHITE, borderRadius: 14, width: "100%", maxWidth: width, maxHeight: "88vh", display: "flex", flexDirection: "column", boxShadow: "0 20px 60px rgba(0,0,0,.3)", fontFamily: F_UI, color: INK }}>
        <div style={{ padding: "14px 18px", borderBottom: `1px solid ${LINE}`, display: "flex", alignItems: "center" }}>
          <h3 style={{ margin: 0, fontFamily: F_HEAD, fontSize: 19, flex: 1 }}>{title}</h3>
          <button onClick={onClose} aria-label="Close" autoFocus style={btn("ghost", { padding: "4px 10px" })}>✕</button>
        </div>
        <div style={{ padding: 18, overflowY: "auto" }}>{children}</div>
        {footer && <div style={{ padding: "12px 18px", borderTop: `1px solid ${LINE}`, display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>{footer}</div>}
      </div>
    </div>
  );
}

// ─── main page ───────────────────────────────────────────────────────────────
export default function Rosters() {
  const [div, setDiv]         = useState(() => new URLSearchParams(window.location.search).get("division") || "");
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr]         = useState("");
  const [saving, setSaving]   = useState(0);
  const [savedAt, setSavedAt] = useState("");
  const [toast, setToast]     = useState(null);
  const [undo, setUndo]       = useState([]);
  const [peek, setPeek]       = useState(null);       // player id
  const [modal, setModal]     = useState(null);       // {kind, ...}

  const [q, setQ]             = useState("");
  const [sortBy, setSortBy]   = useState(() => { try { return window.localStorage.getItem("grsh_roster_sort") === "name" ? "name" : "score"; } catch (e) { return "score"; } });
  const [drag, setDrag]       = useState(null);       // player id
  const [hover, setHover]     = useState(null);       // team id | "pool"
  const [suggestTeam, setSuggestTeam] = useState(null);
  const [reveal, setReveal]   = useState(null);       // {i, shown}
  const [printing, setPrinting] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);
  const [posSet, setPosSet]   = useState([]);          // multi-select position filter (empty = all)
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [saveErr, setSaveErr] = useState("");          // persistent "did not save" banner
  const [announce, setAnnounce] = useState("");       // screen-reader announcement
  const [lastMove, setLastMove] = useState("");
  const searchRef = useRef(null);
  const dataRef = useRef(null); dataRef.current = data;

  const flash = useCallback((msg, kind = "ok") => { setToast({ msg, kind }); window.clearTimeout(flash.t); flash.t = window.setTimeout(() => setToast(null), kind === "err" ? 7000 : 3500); }, []);

  // one fetch helper: sends the nonce, surfaces server messages, and always applies a returned division payload
  const call = useCallback(async (path, method = "GET", body) => {
    setSaving((n) => n + 1);
    try {
      const res = await fetch(`${API}${path}`, { method, headers: { "Content-Type": "application/json", "X-WP-Nonce": NONCE }, body: body ? JSON.stringify(body) : undefined, credentials: "same-origin" });
      let json = null; try { json = await res.json(); } catch (e) { /* non-JSON error page */ }
      if (!res.ok) { const m = (json && (json.error || json.message)) || `Request failed (${res.status}).`; const e = new Error(m); e.json = json; e.status = res.status; throw e; }
      if (json && json.teams && json.pool) { setData(json); if (method !== "GET") { setSavedAt(hhmm()); setSaveErr(""); } }
      return json;
    } catch (e) { if (method !== "GET") setSaveErr(e.message || "Could not save."); throw e; } finally { setSaving((n) => n - 1); }
  }, []);

  const load = useCallback(async (d) => {
    setLoading(true); setErr("");
    try {
      const json = await call(`/rosters${d ? `?division=${encodeURIComponent(d)}` : ""}`);
      if (json && json.division) { setDiv(json.division); const u = new URL(window.location.href); u.searchParams.set("division", json.division); window.history.replaceState({}, "", u); }
      setUndo([]); setPeek(null);
    } catch (e) { setErr(e.message); } finally { setLoading(false); }
  }, [call]);

  useEffect(() => { load(div); /* eslint-disable-next-line */ }, []);

  // ── derived ────────────────────────────────────────────────────────────────
  const cfg   = data?.config || { min_roster: 8, max_roster: 12, goalie_min: 1, goalie_max: 2 };
  const th    = data?.parity || { rebalance_low: 60, review_low: 65, review_high: 80, rebalance_high: 85 };
  const MAX   = data?.max_player_score || 32;
  const teams = data?.teams || [], pool = data?.pool || [], pins = data?.pins || [], locks = data?.locks || [];
  const live  = data && (data.draft_status === "active" || data.draft_status === "paused");
  const readOnly = !!live || data?.stage === "published";
  const stats = useMemo(() => teamStats(teams, MAX), [teams, MAX]);
  const totalPlayers = pool.length + teams.reduce((s, t) => s + t.players.length, 0);
  const target = targetSize(cfg, teams.length, totalPlayers);
  const template = useMemo(() => slotTemplate(cfg, target), [cfg, target]);
  const violations = useMemo(() => pinViolations(pins, teams), [pins, teams]);
  const heldSet = useMemo(() => new Set(locks), [locks]);
  const pinned = useMemo(() => { const s = new Set(); pins.forEach((p) => { s.add(p.a); s.add(p.b); }); return s; }, [pins]);
  const allPlayers = useMemo(() => [...pool, ...teams.flatMap((t) => t.players)], [pool, teams]);
  const byId = useMemo(() => { const m = new Map(); allPlayers.forEach((p) => m.set(p.id, p)); return m; }, [allPlayers]);
  const lockSum = useMemo(() => lockSummary(teams, pins, locks, byId), [teams, pins, locks, byId]);
  const teamOf = useMemo(() => assignMap(teams), [teams]);
  const counts = useMemo(() => ({ all: pool.length, goaltender: pool.filter((p) => effPos(p) === "goaltender").length, defenseman: pool.filter((p) => effPos(p) === "defenseman").length, center: pool.filter((p) => effPos(p) === "center").length, winger: pool.filter((p) => effPos(p) === "winger").length, unpaid: pool.filter((p) => p.payment_status !== "paid").length }), [pool]);
  const filt = { pos: posSet, unpaid: unpaidOnly, q }, filtering = hasFilter(filt);
  const shownPool = useMemo(() => {
    const r = pool.filter((p) => playerMatches(p, { pos: posSet, unpaid: unpaidOnly, q }));
    return r.sort((a, b) => sortBy === "name" ? a.last_name.localeCompare(b.last_name) : scoreOf(b) - scoreOf(a) || a.id - b.id);
  }, [pool, posSet, unpaidOnly, q, sortBy]);
  // fairness lens: while a card is being dragged, what every open team's spread would be if it landed there
  const lens = useMemo(() => { if (!drag) return null; const pl = byId.get(drag); return pl ? dropPreview(teams, pl, MAX, cfg) : null; }, [drag, teams, byId, MAX, cfg]);
  const supply = useMemo(() => supplyCheck({ pool, teams, cfg, planned: cfg.planned_teams }), [pool, teams, cfg]);
  const ready = readiness(data?.gate);
  const bands = useMemo(() => bandCounts(stats, th), [stats, th]);
  const shownDivs = visibleDivisions(data?.divisions, data?.division);

  const proj = useMemo(() => {
    if (!drag || typeof hover !== "number") return null;
    const pl = byId.get(drag); if (!pl) return null;
    return projectMove(teams, pl, hover, MAX);
  }, [drag, hover, teams, byId, MAX]);

  // ── actions ────────────────────────────────────────────────────────────────
  const guard = () => { if (readOnly) { flash(live ? "A draft is in progress for this division — finish it on the Draft page first." : "Rosters are published. Unpublish is not available here.", "err"); return true; } return false; };

  const applyLocal = (d, moves) => {
    const nd = { ...d, teams: d.teams.map((t) => ({ ...t, players: [...t.players] })), pool: [...d.pool] };
    moves.forEach((m) => {
      let pl = null;
      nd.pool = nd.pool.filter((p) => { if (p.id === m.player_id) { pl = p; return false; } return true; });
      nd.teams.forEach((t) => { t.players = t.players.filter((p) => { if (p.id === m.player_id) { pl = p; return false; } return true; }); });
      if (!pl) return;
      if (m.team_id === null || m.team_id === undefined) nd.pool.push(pl); else { const t = nd.teams.find((x) => x.id === m.team_id); if (t) t.players.push(pl); else nd.pool.push(pl); }
    });
    return nd;
  };

  const doMoves = useCallback(async (moves, { type = "manual", note = "", record = true } = {}) => {
    const d = dataRef.current; if (!d || !moves.length) return false;
    const before = assignMap(d.teams);
    const inverse = moves.map((m) => ({ player_id: m.player_id, team_id: before[m.player_id] ?? null }));
    setData(applyLocal(d, moves));                       // optimistic: the card moves now
    try {
      await call("/rosters/moves", "POST", { division: d.division, moves: moves.map((m) => ({ player_id: m.player_id, team_id: m.team_id ?? null })), type, note });
      if (record) setUndo((u) => [...u.slice(-29), { inverse, label: note || `${moves.length} move${moves.length > 1 ? "s" : ""}` }]);
      setLastMove(`${note || `${moves.length} move${moves.length > 1 ? "s" : ""}`}. Saved.`);
      return true;
    } catch (e) { flash(e.message, "err"); setData(d); load(d.division); return false; }
  }, [call, flash, load]);

  const doUndo = useCallback(async () => {
    if (readOnly) return;
    const last = undo[undo.length - 1]; if (!last) return;
    setUndo((u) => u.slice(0, -1));
    const ok = await doMoves(last.inverse, { record: false, note: "undo" });
    if (ok) flash(`Undid: ${last.label}`);
  }, [undo, doMoves, flash, readOnly]);

  useEffect(() => {
    const h = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) { e.preventDefault(); doUndo(); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [doUndo]);

  // tell screen-reader users what a move did to the balance (the visual board changes silently for them)
  useEffect(() => { if (lastMove) { setAnnounce(`${lastMove} Spread is now ${spreadText(stats)} points.`); setLastMove(""); } }, [lastMove, stats]);
  // do not let the tab close while a save is in flight
  useEffect(() => {
    if (!saving) return undefined;
    const h = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [saving]);
  // "/" jumps to the pool search, like most admin lists
  useEffect(() => {
    const h = (e) => { if (e.key === "/" && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) { e.preventDefault(); if (searchRef.current) searchRef.current.focus(); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);

  const dropOn = (teamIdOrPool) => {
    const id = drag; setDrag(null); setHover(null);
    if (!id || guard()) return;
    const to = teamIdOrPool === "pool" ? null : teamIdOrPool;
    const cur = teamOf[id] ?? null; if (cur === to) return;
    const t = to === null ? null : teams.find((x) => x.id === to);
    if (t && t.locked) { flash(`${t.name} is locked. Unlock it to add players.`, "err"); return; }
    const lb = lockBlock(id, to, teams, locks); if (lb) { flash(lb, "err"); return; }
    const from = cur === null ? null : teams.find((x) => x.id === cur);
    if (from && from.locked) { flash(`${from.name} is locked. Unlock it to move players.`, "err"); return; }
    doMoves([{ player_id: id, team_id: to }], { note: `${fullName(byId.get(id))} → ${t ? t.name : "pool"}` });
  };

  const patchTeam = async (id, body) => { if (guard()) return; try { await call(`/rosters/teams/${id}`, "PATCH", body); } catch (e) { flash(e.message, "err"); } };
  const addTeam = async (name) => { if (guard()) return; try { await call("/rosters/teams", "POST", { division: data.division, name }); flash(`Added ${name}`); } catch (e) { flash(e.message, "err"); } };
  const delTeam = async (t) => {
    if (guard()) return;
    try { await call(`/rosters/teams/${t.id}`, "DELETE"); flash(`Deleted ${t.name}`); }
    catch (e) { if (e.status === 409 && e.json?.players) { if (window.confirm(`${t.name} has ${e.json.players} player(s). Delete it and send them back to the pool?`)) { try { await call(`/rosters/teams/${t.id}?force=1`, "DELETE"); } catch (e2) { flash(e2.message, "err"); } } } else flash(e.message, "err"); }
  };
  const setCaptain = async (t, p) => { if (guard()) return; try { await call("/rosters/captain", "POST", { team_id: t.id, player_id: p.id }); flash(`${fullName(p)} is captain of ${t.name}`); } catch (e) { flash(e.message, "err"); } };
  const saveLocks = async (next) => { try { await call("/rosters/locks", "POST", { division: data.division, locks: next }); } catch (e) { flash(e.message, "err"); } };
  const toggleLock = (id) => { if (guard()) return; const on = heldSet.has(id); const pl = byId.get(id); saveLocks(on ? locks.filter((x) => x !== id) : [...locks, id]).then(() => flash(`${fullName(pl)} ${on ? "unlocked" : "locked to their team"}`)); };
  const savePins = async (next) => { try { await call("/rosters/pins", "POST", { division: data.division, pins: next }); } catch (e) { flash(e.message, "err"); } };
  const lockAll = async (lock) => { if (guard()) return; try { for (const t of teams) { if (!!t.locked !== lock) await call(`/rosters/teams/${t.id}`, "PATCH", { draft_locked: lock }); } flash(lock ? "All teams locked" : "All teams unlocked"); } catch (e) { flash(e.message, "err"); } };

  // ── render helpers ─────────────────────────────────────────────────────────
  if (loading && !data) return <div style={{ padding: 40, fontFamily: F_UI, color: MUTED }}>Loading rosters…</div>;
  if (err && !data) return (
    <div style={{ padding: 40, fontFamily: F_UI, color: INK }}>
      <h2 style={{ fontFamily: F_HEAD }}>Rosters could not load</h2>
      <p style={{ color: "#991B1B" }}>{err}</p>
      <button style={btn("primary")} onClick={() => load(div)}>Try again</button>
    </div>
  );

  const rowFor = (id) => stats.rows.find((r) => r.id === id);
  const stageIdx = STAGES.findIndex((s) => s.key === data.stage);
  const blockList = blockersOf(data.gate), warnList = warningsOf(data.gate);
  const planned = cfg.planned_teams || 0;
  const createPlanned = async () => {
    if (guard()) return;
    const want = Math.max(0, planned - teams.length); if (!want) return;
    const names = plannedTeamNames(teams.map((t) => t.name), want); let made = 0;
    try { for (const n of names) { await call("/rosters/teams", "POST", { division: data.division, name: n }); made++; } flash(`Created ${made} team${made === 1 ? "" : "s"}. Use Edit on a team to rename or recolour it.`); }
    catch (e) { flash(`${made ? `Created ${made}, then stopped: ` : ""}${e.message}`, "err"); }
  };
  const startPrint = () => { setPrinting(true); window.setTimeout(() => { window.print(); setPrinting(false); }, 150); };
  const disabledNote = readOnly ? whyDisabled("balance", { readOnly }) : !teams.length ? "Auto-balance and Find swaps unlock once this division has teams." : teams.length < 2 ? "Find swaps needs at least two teams." : "";  const runFix = (act) => {
    if (act === "newteams") { planned > teams.length ? createPlanned() : setModal({ kind: "newteam" }); }
    else if (act === "balance") setModal({ kind: "balance", mode: pool.length && teams.some((t) => t.players.length) ? "fill" : "rebalance" });
    else if (act === "swaps") setModal({ kind: "swaps" });
    else if (act === "lockall") lockAll(true);
  };

  return (
    <div className="gr" style={{ fontFamily: F_UI, color: INK, padding: "16px 20px 60px", maxWidth: 1700, margin: "0 auto" }} onDragEnd={() => { setDrag(null); setHover(null); }}>
      <style>{`.gr{font-variant-numeric:tabular-nums}.gr button:disabled,.gr button[aria-disabled="true"]{background:${WHITE}!important;color:#6b6b7b!important;border:1px dashed #B9B6AA!important;cursor:not-allowed}.gr button:focus-visible,.gr select:focus-visible,.gr input:focus-visible,.gr [role="button"]:focus-visible,.gr [role="tab"]:focus-visible{outline:3px solid ${INK};outline-offset:2px;box-shadow:0 0 0 5px ${GOLD}}.gr .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}.gr .gr-key{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;font-size:12px;color:${MUTED};background:${PAPER};border-radius:8px;padding:8px 10px;margin-bottom:8px}@media print{body *{visibility:hidden!important}.grsh-print,.grsh-print *{visibility:visible!important}.grsh-print{position:absolute;left:0;top:0;width:100%}}`}</style>

      {/* header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
        <h1 style={{ margin: 0, fontFamily: F_HEAD, fontSize: 28 }}>Rosters</h1>
        <span role="status" aria-live="polite" style={{ fontSize: 13, color: saving > 0 ? "#92400E" : savedAt ? "#166534" : MUTED, fontWeight: 600 }}>{saving > 0 ? "Saving…" : savedAt ? `✓ All changes saved ${savedAt}` : "Changes save automatically"}</span>
        <span style={{ flex: 1 }} />
      </div>

      {saveErr && <div role="alert" style={{ background: "#FEF2F2", border: "1px solid #FCA5A5", color: "#991B1B", padding: "8px 12px", borderRadius: 10, marginBottom: 12, fontSize: 13, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ flex: 1, minWidth: 220 }}><b>The last change did not save.</b> {saveErr} If the board looks wrong, reload it from the server.</span>
        <button style={btn("ghost", { padding: "3px 9px", fontSize: 12 })} onClick={() => { setSaveErr(""); load(data.division); }}>Reload now</button>
        <button style={btn("ghost", { padding: "3px 9px", fontSize: 12 })} onClick={() => setSaveErr("")}>Dismiss</button>
      </div>}
      <div className="sr" role="status" aria-live="polite">{announce}</div>

      {/* division tabs */}
      <div role="tablist" aria-label="Divisions"
        onKeyDown={(e) => { if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return; const ks = shownDivs.shown.map((d) => d.key), i = ks.indexOf(data.division); if (i < 0) return; e.preventDefault(); load(ks[(i + (e.key === "ArrowRight" ? 1 : ks.length - 1)) % ks.length]); }}
        style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: shownDivs.hidden.length ? 4 : 12 }}>
        {shownDivs.shown.map((d) => { const lab = divisionTabLabel(d), on = d.key === data.division; return (
          <button key={d.key} role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => !on && load(d.key)}
            style={{ ...btn(on ? "primary" : "ghost"), display: "flex", gap: 8, alignItems: "center" }}>
            {d.label}<span title={lab.title} style={{ fontSize: 12, opacity: lab.muted ? .8 : .9 }}>{lab.text}{d.total > 0 && d.teams > 0 ? ` · ${d.teams} team${d.teams === 1 ? "" : "s"}` : ""}</span>
          </button>); })}
      </div>
      {shownDivs.hidden.length > 0 && <div style={{ fontSize: 12, color: SOFT, marginBottom: 12 }}>Not shown: {shownDivs.hidden.map((d) => d.label).join(", ")}. {shownDivs.hidden.length === 1 ? "This division takes" : "These divisions take"} whole teams, so there is nothing to draft here. See Full Team Rosters.</div>}

      {live && <div style={{ background: "#FEF3C7", border: "1px solid #F59E0B", color: "#92400E", padding: "10px 14px", borderRadius: 10, marginBottom: 12, fontSize: 14 }}>
        The draft for this division is <b>{data.draft_status}</b>. Editing is off here until it finishes or is reset on the Draft page — otherwise the two pages would overwrite each other.
      </div>}
      {data.stage === "published" && <div style={{ background: "#DCFCE7", border: "1px solid #86EFAC", color: "#166534", padding: "10px 14px", borderRadius: 10, marginBottom: 12, fontSize: 14 }}>
        Published {data.published.at}. Rosters are read-only.{data.changes_since_publish > 0 && <> <b>{data.changes_since_publish} roster move{data.changes_since_publish > 1 ? "s were" : " was"} made after publishing.</b> Open Activity to see them, then resend the emails if players should be told.</>}</div>}

      {/* stepper */}
      <div role="group" aria-label="Roster stages" style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
        {STAGES.map((s, i) => (
          <button key={s.key} aria-current={i === stageIdx ? "step" : undefined} onClick={() => setModal({ kind: "publish", focus: s.key })}
            title={i < stageIdx ? "Done. Open its checklist." : i === stageIdx ? "You are here. Open its checklist." : "Not reached yet. Open its checklist."}
            style={{ ...btn("ghost"), background: i === stageIdx ? "#FFF8E1" : i < stageIdx ? "#DCFCE7" : WHITE, borderColor: i === stageIdx ? GOLD : LINE }}>
            {i < stageIdx ? "✓ " : `${i + 1}. `}{s.label}
            {i === stageIdx && stageIdx < 3 && blockList.length > 0 && <span style={{ marginLeft: 6, fontSize: 12, fontWeight: 700, color: "#92400E" }}>· {blockList.length} to do</span>}
          </button>
        ))}
        <span style={{ fontSize: 13, color: SOFT, marginLeft: 6 }}>Click a step to open its checklist.</span>
        {ready.total > 0 && data.stage !== "published" && <span style={{ flex: 1, minWidth: 180, maxWidth: 320, marginLeft: "auto" }} title="Green checks on the publish checklist">
          <span style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: MUTED, fontWeight: 600 }}><span>Ready to publish</span><span style={{ fontFamily: F_NUM }}>{ready.ok} of {ready.total} checks</span></span>
          <span role="progressbar" aria-valuemin={0} aria-valuemax={ready.total} aria-valuenow={ready.ok} aria-label="Publish checklist progress" style={{ display: "block", height: 8, background: "#EEE", borderRadius: 4, overflow: "hidden" }}><span style={{ display: "block", width: `${ready.pct}%`, height: "100%", background: ready.fail ? "#B45309" : "#166534" }} /></span>
        </span>}
      </div>

      {blockList.length > 0 && data.stage !== "published" && (() => { const calm = data.stage === "draft"; return (
        <div role="region" aria-label="What blocks publishing" style={{ background: calm ? "#F0F4FF" : "#FEF2F2", border: `1px solid ${calm ? "#C7D2FE" : "#FCA5A5"}`, borderRadius: 10, padding: "8px 12px", marginBottom: 12, fontSize: 13 }}>
          <b style={{ color: calm ? "#1E3A8A" : "#991B1B" }}>{calm ? `To do before you can publish (${blockList.length})` : `${blockList.length} thing${blockList.length > 1 ? "s" : ""} to fix before you can publish`}</b>
          {blockList.map((b) => <div key={b.key} style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 4 }}>
            <span style={{ flex: 1 }}>{calm ? "○" : "⛔"} {b.text}</span>
            {b.fix && !(b.fix.act === "newteams" && !teams.length && !readOnly) && <button style={btn("ghost", { padding: "3px 9px", fontSize: 12 })} onClick={() => runFix(b.fix.act)}>{b.fix.label}</button>}
          </div>)}
        </div>); })()}

      {!blockList.length && warnList.length > 0 && data.stage !== "published" && (
        <div style={{ background: "#FFFBEB", border: "1px solid #FCD34D", borderRadius: 10, padding: "6px 12px", marginBottom: 12, fontSize: 13, color: "#92400E" }}>
          Nothing blocks publishing. {warnList.length} thing{warnList.length > 1 ? "s" : ""} worth a look: {warnList.slice(0, 2).map((w) => w.text).join("; ")}{warnList.length > 2 ? "…" : ""} <button className="gr-link" style={{ background: "none", border: 0, color: "#92400E", textDecoration: "underline", cursor: "pointer", fontSize: 13 }} onClick={() => setModal({ kind: "publish", focus: "review" })}>See all</button>
        </div>
      )}

      {supply && data.stage !== "published" && !readOnly && <div role="note" style={{ background: supply.tone === "warn" ? "#FFFBEB" : supply.tone === "ok" ? "#F0FDF4" : "#F3F4F6", border: `1px solid ${supply.tone === "warn" ? "#FCD34D" : supply.tone === "ok" ? "#BBF7D0" : LINE}`, color: supply.tone === "warn" ? "#92400E" : supply.tone === "ok" ? "#166534" : MUTED, borderRadius: 10, padding: "6px 12px", marginBottom: 12, fontSize: 13 }}><b>Supply check:</b> {supply.text}</div>}      {/* sticky balance bar */}
      <div style={{ position: "sticky", top: 32, zIndex: 50, background: PAPER, paddingBottom: 8 }}>
        <div style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 12, padding: "10px 12px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", flex: 1, minWidth: 260 }}>
            {teams.length === 0 && <span style={{ color: SOFT, fontSize: 13 }}>Balance appears once teams have players.</span>}
            {teams.map((t) => {
              const r = rowFor(t.id), b = BAND[bandOf(r?.parity ?? null, th)];
              return (
                <div key={t.id} title={`${t.name}: average score ${r?.raw?.toFixed(1) ?? "—"}, balance ${r?.parity?.toFixed(0) ?? "—"}`} style={{ minWidth: 110 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700 }}>
                    <span><b style={{ fontFamily: F_NUM, color: INK }}>{teamCode(teams.indexOf(t))}</b> <span style={{ color: t.colour }}>{t.name}</span></span><span style={{ fontFamily: F_NUM, color: b.color }}>{r?.parity === null || r?.parity === undefined ? "—" : r.parity.toFixed(0)}</span>
                  </div>
                  <div style={{ height: 8, background: "#EEE", borderRadius: 4, overflow: "hidden" }}><div style={{ width: `${Math.min(100, r?.norm ?? 0)}%`, height: "100%", background: t.colour }} /></div>
                </div>
              );
            })}
          </div>
          <div style={{ fontSize: 13, color: MUTED, textAlign: "right" }}>
            <div title="Spread is the gap, in points, between the strongest and weakest team average. Lower means more even teams.">Spread <b style={{ fontFamily: F_NUM }}>{spreadText(stats)}</b>{spreadText(stats) === "–" ? "" : " pts"}</div>
            {bands.total > 0 && <div style={{ fontSize: 12 }} title="Teams by balance band">{bands.balanced} of {bands.total} balanced{bands.review + bands.rebalance > 0 ? ` · ${bands.review + bands.rebalance} to review` : ""}</div>}
            <div>{pool.length} unassigned · target {target}/team</div>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button style={btn(!readOnly && teams.length ? "primary" : "ghost")} aria-disabled={readOnly || !teams.length} title={whyDisabled("balance", { readOnly, teams: teams.length })} onClick={() => { if (readOnly || !teams.length) { flash(whyDisabled("balance", { readOnly, teams: teams.length })); return; } setModal({ kind: "balance", mode: pool.length && teams.some((t) => t.players.length) ? "fill" : "rebalance" }); }}>Auto-balance…</button>
            <button style={btn()} aria-disabled={readOnly || teams.length < 2} title={whyDisabled("swaps", { readOnly, teams: teams.length }) || "Find one-for-one swaps that even out the teams"} onClick={() => { if (readOnly || teams.length < 2) { flash(whyDisabled("swaps", { readOnly, teams: teams.length })); return; } setModal({ kind: "swaps" }); }}>Find swaps</button>
            <button style={btn()} aria-disabled={!undo.length || readOnly} onClick={() => { if (!undo.length || readOnly) { flash(whyDisabled("undo", { readOnly, undo: undo.length })); return; } doUndo(); }} title={whyDisabled("undo", { readOnly, undo: undo.length }) || "Ctrl+Z"}>Undo{undo.length ? ` (${undo.length})` : ""}</button>
            <span aria-hidden="true" style={{ width: 1, background: LINE, margin: "0 4px" }} /><button style={btn("ghost", { fontWeight: 500 })} onClick={() => setModal({ kind: "plans" })}>Plans ({data.plans.length})</button>
            <button style={btn("ghost", { fontWeight: 500 })} onClick={() => setModal({ kind: "rules" })} title="Every player with a lock, rule or captain role">Rules &amp; locks{lockSum.broken > 0 ? ` (${lockSum.broken} broken)` : lockSum.held ? ` (${lockSum.held} 🔒)` : ""}</button>
            <button style={btn("ghost", { fontWeight: 500 })} onClick={() => setModal({ kind: "activity" })}>Activity</button>
            <button style={btn("ghost", { fontWeight: 500 })} disabled={!teams.length} onClick={startPrint} title="Print one clean card per team (names and positions only)">Print cards</button>
            <button style={btn("ghost", { fontWeight: 500 })} disabled={!teams.length} onClick={() => setReveal({ i: 0, shown: 0 })} title="Full-screen reveal, one player at a time. Nothing is sent or published.">Reveal mode</button>
          </div>
        </div>
        {disabledNote && <div role="note" style={{ marginTop: 6, fontSize: 13, color: MUTED }}>{disabledNote}</div>}
        {violations.length > 0 && <div style={{ marginTop: 6, fontSize: 12, color: "#92400E", background: "#FEF3C7", borderRadius: 8, padding: "6px 10px" }}>
          {violations.length} keep-together / keep-apart rule{violations.length > 1 ? "s are" : " is"} broken:{" "}
          {violations.slice(0, 3).map((v) => `${fullName(byId.get(v.a) || { first_name: "?", last_name: "" })} ${v.type === "together" ? "&" : "≠"} ${fullName(byId.get(v.b) || { first_name: "?", last_name: "" })}`).join("; ")}
        </div>}
      </div>

      {/* board: teams + pool */}
      <div style={{ display: "grid", gridTemplateColumns: teams.length === 0 && pool.length === 0 ? "minmax(0,1fr) 240px" : "minmax(0,1fr) 340px", gap: 16, alignItems: "start" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(270px,1fr))", gap: 12 }}>
          {teams.map((t) => {
            const r = rowFor(t.id), band = bandOf(r?.parity ?? null, th), b = BAND[band];
            const h = teamHealth(t, teams, pins, cfg, th, MAX);
            const slots = fillSlots(t, template);
            const isHover = hover === t.id && drag;
            const lensRow = lens && lens.byTeam[t.id], isBest = !!lens && lens.best === t.id;
            const sg = suggestTeam === t.id ? suggestFor(t, teams, pool, pins, cfg, MAX, 3) : null;
            return (
              <div key={t.id}
                onDragOver={(e) => { if (drag && !readOnly) { e.preventDefault(); setHover(t.id); } }}
                onDragLeave={() => setHover((x) => (x === t.id ? null : x))}
                onDrop={(e) => { e.preventDefault(); dropOn(t.id); }}
                style={{ background: WHITE, borderStyle: "solid", borderWidth: "5px 2px 2px", borderColor: `${t.colour} ${isHover || isBest ? GOLD : LINE} ${isHover || isBest ? GOLD : LINE}`, borderRadius: 12, padding: 10, opacity: t.locked ? 0.92 : 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div style={{ flex: 1, fontFamily: F_HEAD, fontSize: 18, fontWeight: 700, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.locked && "🔒 "}<span style={{ fontFamily: F_NUM, fontSize: 12, color: SOFT, marginRight: 6 }}>{teamCode(teams.indexOf(t))}</span>{t.name}</div>
                  <span title="Balance vs. the other teams" style={chip(b)}>{b.label}{r?.parity != null ? ` ${r.parity.toFixed(0)}` : ""}</span>
                </div>
                <div style={{ display: "flex", gap: 10, fontSize: 12, color: MUTED, margin: "4px 0 8px", flexWrap: "wrap" }}>
                  <span>{t.players.length}/{target} players</span>
                  {t.players.some((p) => p.payment_status !== "paid") && <span style={{ color: "#991B1B", fontWeight: 600 }}>{t.players.filter((p) => p.payment_status !== "paid").length} unpaid</span>}
                  <span>Avg score <b style={{ fontFamily: F_NUM }}>{r?.raw != null ? r.raw.toFixed(1) : "—"}</b></span>
                  {h.score !== null && <span title={h.issues.join(" · ") || "No issues"}>Health <b style={{ fontFamily: F_NUM, color: h.score >= 80 ? "#166534" : h.score >= 60 ? "#92400E" : "#991B1B" }}>{h.score}</b></span>}
                </div>
                <div style={{ display: "flex", gap: 4, margin: "0 0 8px", flexWrap: "wrap" }} aria-label="Players by position">
                  {positionNeeds(t, cfg).map((x) => <span key={x.pos} title={`${x.label}: ${x.have}${x.need ? ` (needs ${x.need})` : ""}`} style={chip(x.tone === "bad" ? { bg: "#FEE2E2", color: "#991B1B" } : x.tone === "warn" ? { bg: "#FEF3C7", color: "#92400E" } : { bg: "#F3F4F6", color: MUTED }, { fontFamily: F_NUM, ...(posSet.includes(x.pos) ? { outline: `2px solid ${INK}` } : {}) })}>{x.short} {x.have}{x.need && x.tone !== "ok" ? `/${x.need}` : ""}</span>)}
                </div>
                {posSet.length > 0 && (() => { const need = positionNeeds(t, cfg).filter((x) => posSet.includes(x.pos) && (x.tone === "bad" || (x.tone === "warn" && x.have === 0))); return need.length ? <div style={{ fontSize: 12, color: "#92400E", fontWeight: 600, margin: "-4px 0 8px" }}>Needs {need.map((x) => x.label.toLowerCase()).join(", ")}</div> : null; })()}
                {lensRow && !lensRow.same && <div aria-hidden="true" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12, marginBottom: 6, color: lensRow.delta > 0.05 ? "#166534" : lensRow.delta < -0.05 ? "#991B1B" : MUTED }}>
                  {isBest && <span style={chip({ bg: "#FEF3C7", color: "#92400E" })}>Best fit</span>}
                  <span>Spread {lensRow.spreadBefore.toFixed(1)} → <b style={{ fontFamily: F_NUM }}>{lensRow.spreadAfter.toFixed(1)}</b>{lensRow.delta > 0.05 ? " (better)" : lensRow.delta < -0.05 ? " (worse)" : ""}</span>
                  {lensRow.needsGoalie && <span style={chip({ bg: "#FEE2E2", color: "#991B1B" })}>fills a goalie spot</span>}
                </div>}
                {isHover && proj && (
                  <div style={{ background: "#FFF8E1", border: `1px dashed ${GOLD}`, borderRadius: 8, padding: "5px 8px", fontSize: 12, marginBottom: 8 }}>
                    If dropped here: balance <b>{proj.before?.parity != null ? proj.before.parity.toFixed(0) : "—"}</b> → <b>{proj.after?.parity != null ? proj.after.parity.toFixed(0) : "—"}</b>
                    {" "}({BAND[bandOf(proj.after?.parity ?? null, th)].label}), avg {proj.after?.raw != null ? proj.after.raw.toFixed(1) : "—"}
                  </div>
                )}
                <div style={{ display: "grid", gap: 4 }}>
                  {slots.map((s) => s.player ? (
                    <PlayerRow key={s.player.id} p={s.player} dense captain={t.captain_player_id === s.player.id} pinned={pinned.has(s.player.id)} held={heldSet.has(s.player.id)} selected={peek === s.player.id}
                      dim={filtering && !playerMatches(s.player, filt)} draggable={!readOnly && !t.locked && !heldSet.has(s.player.id)} onPeek={(p) => setPeek(p.id)}
                      onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(s.player.id)); e.dataTransfer.effectAllowed = "move"; setDrag(s.player.id); }} onDragEnd={() => { setDrag(null); setHover(null); }} />
                  ) : (
                    <button key={s.slot.key} disabled={readOnly || t.locked} onClick={() => setSuggestTeam(suggestTeam === t.id ? null : t.id)}
                      style={{ display: "flex", alignItems: "center", gap: 7, padding: "5px 8px", border: `1.5px dashed ${s.slot.pos ? "#C9C6BA" : "#E5E3DB"}`, borderRadius: 8, background: "transparent", color: SOFT, fontSize: 12, cursor: "pointer", fontFamily: F_UI, textAlign: "left" }}>
                      <span style={{ ...chip({ bg: "#F3F4F6", color: SOFT }), width: 20, textAlign: "center", padding: "2px 0" }}>{POS_SHORT[s.slot.pos] || "+"}</span>
                      {s.slot.label} needed
                    </button>
                  ))}
                </div>
                {sg && (
                  <div style={{ marginTop: 8, borderTop: `1px solid ${LINE}`, paddingTop: 8 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: SOFT, marginBottom: 4 }}>BEST FITS FROM THE POOL</div>
                    {sg.length === 0 && <div style={{ fontSize: 12, color: SOFT }}>No one in the pool fits.</div>}
                    {sg.map((x) => (
                      <div key={x.player.id} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                        <div style={{ flex: 1, fontSize: 12 }}><b>{fullName(x.player)}</b> <span style={{ color: SOFT }}>— {x.reasons[0]}</span></div>
                        <button style={btn("ghost", { padding: "3px 8px", fontSize: 12 })} onClick={() => doMoves([{ player_id: x.player.id, team_id: t.id }], { note: `${fullName(x.player)} → ${t.name}` })}>Add</button>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                  <button style={btn("ghost", { padding: "4px 8px", fontSize: 12 })} disabled={readOnly} onClick={() => patchTeam(t.id, { draft_locked: !t.locked })}>{t.locked ? "Unlock" : "Lock"}</button>
                  <button style={btn("ghost", { padding: "4px 8px", fontSize: 12 })} disabled={readOnly || t.locked} onClick={() => setModal({ kind: "teamedit", team: t })}>Edit</button>
                  {h.issues.length > 0 && <span title={h.issues.join(" · ")} style={{ fontSize: 11, color: "#92400E", alignSelf: "center" }}>⚠ {h.issues[0]}{h.issues.length > 1 ? ` +${h.issues.length - 1}` : ""}</span>}
                </div>
              </div>
            );
          })}
          {!readOnly && teams.length === 0 && (
            <div style={{ gridColumn: "1 / -1", background: WHITE, border: `2px dashed ${LINE}`, borderRadius: 12, padding: "28px 20px", textAlign: "center" }}>
              <div style={{ fontFamily: F_HEAD, fontSize: 20, fontWeight: 700, marginBottom: 6 }}>No teams in {data.division_label} yet</div>
              <p style={{ margin: "0 auto 14px", maxWidth: 460, fontSize: 14, color: MUTED }}>{planned ? `Settings plans ${planned} team${planned === 1 ? "" : "s"} for this division. Create them now, then drag players from the list on the right, or let Auto-balance fill them.` : "Add a team, then drag players from the list on the right, or let Auto-balance fill it."}</p>
              {pool.length === 0 && <p style={{ margin: "-6px auto 14px", maxWidth: 460, fontSize: 13, color: SOFT }}>No players are registered in {data.division_label} yet, so the teams will start empty.</p>}
              {planned > 0 && <button style={btn("primary", { marginRight: 8 })} onClick={createPlanned}>Create {planned} team{planned === 1 ? "" : "s"}</button>}
              <button style={planned > 0 ? { background: "none", border: 0, color: MUTED, textDecoration: "underline", cursor: "pointer", fontSize: 13, fontFamily: F_UI, padding: "8px 6px" } : btn("primary")} onClick={() => setModal({ kind: "newteam" })}>{planned > 0 ? "or add one team by name" : "Add a team"}</button>
            </div>
          )}
          {!readOnly && teams.length > 0 && planned > teams.length && (
            <button onClick={createPlanned} style={{ border: `2px dashed ${GOLD}`, borderRadius: 12, background: "#FFFBEB", color: INK, minHeight: 60, cursor: "pointer", fontFamily: F_UI, fontSize: 14, fontWeight: 600 }}>
              Create the other {planned - teams.length} planned team{planned - teams.length === 1 ? "" : "s"}
            </button>
          )}
          {!readOnly && teams.length > 0 && (
            <button onClick={() => setModal({ kind: "newteam" })} style={{ border: `2px dashed ${LINE}`, borderRadius: 12, background: "transparent", color: MUTED, minHeight: 120, cursor: "pointer", fontFamily: F_UI, fontSize: 14, fontWeight: 600 }}>
              + Add team{cfg.planned_teams ? ` (${teams.length}/${cfg.planned_teams} planned)` : ""}
            </button>
          )}
        </div>

        {/* sticky compact pool */}
        <div onDragOver={(e) => { if (drag && !readOnly) { e.preventDefault(); setHover("pool"); } }} onDrop={(e) => { e.preventDefault(); dropOn("pool"); }}
          style={{ position: "sticky", top: 168, maxHeight: "calc(100vh - 190px)", display: "flex", flexDirection: "column", background: WHITE, border: `2px solid ${hover === "pool" && drag ? GOLD : LINE}`, borderRadius: 12 }}>
          <div style={{ padding: "10px 10px 6px" }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <div style={{ fontFamily: F_HEAD, fontSize: 18, fontWeight: 700, flex: 1 }}>Unassigned</div>
              <span style={{ fontSize: 12, color: SOFT }}>{pool.length} players</span>
              <button type="button" aria-expanded={keyOpen} onClick={() => setKeyOpen(!keyOpen)} style={btn("ghost", { padding: "2px 8px", fontSize: 12 })} title="What the dots, chips and numbers mean">Key</button>
            </div>
            {keyOpen && <div className="gr-key" role="note" style={{ marginTop: 8 }}>{KEY_ITEMS.map((k) => <div key={k.label} style={{ display: "contents" }}><b style={{ fontFamily: F_NUM }}>{k.mark}</b><span><b>{k.label}.</b> {k.text}</span></div>)}</div>}
            <div role="group" aria-label="Filter the pool" style={{ display: "flex", gap: 4, flexWrap: "wrap", margin: "8px 0 4px" }}>
              <button aria-pressed={!posSet.length && !unpaidOnly} onClick={() => { setPosSet([]); setUnpaidOnly(false); }} style={{ ...btn(!posSet.length && !unpaidOnly ? "primary" : "ghost"), padding: "3px 8px", fontSize: 12 }}>All <span style={{ fontFamily: F_NUM, opacity: .8 }}>{counts.all}</span></button>
              {[["goaltender", "Goalies"], ["defenseman", "Defense"], ["center", "Center"], ["winger", "Wing"]].map(([k, l]) => (
                <button key={k} aria-pressed={posSet.includes(k)} onClick={() => setPosSet((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]))} style={{ ...btn(posSet.includes(k) ? "primary" : "ghost"), padding: "3px 8px", fontSize: 12 }}>{l} <span style={{ fontFamily: F_NUM, opacity: .8 }}>{counts[k]}</span></button>
              ))}
              <button aria-pressed={unpaidOnly} onClick={() => setUnpaidOnly((v) => !v)} style={{ ...btn(unpaidOnly ? "primary" : "ghost"), padding: "3px 8px", fontSize: 12 }}>Unpaid <span style={{ fontFamily: F_NUM, opacity: .8 }}>{counts.unpaid}</span></button>
            </div>
            {filtering && <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12, color: MUTED, margin: "0 0 6px" }}>
              <span>Showing {shownPool.length} of {pool.length} in the pool. Rostered players who do not match are dimmed.</span>
              <button style={btn("ghost", { padding: "1px 8px", fontSize: 12 })} onClick={() => { setPosSet([]); setUnpaidOnly(false); setQ(""); }}>Clear filters</button>
            </div>}
            <div style={{ display: "flex", gap: 6 }}>

<input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or tier  ( / )" aria-label="Search players (press / to focus)" style={{ flex: 1, padding: "6px 8px", border: `1px solid ${LINE}`, borderRadius: 8, fontFamily: F_UI, fontSize: 13 }} />
              <select value={sortBy} onChange={(e) => { setSortBy(e.target.value); try { window.localStorage.setItem("grsh_roster_sort", e.target.value); } catch (err) { /* private mode: keep the choice for this visit only */ } }} aria-label="Sort pool" style={{ border: `1px solid ${LINE}`, borderRadius: 8, fontSize: 13, padding: "0 8px", minWidth: 104 }}>
                <option value="score">Score ↓</option><option value="name">Name</option>
              </select>
            </div>
          </div>
          <div style={{ overflowY: "auto", padding: "4px 10px 10px", display: "grid", gap: 4 }}>
            {shownPool.length === 0 && <div style={{ fontSize: 13, color: SOFT, padding: 12, textAlign: "center" }}>{pool.length === 0 ? (totalPlayers === 0 ? `No players are registered in ${data.division_label} yet.` : "Everyone registered is on a team.") : "No one matches that filter."}</div>}
            {shownPool.map((p) => (
              <PlayerRow key={p.id} p={p} dense pinned={pinned.has(p.id)} selected={peek === p.id} draggable={!readOnly} onPeek={(x) => setPeek(x.id)}
                onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(p.id)); e.dataTransfer.effectAllowed = "move"; setDrag(p.id); }} onDragEnd={() => { setDrag(null); setHover(null); }} />
            ))}
          </div>
        </div>
      </div>

      {/* peek card */}
      {peek && byId.get(peek) && <PeekCard p={byId.get(peek)} teams={teams} pins={pins} held={heldSet.has(peek)} onLock={() => toggleLock(peek)} byId={byId} allPlayers={allPlayers} teamOf={teamOf} readOnly={readOnly}
        onClose={() => setPeek(null)} onMove={(tid) => { const pl = byId.get(peek); const lb = lockBlock(peek, tid, teams, locks); if (lb) { flash(lb, "err"); return; } const t = tid === null ? null : teams.find((x) => x.id === tid); doMoves([{ player_id: peek, team_id: tid }], { note: `${fullName(pl)} → ${t ? t.name : "pool"}` }); }}
        onCaptain={(t) => setCaptain(t, byId.get(peek))} onPins={savePins} />}

      {/* modals */}
      {modal?.kind === "newteam" && <TextModal title="Add a team" label="Team name" cta="Add team" onClose={() => setModal(null)} onSubmit={async (v) => { await addTeam(v); setModal(null); }} />}
      {modal?.kind === "teamedit" && <TeamEditModal team={modal.team} onClose={() => setModal(null)} onSave={async (b) => { await patchTeam(modal.team.id, b); setModal(null); }} onDelete={async () => { setModal(null); await delTeam(modal.team); }} />}
      {modal?.kind === "balance" && <BalanceModal teams={teams} pool={pool} pins={pins} locks={locks} cfg={cfg} th={th} MAX={MAX} initialMode={modal.mode} onClose={() => setModal(null)}
        onApply={async (moves) => { setModal(null); if (moves.length) { const ok = await doMoves(moves.map((m) => ({ player_id: m.player_id, team_id: m.to })), { type: "auto", note: `Auto-balance (${moves.length} moves)` }); if (ok) flash(`Applied ${moves.length} move${moves.length > 1 ? "s" : ""}. Undo is available.`); } }} />}
      {modal?.kind === "swaps" && <SwapsModal teams={teams} pins={pins} locks={locks} cfg={cfg} MAX={MAX} onClose={() => setModal(null)}
        onApply={async (s) => { setModal(null); await doMoves([{ player_id: s.a.id, team_id: s.teamB }, { player_id: s.b.id, team_id: s.teamA }], { note: `Swap ${fullName(s.a)} ⇄ ${fullName(s.b)}` }); }} />}
      {modal?.kind === "plans" && <PlansModal plans={data.plans} readOnly={readOnly} byId={byId} teams={teams} MAX={MAX} onClose={() => setModal(null)}
        onSave={async (name) => { try { await call("/rosters/plans", "POST", { division: data.division, name }); flash("Plan saved"); } catch (e) { flash(e.message, "err"); } }}
        onRestore={async (id) => { if (guard()) return; try { await call("/rosters/plans/restore", "POST", { division: data.division, plan_id: id }); setUndo([]); flash("Plan restored"); setModal(null); } catch (e) { flash(e.message, "err"); } }}
        onDelete={async (id) => { try { await call(`/rosters/plans/${id}`, "DELETE"); } catch (e) { flash(e.message, "err"); } }} />}
      {modal?.kind === "publish" && <PublishModal data={data} readOnly={readOnly} teams={teams} onClose={() => setModal(null)} call={call} flash={flash} lockAll={lockAll} />}
      {modal?.kind === "rules" && <RulesModal sum={lockSum} readOnly={readOnly} onClose={() => setModal(null)}
        onPeek={(id) => { setModal(null); setPeek(id); }} onUnlock={(id) => toggleLock(id)}
        onRemoveRule={(a, b) => savePins(pins.filter((x) => !((x.a === a && x.b === b) || (x.a === b && x.b === a))))} />}
      {modal?.kind === "activity" && <ActivityModal division={data.division} call={call} onClose={() => setModal(null)} />}
      {modal?.kind === "print" && <Modal title="Print rosters / Reveal" onClose={() => setModal(null)} width={440}>
        <p style={{ marginTop: 0, color: MUTED, fontSize: 14 }}>Print one clean card per team (names and positions only — no emails, ages, or payment info), or run a reveal where each team's players appear one click at a time.</p>
        <div style={{ display: "flex", gap: 8 }}>
          <button style={btn("primary")} onClick={() => { setModal(null); setPrinting(true); window.setTimeout(() => { window.print(); setPrinting(false); }, 150); }}>Print roster cards</button>
          <button style={btn()} onClick={() => { setModal(null); setReveal({ i: 0, shown: 0 }); }}>Start reveal</button>
        </div>
      </Modal>}

      {printing && <div className="grsh-print" style={{ position: "fixed", inset: 0, background: WHITE, zIndex: 99999, padding: 24, overflow: "auto" }}>
        <h1 style={{ fontFamily: F_HEAD }}>{data.division_label} — Rosters</h1>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 16 }}>
          {teams.map((t) => <div key={t.id} style={{ border: `2px solid ${t.colour}`, borderRadius: 10, padding: 12, breakInside: "avoid" }}>
            <h2 style={{ margin: "0 0 8px", fontFamily: F_HEAD, color: t.colour }}>{t.name}</h2>
            {[...t.players].sort((a, b) => a.last_name.localeCompare(b.last_name)).map((p) => <div key={p.id} style={{ display: "flex", gap: 8, padding: "2px 0", fontSize: 14 }}><span style={{ width: 54, color: SOFT }}>{POS_LABEL[effPos(p)] || ""}</span><span>{fullName(p)}{t.captain_player_id === p.id ? " (C)" : ""}</span></div>)}
          </div>)}
        </div>
      </div>}

      {reveal && teams[reveal.i] && <RevealView teams={teams} state={reveal} setState={setReveal} />}

      {toast && <div role="status" style={{ position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)", background: toast.kind === "err" ? "#991B1B" : INK, color: WHITE, padding: "10px 18px", borderRadius: 10, zIndex: 100001, fontSize: 14, maxWidth: "80vw" }}>{toast.msg}</div>}
    </div>
  );
}

// ─── peek card ───────────────────────────────────────────────────────────────
function PeekCard({ p, teams, pins, held, onLock, byId, allPlayers, teamOf, readOnly, onClose, onMove, onCaptain, onPins }) {
  const tier = tierOf(p), bd = scoreBreakdown(tier, p.years_experience || 0, 0), cur = teamOf[p.id] ?? null, team = teams.find((t) => t.id === cur);
  const mine = pins.filter((x) => x.a === p.id || x.b === p.id);
  const [other, setOther] = useState(""), [type, setType] = useState("together");
  useEffect(() => { const h = (e) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  const others = allPlayers.filter((x) => x.id !== p.id).sort((a, b) => a.last_name.localeCompare(b.last_name));
  return (
    <div role="complementary" aria-label="Player details" style={{ position: "fixed", top: 40, right: 0, bottom: 0, width: 330, background: WHITE, borderLeft: `1px solid ${LINE}`, boxShadow: "-8px 0 30px rgba(0,0,0,.12)", zIndex: 90000, padding: 16, overflowY: "auto", fontFamily: F_UI, color: INK }}>
      <div style={{ display: "flex", alignItems: "center" }}><h3 style={{ margin: 0, fontFamily: F_HEAD, fontSize: 20, flex: 1 }}>{fullName(p)}</h3><button style={btn("ghost", { padding: "3px 9px" })} onClick={onClose} autoFocus aria-label="Close player card">✕</button></div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "8px 0" }}>
        <PosDot p={p} /><span style={chip(TIER_COLOR(tier))}>Tier {tier || "—"}</span>
        {formatReturningBadge((p.returning_seasons || []).length) && <span style={chip({ bg: "#F3E8FF", color: "#6B21A8" })}>{formatReturningBadge((p.returning_seasons || []).length)}</span>}
        {p.sandbagging_flag && <span style={chip({ bg: "#FEE2E2", color: "#991B1B" })}>Sandbagging flag</span>}
      </div>
      <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}><tbody>
        {[["Score", scoreOf(p).toFixed(1)], ["Age", p.age ?? "—"], ["Years played", p.years_experience ?? "—"], ["Payment", p.payment_status], ["Returning seasons", (p.returning_seasons || []).length ? p.returning_seasons.join(", ") : "New"], ["Team", team ? team.name : "Unassigned"]].map(([k, v]) => (
          <tr key={k}><td style={{ padding: "4px 0", color: SOFT }}>{k}</td><td style={{ padding: "4px 0", textAlign: "right", fontWeight: 600 }}>{v}</td></tr>))}
      </tbody></table>
      <div style={{ background: PAPER, borderRadius: 8, padding: 10, fontSize: 12, margin: "10px 0", color: MUTED }}>
        <b>How the score is built:</b> tier {bd.tierValue} + years {bd.yearsContrib} ({bd.yearsCapped} yrs ÷ 5) = {scoreOf(p).toFixed(1)}
        {TIER_DESCRIPTIONS?.[tier] && <div style={{ marginTop: 4 }}>{TIER_DESCRIPTIONS[tier]}</div>}
      </div>
      {!readOnly && <>
        <label style={{ fontSize: 12, fontWeight: 700, color: SOFT }}>MOVE TO</label>
        <select value={cur ?? ""} onChange={(e) => onMove(e.target.value === "" ? null : Number(e.target.value))} style={{ width: "100%", padding: 8, border: `1px solid ${LINE}`, borderRadius: 8, margin: "4px 0 8px", fontSize: 14 }}>
          <option value="">Unassigned (pool)</option>
          {teams.map((t) => <option key={t.id} value={t.id} disabled={t.locked && t.id !== cur}>{t.name}{t.locked ? " (locked)" : ""}</option>)}
        </select>
        {team && !team.locked && <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, margin: "2px 0 10px", cursor: "pointer" }}>
          <input type="checkbox" checked={!!held} onChange={onLock} style={{ marginTop: 3 }} />
          <span><b>🔒 Lock to {team.name}</b><br /><span style={{ color: SOFT, fontSize: 12 }}>Auto-balance and swaps will leave this player here, and moving them by hand is blocked until you untick this.</span></span>
        </label>}
        {team && !team.locked && team.captain_player_id !== p.id && <button style={btn("ghost", { marginBottom: 10 })} onClick={() => onCaptain(team)}>Make captain of {team.name}</button>}
        <div style={{ fontSize: 12, fontWeight: 700, color: SOFT, margin: "10px 0 4px" }}>KEEP TOGETHER / APART</div>
        {mine.map((x, i) => { const o = byId.get(x.a === p.id ? x.b : x.a); return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, marginBottom: 4 }}>
            <span style={chip(x.type === "together" ? { bg: "#DCFCE7", color: "#166534" } : { bg: "#FEE2E2", color: "#991B1B" })}>{x.type === "together" ? "Together" : "Apart"}</span>
            <span style={{ flex: 1 }}>{o ? fullName(o) : "?"}</span>
            <button style={btn("ghost", { padding: "2px 7px" })} onClick={() => onPins(pins.filter((y) => y !== x))} aria-label="Remove rule">✕</button>
          </div>); })}
        <div style={{ display: "flex", gap: 4, marginTop: 6 }}>
          <select value={type} onChange={(e) => setType(e.target.value)} style={{ border: `1px solid ${LINE}`, borderRadius: 8, padding: 6, fontSize: 13 }}><option value="together">Together with</option><option value="apart">Apart from</option></select>
          <select value={other} onChange={(e) => setOther(e.target.value)} style={{ flex: 1, minWidth: 0, border: `1px solid ${LINE}`, borderRadius: 8, padding: 6, fontSize: 13 }}><option value="">Pick a player…</option>{others.map((o) => <option key={o.id} value={o.id}>{fullName(o)}</option>)}</select>
          <button style={btn("primary", { padding: "5px 10px" })} disabled={!other} onClick={() => { onPins([...pins.filter((y) => !((y.a === p.id && y.b === Number(other)) || (y.b === p.id && y.a === Number(other)))), { a: p.id, b: Number(other), type }]); setOther(""); }}>Add</button>
        </div>
      </>}
    </div>
  );
}

// ─── modals ──────────────────────────────────────────────────────────────────
function TextModal({ title, label, cta, onClose, onSubmit }) {
  const [v, setV] = useState("");
  return <Modal title={title} onClose={onClose} width={400} footer={<><button style={btn()} onClick={onClose}>Cancel</button><button style={btn("primary")} disabled={!v.trim()} onClick={() => onSubmit(v.trim())}>{cta}</button></>}>
    <label style={{ fontSize: 13, fontWeight: 600 }}>{label}<input autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && v.trim()) onSubmit(v.trim()); }} style={{ display: "block", width: "100%", marginTop: 6, padding: 9, border: `1px solid ${LINE}`, borderRadius: 8, fontSize: 15, boxSizing: "border-box" }} /></label>
  </Modal>;
}

function TeamEditModal({ team, onClose, onSave, onDelete }) {
  const [name, setName] = useState(team.name), [colour, setColour] = useState(team.colour || "#666666");
  return <Modal title={`Edit ${team.name}`} onClose={onClose} width={420} footer={<><button style={btn("danger")} onClick={onDelete}>Delete team</button><span style={{ flex: 1 }} /><button style={btn()} onClick={onClose}>Cancel</button><button style={btn("primary")} onClick={() => onSave({ name, colour })}>Save</button></>}>
    <label style={{ fontSize: 13, fontWeight: 600 }}>Name<input value={name} onChange={(e) => setName(e.target.value)} style={{ display: "block", width: "100%", marginTop: 6, padding: 9, border: `1px solid ${LINE}`, borderRadius: 8, fontSize: 15, boxSizing: "border-box" }} /></label>
    <label style={{ fontSize: 13, fontWeight: 600, display: "block", marginTop: 12 }}>Colour <input type="color" value={colour} onChange={(e) => setColour(e.target.value)} style={{ verticalAlign: "middle", marginLeft: 8 }} /></label>
  </Modal>;
}

function BalanceModal({ teams, pool, pins, locks, cfg, th, MAX, initialMode, onClose, onApply }) {
  const [mode, setMode] = useState(initialMode);
  const prop = useMemo(() => proposeBalance(teams, pool, pins, cfg, { mode, max: MAX, locks }), [teams, pool, pins, cfg, mode, MAX, locks]);
  const [off, setOff] = useState({});               // player ids the user unticked
  useEffect(() => setOff({}), [mode]);
  const accepted = (prop.moves || []).filter((m) => !off[m.player_id]);
  const after = useMemo(() => {
    const asg = assignMap(teams); accepted.forEach((m) => { if (m.to === null) delete asg[m.player_id]; else asg[m.player_id] = m.to; });
    const all = [...pool, ...teams.flatMap((t) => t.players)];
    return teams.map((t) => ({ ...t, players: all.filter((p) => asg[p.id] === t.id) }));
  }, [teams, pool, accepted]);
  const sBefore = teamStats(teams, MAX), sAfter = teamStats(after, MAX);
  const viol = pinViolations(pins, after);
  const nameOf = (id) => (id === null ? "Pool" : teams.find((t) => t.id === id)?.name || "?");
  return <Modal title="Auto-balance" onClose={onClose} width={700}
    footer={<><button style={btn()} onClick={onClose}>Cancel</button><button style={btn("primary")} disabled={!accepted.length} onClick={() => onApply(accepted)}>Apply {accepted.length} move{accepted.length === 1 ? "" : "s"}</button></>}>
    <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
      <button style={btn(mode === "fill" ? "primary" : "ghost")} onClick={() => setMode("fill")}>Fill only (keep current rosters)</button>
      <button style={btn(mode === "rebalance" ? "primary" : "ghost")} onClick={() => setMode("rebalance")}>Rebalance everything</button>
    </div>
    {prop.error ? <p style={{ color: "#991B1B" }}>{prop.error}</p> : <>
      <p style={{ margin: "0 0 8px", fontSize: 13, color: MUTED }}>Nothing is saved until you press Apply. Untick any move you don't want. Locked teams are never touched. Goalies, keep-together and keep-apart rules are respected.</p>
      <div style={{ fontSize: 14, marginBottom: 10 }}>Spread between teams: <b style={{ fontFamily: F_NUM }}>{spreadOf(sBefore).toFixed(1)}</b> → <b style={{ fontFamily: F_NUM }}>{spreadOf(sAfter).toFixed(1)}</b> pts</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        {after.map((t) => { const b = sBefore.rows.find((r) => r.id === t.id), a = sAfter.rows.find((r) => r.id === t.id), band = BAND[bandOf(a?.parity ?? null, th)];
          return <div key={t.id} style={{ border: `1px solid ${LINE}`, borderRadius: 8, padding: "5px 9px", fontSize: 12 }}><b style={{ color: t.colour }}>{t.name}</b><div>{t.players.length} players · avg {a?.raw != null ? a.raw.toFixed(1) : "—"}</div><div style={{ color: band.color }}>Balance {b?.parity != null ? b.parity.toFixed(0) : "—"} → {a?.parity != null ? a.parity.toFixed(0) : "—"} ({band.label})</div></div>; })}
      </div>
      {viol.length > 0 && <div style={{ background: "#FEF3C7", color: "#92400E", borderRadius: 8, padding: "6px 10px", fontSize: 12, marginBottom: 8 }}>With your selection, {viol.length} keep-together / keep-apart rule(s) would be broken.</div>}
      {prop.moves.length === 0 && <p style={{ color: SOFT }}>No changes proposed — this is already the best arrangement I can find.</p>}
      <div style={{ display: "grid", gap: 3 }}>
        {prop.moves.map((m) => <label key={m.player_id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, padding: "4px 6px", borderRadius: 6, background: off[m.player_id] ? "#F9F9F6" : "#F6FAF6", cursor: "pointer" }}>
          <input type="checkbox" checked={!off[m.player_id]} onChange={() => setOff((o) => ({ ...o, [m.player_id]: !o[m.player_id] }))} />
          <PosDot p={m.player} /><span style={{ flex: 1 }}>{fullName(m.player)} <span style={{ color: SOFT }}>({tierOf(m.player) || "—"}, {scoreOf(m.player).toFixed(1)})</span><span style={{ display: "block", fontSize: 12, color: MUTED }}>Why: {explainMove({ player: m.player, from: m.from, to: m.to }, teams, cfg, MAX)}</span></span>
          <span style={{ color: SOFT }}>{nameOf(m.from)} → <b style={{ color: INK }}>{nameOf(m.to)}</b></span>
        </label>)}
      </div>
    </>}
  </Modal>;
}

function SwapsModal({ teams, pins, locks, cfg, MAX, onClose, onApply }) {
  const list = useMemo(() => findSwaps(teams, pins, cfg, { limit: 6, max: MAX, locks }), [teams, pins, cfg, MAX, locks]);
  const nm = (id) => teams.find((t) => t.id === id)?.name || "?";
  return <Modal title="Swap finder" onClose={onClose} width={620}>
    <p style={{ marginTop: 0, fontSize: 13, color: MUTED }}>One-for-one swaps between open teams that improve balance without breaking goalie or keep-together / keep-apart rules.</p>
    {list.length === 0 && <p style={{ color: SOFT }}>No swap improves things. The teams are about as even as these players allow.</p>}
    {list.map((s, i) => <div key={i} style={{ border: `1px solid ${LINE}`, borderRadius: 10, padding: 10, marginBottom: 8, display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{ flex: 1, fontSize: 13 }}>
        <div><b>{fullName(s.a)}</b> <span style={{ color: SOFT }}>({nm(s.teamA)}, {scoreOf(s.a).toFixed(1)})</span> ⇄ <b>{fullName(s.b)}</b> <span style={{ color: SOFT }}>({nm(s.teamB)}, {scoreOf(s.b).toFixed(1)})</span></div>
        <div style={{ color: MUTED, fontSize: 12 }}>Spread {s.spreadBefore.toFixed(1)} → {s.spreadAfter.toFixed(1)} pts{s.samePos ? " · same position" : " · different positions"}</div>
        <div style={{ color: SOFT, fontSize: 12, marginTop: 2 }}>{explainSwap(s, teams, MAX)}</div>
      </div>
      <button style={btn("primary")} onClick={() => onApply(s)}>Apply</button>
    </div>)}
  </Modal>;
}

function PlansModal({ plans, readOnly, byId, teams, MAX, onClose, onSave, onRestore, onDelete }) {
  const [name, setName] = useState(""); const [cmp, setCmp] = useState(null);   // { id, against }
  const planSpreads = useMemo(() => Object.fromEntries(plans.map((x) => [x.id, comparePlans(currentAssign(teams), x.assign || {}, byId, teams, MAX).spreadTo])), [plans, teams, byId, MAX]);
  const bestPlan = plans.length > 1 ? plans.reduce((a, x) => (planSpreads[x.id] < planSpreads[a.id] ? x : a), plans[0]).id : null;
  const nm = (id) => (id === null ? "Unassigned" : (teams.find((t) => t.id === id) || {}).name || "?");
  const shown = useMemo(() => {
    if (!cmp) return null; const pl = plans.find((x) => x.id === cmp.id); if (!pl) return null;
    const other = cmp.against === "now" ? currentAssign(teams) : (plans.find((x) => x.id === cmp.against) || {}).assign || {};
    return { pl, other, res: comparePlans(other, pl.assign || {}, byId, teams, MAX) };
  }, [cmp, plans, teams, byId, MAX]);
  return <Modal title="Plans (saved versions)" onClose={onClose} width={520}>
    <p style={{ marginTop: 0, fontSize: 13, color: MUTED }}>Save the current rosters under a name to try another idea, then come back to it. Restoring only moves players — it never deletes anyone.</p>
    <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Balanced v2" style={{ flex: 1, padding: 8, border: `1px solid ${LINE}`, borderRadius: 8 }} />
      <button style={btn("primary")} onClick={() => { onSave(name); setName(""); }}>Save current</button>
    </div>
    {plans.length === 0 && <p style={{ color: SOFT, fontSize: 13 }}>No saved plans yet.</p>}
    {shown && <div style={{ background: PAPER, borderRadius: 10, padding: 10, marginBottom: 10 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
        <b>{shown.pl.name}</b> compared with
        <select value={cmp.against} onChange={(e) => setCmp({ ...cmp, against: e.target.value })} aria-label="Compare with" style={{ border: `1px solid ${LINE}`, borderRadius: 8, padding: "3px 6px" }}>
          <option value="now">the rosters right now</option>{plans.filter((x) => x.id !== cmp.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </div>
      <div style={{ fontSize: 13, margin: "6px 0" }}>Spread <b style={{ fontFamily: F_NUM }}>{shown.res.spreadFrom.toFixed(1)}</b> → <b style={{ fontFamily: F_NUM }}>{shown.res.spreadTo.toFixed(1)}</b> pts if you restore it. {shown.res.moves.length} player{shown.res.moves.length === 1 ? "" : "s"} would move.</div>
      {shown.res.moves.length === 0 && <div style={{ fontSize: 13, color: SOFT }}>No differences.</div>}
      <div style={{ maxHeight: 200, overflowY: "auto", display: "grid", gap: 2 }}>{shown.res.moves.map((m) => <div key={m.player.id} style={{ fontSize: 12 }}><b>{fullName(m.player)}</b> <span style={{ color: SOFT }}>{nm(m.from)} → </span><b>{nm(m.to)}</b></div>)}</div>
    </div>}
    {plans.map((p) => <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", borderTop: `1px solid ${LINE}` }}>
      <div style={{ flex: 1 }}><b>{p.name}</b><div style={{ fontSize: 12, color: SOFT }}>{p.created_at}{p.by ? ` · ${p.by}` : ""} · {p.count} players · spread <b style={{ fontFamily: F_NUM }}>{planSpreads[p.id].toFixed(1)}</b>{bestPlan === p.id && <span style={{ ...chip({ bg: "#DCFCE7", color: "#166534" }), marginLeft: 6 }}>Most even</span>}</div></div>
      <button style={btn()} onClick={() => setCmp(cmp && cmp.id === p.id ? null : { id: p.id, against: "now" })} aria-pressed={!!cmp && cmp.id === p.id}>Compare</button>
      <button style={btn()} disabled={readOnly} onClick={() => onRestore(p.id)}>Restore</button>
      <button style={btn("ghost")} onClick={() => onDelete(p.id)} aria-label={`Delete plan ${p.name}`}>✕</button>
    </div>)}
  </Modal>;
}

function PublishModal({ data, readOnly, teams, onClose, call, flash, lockAll }) {
  const [sp, setSp] = useState(null), [busy, setBusy] = useState(false), [ask, setAsk] = useState(null), [typed, setTyped] = useState("");
  const fails = data.gate.filter((g) => g.level === "fail"), published = data.stage === "published";
  const ICON = { ok: "✅", warn: "⚠️", fail: "⛔" };
  const copy = (t) => { try { navigator.clipboard.writeText(t); flash("Link copied"); } catch (e) { flash("Copy failed — select and copy the link manually.", "err"); } };
  const toggleReview = async (enable) => { try { await call("/rosters/review", "POST", { division: data.division, enable }); } catch (e) { flash(e.message, "err"); } };
  const [pv, setPv] = useState(null);
  const preview = async () => { try { setPv(await call(`/rosters/publish-preview?division=${encodeURIComponent(data.division)}`)); } catch (e) { flash(e.message, "err"); } };
  const checkSp = async () => { try { setSp(await call(`/rosters/sportspress?division=${encodeURIComponent(data.division)}`)); } catch (e) { flash(e.message, "err"); } };
  const publish = async (resend) => {
    /* confirmation is the typed PUBLISH step in the footer */
    setBusy(true);
    try { const r = await call("/rosters/publish", "POST", { division: data.division, resend }); const pr = r.publish_result || {}; flash(`Published. Emails sent: ${pr.sent || 0}, failed: ${pr.failed || 0}, skipped: ${pr.skipped || 0}`); }
    catch (e) { flash(e.message, "err"); } finally { setBusy(false); }
  };
  return <Modal title="Review & publish" onClose={onClose} width={640}
    footer={ask ? <>
      <label style={{ fontSize: 13, flex: 1, minWidth: 220 }}>{ask === "resend" ? "Email every rostered player again?" : "Publish and email every rostered player their team?"} This cannot be undone. Type <b>PUBLISH</b> to confirm:{" "}
        <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type PUBLISH to confirm" style={{ padding: 6, border: `1px solid ${LINE}`, borderRadius: 8, width: 110, marginLeft: 4 }} /></label>
      <button style={btn()} onClick={() => { setAsk(null); setTyped(""); }}>Cancel</button>
      <button style={btn("primary")} disabled={busy || typed.trim().toUpperCase() !== "PUBLISH"} onClick={() => { const again = ask === "resend"; setAsk(null); setTyped(""); publish(again); }}>{ask === "resend" ? "Resend emails" : "Publish & email"}</button>
    </> : published ? <button style={btn()} disabled={busy} onClick={() => setAsk("resend")}>Resend emails</button>
      : <button style={btn("primary")} disabled={busy || fails.length > 0} onClick={() => setAsk("publish")} title={fails.length ? "Fix the blockers first" : ""}>Publish & email players</button>}>
    

<h4 style={{ margin: "0 0 6px", fontFamily: F_HEAD }}>Checklist</h4>
    {data.gate.map((g) => <div key={g.key} style={{ fontSize: 14, padding: "3px 0" }}>{ICON[g.level]} {g.text}</div>)}
    {!published && <div style={{ margin: "10px 0" }}>
      <button style={btn()} onClick={() => lockAll(true)} disabled={!teams.length}>Lock all teams</button>{" "}
      <button style={btn("ghost")} onClick={() => lockAll(false)} disabled={!teams.length}>Unlock all</button>
    </div>}
    <h4 style={{ margin: "16px 0 6px", fontFamily: F_HEAD }}>Committee review link</h4>
    {data.review.active ? <>
      <div style={{ display: "flex", gap: 6 }}><input readOnly value={data.review.url} onFocus={(e) => e.target.select()} style={{ flex: 1, padding: 8, border: `1px solid ${LINE}`, borderRadius: 8, fontSize: 12 }} /><button style={btn()} onClick={() => copy(data.review.url)}>Copy</button><button style={btn("ghost")} onClick={() => toggleReview(false)}>Turn off</button></div>
      <p style={{ fontSize: 12, color: SOFT, margin: "6px 0" }}>Anyone with this link can view rosters (names, positions and tier only) and leave comments or approve a team. Turn it off when you are done.</p>
      {data.review.moves_since_approval > 0 && <div style={{ fontSize: 13, background: "#FEF3C7", color: "#92400E", borderRadius: 8, padding: "6px 10px", margin: "6px 0" }}><b>{data.review.moves_since_approval} roster change{data.review.moves_since_approval === 1 ? "" : "s"} since the latest approval.</b> Approvals given before a change no longer count. Ask reviewers to look again.</div>}
      {approvalRows(data.review, teams).map(({ team, fresh, stale }) => <div key={team.id} style={{ fontSize: 13 }}>{fresh.length ? "✅" : stale.length ? "⚠️" : "⬜"} {team.name}{fresh.length ? ` — approved by ${fresh.join(", ")}` : ""}{stale.length ? ` — out of date: ${stale.join(", ")} approved before the rosters changed` : ""}</div>)}
      {data.review.comments.length > 0 && <div style={{ marginTop: 8 }}>{data.review.comments.map((c) => <div key={c.id} style={{ fontSize: 13, background: PAPER, borderRadius: 8, padding: "6px 10px", marginBottom: 4 }}><b>{c.name}</b>{c.team_id ? ` on ${teams.find((t) => t.id === c.team_id)?.name || "a team"}` : ""}: {c.text}</div>)}</div>}
    </> : <button style={btn()} disabled={readOnly} onClick={() => toggleReview(true)}>Create review link</button>}
    {published && data.published.url && <><h4 style={{ margin: "16px 0 6px", fontFamily: F_HEAD }}>Public roster page</h4>
      <div style={{ display: "flex", gap: 6 }}><input readOnly value={data.published.url} onFocus={(e) => e.target.select()} style={{ flex: 1, padding: 8, border: `1px solid ${LINE}`, borderRadius: 8, fontSize: 12 }} /><button style={btn()} onClick={() => copy(data.published.url)}>Copy</button></div></>}
    <h4 style={{ margin: "16px 0 6px", fontFamily: F_HEAD }}>Who will be emailed (dry run)</h4>
    <p style={{ fontSize: 12, color: SOFT, margin: "0 0 6px" }}>Shows each player who would be told their team, and anyone who would be skipped. Nothing is sent. Publishing sends these emails from this site (the plugin), separate from Constant Contact.</p>
    <button style={btn()} onClick={preview}>Preview emails</button>
    {pv && <div style={{ marginTop: 8, fontSize: 13 }}>
      <div><b>{pv.will_send}</b> would be emailed, <b>{pv.will_skip}</b> skipped.</div>
      {pv.sample_subject && <div style={{ background: PAPER, borderRadius: 8, padding: "6px 10px", margin: "6px 0" }}><b>Subject:</b> {pv.sample_subject}<br /><span style={{ color: MUTED }}>{pv.sample_body}</span></div>}
      {pv.skipped.length > 0 && <div style={{ color: "#92400E" }}>Skipped: {pv.skipped.map((x) => `${x.name} (${x.reason})`).join("; ")}</div>}
      <details style={{ marginTop: 4 }}><summary style={{ cursor: "pointer" }}>Show recipients by team</summary><div style={{ maxHeight: 220, overflowY: "auto", fontSize: 12 }}>{Object.entries(pv.recipients.reduce((m, x) => { (m[x.team] = m[x.team] || []).push(x); return m; }, {})).map(([tm, list]) => <div key={tm} style={{ marginTop: 4 }}><b>{tm}</b> <span style={{ color: SOFT }}>({list.length})</span>{list.map((x, i) => <div key={i}>{x.name} <span style={{ color: SOFT }}>· {x.to}</span></div>)}</div>)}{pv.will_send > pv.recipients.length && <div style={{ color: SOFT, marginTop: 4 }}>Showing the first {pv.recipients.length} of {pv.will_send}.</div>}</div></details>
    </div>}
    <h4 style={{ margin: "16px 0 6px", fontFamily: F_HEAD }}>SportsPress check (dry run)</h4>
    <p style={{ fontSize: 12, color: SOFT, margin: "0 0 6px" }}>Shows which teams and players already exist in SportsPress. Nothing is created or changed.</p>
    <button style={btn()} onClick={checkSp}>Run check</button>
    {sp && (!sp.available ? <p style={{ fontSize: 13, color: SOFT }}>SportsPress is not active on this site.</p> : <div style={{ marginTop: 8, fontSize: 13 }}>
      <div><b>{sp.unmatched_teams}</b> team(s) and <b>{sp.unmatched_players}</b> player(s) have no SportsPress match by name.</div>
      {sp.teams.map((t) => <div key={t.team} style={{ marginTop: 4 }}>{t.matched ? "✅" : "⛔"} {t.team}{t.players.filter((p) => !p.matched).length ? <span style={{ color: SOFT }}> — no match: {t.players.filter((p) => !p.matched).map((p) => p.name).join(", ")}</span> : ""}</div>)}
    </div>)}
  </Modal>;
}

function RulesModal({ sum, readOnly, onClose, onPeek, onUnlock, onRemoveRule }) {
  const [only, setOnly] = useState("all");
  const rows = sum.rows.filter((r) => only === "all" || (only === "broken" && r.broken) || (only === "locked" && r.held) || (only === "rules" && r.rules.length));
  const tab = (k, label, n) => <button key={k} style={btn(only === k ? "primary" : "ghost", { padding: "3px 10px", fontSize: 12 })} aria-pressed={only === k} onClick={() => setOnly(k)}>{label} {n}</button>;
  return <Modal title="Rules & locks" onClose={onClose} width={640}>
    <p style={{ marginTop: 0, fontSize: 13, color: MUTED }}>Every player who is held in place, has a keep-together/apart rule, or captains a team. 🔒 locked players are never moved by Auto-balance or Find swaps.{sum.onLockedTeams > 0 ? ` ${sum.onLockedTeams} more player${sum.onLockedTeams === 1 ? " is" : "s are"} held because their whole team is locked.` : ""}</p>
    <div style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
      {tab("all", "All", sum.rows.length)}{tab("broken", "Broken", sum.broken)}{tab("locked", "🔒 Locked", sum.held)}{tab("rules", "With rules", sum.ruled)}
    </div>
    {rows.length === 0 && <p style={{ color: SOFT, fontSize: 13 }}>{sum.rows.length === 0 ? "Nothing yet. Open a player and tick “Lock to team”, or add a keep-together/apart rule." : "Nothing matches this filter."}</p>}
    <div style={{ display: "grid", gap: 6, maxHeight: "60vh", overflowY: "auto" }}>
      {rows.map((r) => <div key={r.player.id} style={{ border: `1px solid ${r.broken ? "#FCA5A5" : LINE}`, background: r.broken ? "#FEF2F2" : WHITE, borderRadius: 8, padding: "8px 10px", fontSize: 13 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <button style={{ background: "none", border: 0, padding: 0, fontWeight: 700, cursor: "pointer", color: INK, fontSize: 14, fontFamily: F_UI, textDecoration: "underline" }} onClick={() => onPeek(r.player.id)}>{fullName(r.player)}</button>
          <span style={{ color: SOFT }}>{r.teamName}</span>
          {r.held && <span style={chip({ bg: "#E0F2FE", color: "#075985" })}>🔒 Locked to team</span>}
          {r.captain && <span style={chip({ bg: "#FEF3C7", color: "#92400E" })}>Captain</span>}
          {r.teamLocked && <span style={chip({ bg: "#F3F4F6", color: MUTED })}>Team locked</span>}
          <span style={{ flex: 1 }} />
          {r.held && !readOnly && <button style={btn("ghost", { padding: "2px 8px", fontSize: 12 })} onClick={() => onUnlock(r.player.id)}>Unlock</button>}
        </div>
        {r.rules.map((x, i) => <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 4 }}>
          <span style={chip(x.type === "together" ? { bg: "#DCFCE7", color: "#166534" } : { bg: "#FEE2E2", color: "#991B1B" })}>{x.type === "together" ? "Together" : "Apart"}</span>
          <span style={{ flex: 1 }}>{fullName(x.other)} <span style={{ color: SOFT }}>({x.otherTeam})</span></span>
          <span style={{ fontWeight: 700, color: x.met === false ? "#991B1B" : x.met ? "#166534" : SOFT }}>{x.met === null ? "not placed yet" : x.met ? "✓ kept" : "✗ broken"}</span>
          {!readOnly && <button style={btn("ghost", { padding: "1px 7px", fontSize: 12 })} onClick={() => onRemoveRule(r.player.id, x.other.id)} aria-label="Remove rule">✕</button>}
        </div>)}
      </div>)}
    </div>
  </Modal>;
}

function ActivityModal({ division, call, onClose }) {
  const [d, setD] = useState(null);
  useEffect(() => { let live = true; (async () => { try { const r = await call(`/rosters/activity?division=${encodeURIComponent(division)}`); if (live) setD(r); } catch (e) { if (live) setD({ error: e.message }); } })(); return () => { live = false; }; }, [division, call]);
  return <Modal title="Activity" onClose={onClose} width={560}>
    {!d ? <p style={{ color: SOFT }}>Loading…</p> : d.error ? <p style={{ color: "#991B1B" }}>{d.error}</p> : <>
      <p style={{ marginTop: 0, fontSize: 13, color: MUTED }}>Every roster change for this division: who made it and when.{d.published_at ? ` Published ${d.published_at}.` : ""}</p>
      {d.changes_since_publish > 0 && <p style={{ background: "#FEF3C7", color: "#92400E", borderRadius: 8, padding: "6px 10px", fontSize: 13 }}>{d.changes_since_publish} move{d.changes_since_publish > 1 ? "s" : ""} since publishing. Players were not told.</p>}
      {d.items.length === 0 && <p style={{ color: SOFT }}>Nothing recorded yet.</p>}
      <div style={{ display: "grid", gap: 4 }}>{d.items.map((x) => <div key={x.id} style={{ borderTop: `1px solid ${LINE}`, padding: "6px 0", fontSize: 13 }}>
        <b>{x.title}</b>{x.moved ? ` (${x.moved})` : ""} <span style={{ color: SOFT }}>{x.at} · {x.by}</span>{x.notes ? <div style={{ color: MUTED }}>{x.notes}</div> : null}
      </div>)}</div>
    </>}
  </Modal>;
}

function RevealView({ teams, state, setState }) {
  const t = teams[state.i], players = [...t.players].sort((a, b) => scoreOf(b) - scoreOf(a));
  const next = useCallback(() => setState((s) => (s.shown < players.length ? { ...s, shown: s.shown + 1 } : s.i < teams.length - 1 ? { i: s.i + 1, shown: 0 } : s)), [players.length, teams.length, setState]);
  useEffect(() => { const h = (e) => { if (e.key === "Escape") setState(null); else if (e.key === " " || e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); next(); } }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [next, setState]);
  return <div onClick={next} style={{ position: "fixed", inset: 0, background: "#0f1020", color: WHITE, zIndex: 100002, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontFamily: F_UI, cursor: "pointer" }}>
    <div style={{ position: "absolute", top: 16, right: 20 }}><button style={btn("ghost")} onClick={(e) => { e.stopPropagation(); setState(null); }}>Exit (Esc)</button></div>
    <h1 style={{ fontFamily: F_HEAD, fontSize: 64, margin: 0, color: t.colour === "#666666" ? GOLD : t.colour }}>{t.name}</h1>
    <div style={{ marginTop: 24, display: "grid", gap: 8, minHeight: 300 }}>
      {players.slice(0, state.shown).map((p) => <div key={p.id} style={{ fontSize: 30, display: "flex", gap: 16 }}><span style={{ width: 120, color: "#9aa" }}>{POS_LABEL[effPos(p)] || ""}</span><span>{fullName(p)}{t.captain_player_id === p.id ? " (C)" : ""}</span></div>)}
    </div>
    <div style={{ position: "absolute", bottom: 20, color: "#889", fontSize: 14 }}>Click, Space or → to reveal · Team {state.i + 1} of {teams.length} · {state.shown}/{players.length}</div>
  </div>;
}
