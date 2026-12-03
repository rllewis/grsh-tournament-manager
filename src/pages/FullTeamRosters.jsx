/**
 * GRSH Captain Teams (page slug grsh-tm-full-teams, formerly "Full Team Rosters") - board-side view/edit/override
 * for captain-registered (pre-formed) teams. Admin-only.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import {
  filterAndSort, summarize, testTeamIds, bulkPlan, attentionCounts, divisionCounts, stripNumbers, teamReadiness,
  duplicatePlayers, maskEmail, chaseList, chaseText, expectedRows, encodeFilters, decodeFilters,
} from "../lib/fullTeamsEngine";
import {
  TeamRow, ColumnHeader, ListToolbar, RemoveTeamDialog, BulkRemoveDialog, RemovedPanel, DangerZone,
} from "./FullTeamRostersParts";

const CONFIG = typeof window !== "undefined" ? window.grshConfig || {} : {};

async function apiFetch(path, options = {}) {
  const res = await fetch(`${CONFIG.apiUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-WP-Nonce": CONFIG.nonce,
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || data.message || "Request failed"), { data });
  return data;
}

const UI = "-apple-system,'Segoe UI',Roboto,'Helvetica Neue',sans-serif";
const MONO = "'DM Mono',monospace";
const SOFT = "#4A4A58";          // body grey: 7:1 on the page cream
const INK = "#1a1a2e";
const adminLink = (page) => `admin.php?page=${page}`;

const POSITION_LABEL = { defenseman: "Defense", center: "Center", winger: "Winger", goaltender: "Goalie" };
const POSITION_COLOR = {
  defenseman: { bg: "#E8F0FE", color: "#1A3F8F" },
  center:     { bg: "#E8F8EF", color: "#1A5C35" },
  winger:     { bg: "#FDF3E8", color: "#7A4A18" },
  goaltender: { bg: "#FCE8E8", color: "#7A1818" },
};
const BAND_COLOR = {
  balanced:  { bg: "#E8F8EF", color: "#1A5C35", label: "Balanced" },
  review:    { bg: "#FEF3C7", color: "#92400E", label: "Review" },
  rebalance: { bg: "#FEE2E2", color: "#991B1B", label: "Rebalance" },
};
const TIER_OPTIONS = ["A1","A2","A3","B1","B2","B3","C1","C2","R1","R2","R3"];

// Focus ring that survives the sticky WP admin bar, plain-language helper classes.
const CSS = `
.ftr button:focus-visible,.ftr a:focus-visible,.ftr input:focus-visible,.ftr select:focus-visible,.ftr textarea:focus-visible,.ftr [role="button"]:focus-visible{outline:3px solid #1a1a2e;outline-offset:2px;box-shadow:0 0 0 5px #D4A017}
.ftr button,.ftr a,.ftr input,.ftr select,.ftr [role="button"]{scroll-margin-top:56px;scroll-margin-bottom:56px}
.ftr button[disabled]{cursor:not-allowed}
.ftr .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (prefers-reduced-motion: reduce){.ftr *{transition:none!important;animation:none!important}}
`;

function Pill({ bg, color, children, title }) {
  return <span title={title} style={{ display: "inline-block", background: bg, color, fontSize: 12,
    fontFamily: MONO, fontWeight: 500, padding: "1px 8px", borderRadius: 99, whiteSpace: "nowrap" }}>{children}</span>;
}

const inp = { fontFamily: MONO, fontSize: 13, width: "100%",
  background: "#fff", border: "1px solid #C9C6BA", borderRadius: 6, padding: "8px 10px",
  color: INK, outline: "none", boxSizing: "border-box" };
const btnPrimary = { fontFamily: UI, fontSize: 14, fontWeight: 600,
  background: INK, color: "#D4A017", border: "none", padding: "10px 18px", minHeight: 40,
  borderRadius: 8, cursor: "pointer", textDecoration: "none", display: "inline-block", boxSizing: "border-box" };
const btnGhost = { fontFamily: UI, fontSize: 14, background: "#fff", color: INK,
  border: "1px solid #B9B6AA", padding: "9px 16px", minHeight: 40, borderRadius: 8, cursor: "pointer", textDecoration: "none", display: "inline-block", boxSizing: "border-box" };
const errBox = { fontFamily: UI, fontSize: 14, color: "#991B1B",
  background: "#FEF2F2", border: "1px solid #FCA5A5", borderRadius: 6, padding: "8px 12px", margin: "8px 0" };

// ─── Detail view - add-player form ──────────────────────────────────────────
function AddPlayerForm({ onAdd, busy, error }) {
  const blank = { first_name: "", last_name: "", email: "", age: "", position: "",
    skill_tier_reported: "", years_experience: "", jersey_number: "", is_captain: false };
  const [form, setForm] = useState(blank);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const canSubmit = form.first_name.trim() && form.last_name.trim() && form.email.trim()
    && form.position && form.skill_tier_reported;

  const submit = async () => {
    const ok = await onAdd(form);
    if (ok) setForm(blank);
  };

  return (
    <div style={{ background: "#FAFAF8", border: "1px solid #E8E6DF", borderRadius: 12, padding: 16, marginBottom: 16 }}>
      <p style={{ fontFamily: UI, fontSize: 13, color: SOFT, margin: "0 0 10px", fontWeight: 600 }}>Add a player</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 8, marginBottom: 8 }}>
        <input style={inp} aria-label="First name" placeholder="First name" value={form.first_name} onChange={(e) => set("first_name", e.target.value)} />
        <input style={inp} aria-label="Last name" placeholder="Last name" value={form.last_name} onChange={(e) => set("last_name", e.target.value)} />
        <input style={inp} aria-label="Email" placeholder="Email" value={form.email} onChange={(e) => set("email", e.target.value)} />
        <input style={inp} aria-label="Age" type="number" placeholder="Age" value={form.age} onChange={(e) => set("age", e.target.value)} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 8, marginBottom: 8 }}>
        <select style={inp} aria-label="Position" value={form.position} onChange={(e) => set("position", e.target.value)}>
          <option value="">Position</option>
          {Object.entries(POSITION_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select style={inp} aria-label="Skill tier" value={form.skill_tier_reported} onChange={(e) => set("skill_tier_reported", e.target.value)}>
          <option value="">Tier</option>
          {TIER_OPTIONS.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <input style={inp} aria-label="Years of experience" type="number" placeholder="Years" value={form.years_experience} onChange={(e) => set("years_experience", e.target.value)} />
        <input style={inp} aria-label="Jersey number" type="number" placeholder="Jersey #" value={form.jersey_number} onChange={(e) => set("jersey_number", e.target.value)} />
      </div>
      {error && <div role="alert" style={errBox}>{error}</div>}
      <button disabled={busy || !canSubmit} onClick={submit}
        style={{ ...btnPrimary, width: "100%", opacity: (busy || !canSubmit) ? 0.5 : 1 }}>
        {busy ? "Adding…" : "Add to roster"}
      </button>
      {!canSubmit && <p style={{ fontFamily: UI, fontSize: 13, color: SOFT, margin: "6px 0 0" }}>Needs first name, last name, email, position and tier.</p>}
    </div>
  );
}

// ─── Detail view - roster row with "added by" attribution ──────────────────
function PlayerRow({ player, onRemove }) {
  const pc = POSITION_COLOR[player.position] || {};
  const initials = `${player.first_name?.[0] || "?"}${player.last_name?.[0] || ""}`;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 12px",
      background: "#fff", border: "1px solid #E8E6DF", borderRadius: 10, marginBottom: 6 }}>
      <div style={{ width: 34, textAlign: "center", fontFamily: MONO, fontSize: 13,
        fontWeight: 600, color: SOFT }}>
        {player.jersey_number !== null ? `#${player.jersey_number}` : "—"}
      </div>
      <div aria-hidden="true" style={{ width: 32, height: 32, borderRadius: "50%", background: INK, color: "#D4A017",
        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
        fontFamily: MONO, fontSize: 12, fontWeight: 500 }}>{initials}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: "'Fraunces',serif", fontSize: 14, fontWeight: 600, color: INK,
          display: "flex", alignItems: "center", gap: 5 }}>
          {player.first_name} {player.last_name}
          {player.is_captain && <Pill bg={INK} color="#D4A017" title="Captain">C</Pill>}
        </div>
        <div style={{ display: "flex", gap: 6, marginTop: 3, flexWrap: "wrap", alignItems: "center" }}>
          {pc.bg && <Pill bg={pc.bg} color={pc.color}>{POSITION_LABEL[player.position]}</Pill>}
          <Pill bg="#F0EFE8" color={SOFT}>{player.skill_tier_reported}</Pill>
          <span style={{ fontFamily: UI, fontSize: 13, color: SOFT }}>
            {player.age ? `age ${player.age}` : ""} {player.years_experience ? `· ${player.years_experience} yrs` : ""}
            {player.added_by ? ` · added by ${player.added_by}` : ""}
          </span>
        </div>
      </div>
      <button onClick={() => onRemove(player)} title={`Remove ${player.first_name} ${player.last_name}`} aria-label={`Remove ${player.first_name} ${player.last_name} from the roster`}
        style={{ width: 32, height: 32, border: "none", background: "transparent", cursor: "pointer", fontSize: 15, color: "#B91C1C" }}>✕</button>
    </div>
  );
}

// ─── Board review controls (status the captain sees) ────────────────────────
function ReviewControls({ team, busy, onSet }) {
  const [note, setNote] = useState("");
  const r = team.review || {};
  return (
    <div style={{ background: "#FAFAF8", border: "1px solid #E8E6DF", borderRadius: 10, padding: 12, marginTop: 14 }}>
      <p style={{ fontFamily: UI, fontSize: 14, color: SOFT, margin: "0 0 6px" }}>
        Review status: <strong>{r.label || "Submitted"}</strong>
      </p>
      {r.change_request && (
        <p style={{ fontFamily: UI, fontSize: 14, color: "#92400E", background: "#FEF3C7", borderRadius: 6, padding: "6px 8px", margin: "0 0 8px" }}>
          Captain asked for a change: {r.change_request}
        </p>
      )}
      <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} aria-label="Optional note the captain will see"
        placeholder="Optional note the captain will see"
        style={{ fontFamily: UI, fontSize: 14, width: "100%", boxSizing: "border-box", border: "1px solid #C9C6BA",
          borderRadius: 6, padding: 8, marginBottom: 8, resize: "vertical" }} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button disabled={busy} onClick={() => onSet("approved", note)} style={{ ...btnPrimary, opacity: busy ? 0.5 : 1 }}>Approve</button>
        <button disabled={busy} onClick={() => onSet("under_review", note)} style={{ ...btnGhost, opacity: busy ? 0.5 : 1 }}>Mark under review</button>
        <button disabled={busy} onClick={() => onSet("changes_requested", note)} style={{ ...btnGhost, opacity: busy ? 0.5 : 1 }}>Send back for changes</button>
      </div>
      <p style={{ fontFamily: UI, fontSize: 13, color: SOFT, margin: "8px 0 0" }}>
        Approve and Send back email the captain. Send back also unlocks the roster so they can edit. Mark under review does not email anyone.
      </p>
    </div>
  );
}

// ─── Five checks for scheduling ──────────────────────────────────────────────
function ReadinessCard({ team }) {
  const r = teamReadiness(team);
  return (
    <section aria-label="Ready for scheduling" style={{ background: "#fff", border: "1px solid #E8E6DF", borderRadius: 10, padding: 12, marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
        <p style={{ fontFamily: UI, fontSize: 14, fontWeight: 600, color: INK, margin: 0 }}>Ready for scheduling: {r.ok} of {r.total}</p>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={r.total} aria-valuenow={r.ok} aria-label="Checks passed"
          style={{ flex: "0 1 160px", height: 8, background: "#E8E6DF", borderRadius: 99, overflow: "hidden" }}>
          <div style={{ width: `${r.pct}%`, height: "100%", background: r.ok === r.total ? "#15803D" : "#B45309" }} />
        </div>
      </div>
      <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0, fontFamily: UI, fontSize: 14 }}>
        {r.items.map((i) => (
          <li key={i.key} style={{ color: i.ok ? "#14532D" : "#7C2D12", padding: "2px 0" }}>
            <span aria-hidden="true">{i.ok ? "✓" : "✗"}</span><span className="sr">{i.ok ? "Done: " : "To do: "}</span> {i.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ─── Detail view ─────────────────────────────────────────────────────────────
function TeamDetail({ teamId, listTeam, onBack, onRemoved }) {
  const [team, setTeam] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState(null);       // { player } for the 10 second Undo after a removal
  const undoTimer = useRef(null);

  const load = useCallback(() => {
    apiFetch(`/admin/full-teams/${teamId}`).then(setTeam).catch((e) => setError(e.message));
  }, [teamId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => () => { if (undoTimer.current) clearTimeout(undoTimer.current); }, []);

  const handleAdd = (payload) => {
    setBusy(true); setError("");
    return apiFetch(`/admin/full-teams/${teamId}/players`, { method: "POST", body: JSON.stringify(payload) })
      .then((t) => { setTeam(t); return true; })
      .catch((e) => { setError(e.data?.debug ? `${e.message} (${e.data.debug})` : e.message); return false; })
      .finally(() => setBusy(false));
  };

  // One click removes; the Undo bar puts the same player back with the same details (10 seconds).
  const handleRemove = (player) => {
    setError("");
    apiFetch(`/admin/full-teams/${teamId}/players/${player.roster_id}`, { method: "DELETE" })
      .then((t) => {
        setTeam(t);
        setUndo({ player });
        if (undoTimer.current) clearTimeout(undoTimer.current);
        undoTimer.current = setTimeout(() => setUndo(null), 10000);
      })
      .catch((e) => setError(e.message));
  };

  const handleUndo = () => {
    const p = undo && undo.player;
    if (!p) return;
    setUndo(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setBusy(true);
    apiFetch(`/admin/full-teams/${teamId}/players`, { method: "POST", body: JSON.stringify({
      first_name: p.first_name, last_name: p.last_name, email: p.email, age: p.age ?? "", position: p.position,
      skill_tier_reported: p.skill_tier_reported, years_experience: p.years_experience ?? "", jersey_number: p.jersey_number ?? "", is_captain: !!p.is_captain }) })
      .then(setTeam)
      .catch((e) => setError(`Could not put ${p.first_name} ${p.last_name} back: ${e.message}`))
      .finally(() => setBusy(false));
  };

  const handleReview = (status, note) => {
    setBusy(true); setError("");
    return apiFetch(`/admin/full-teams/${teamId}/review`, { method: "POST", body: JSON.stringify({ status, note }) })
      .then(setTeam).catch((e) => setError(e.message)).finally(() => setBusy(false));
  };

  const handleUnlock = () => {
    setBusy(true);
    apiFetch(`/admin/full-teams/${teamId}/unlock`, { method: "POST" })
      .then(setTeam).catch((e) => setError(e.message)).finally(() => setBusy(false));
  };

  if (!team) return <p role="status" style={{ fontFamily: UI, fontSize: 14, color: SOFT }}>{error || "Loading team…"}</p>;
  const band = BAND_COLOR[team.parity_action] || BAND_COLOR.balanced;
  const stat = (label, value) => (
    <div style={{ background: "#F0EFE8", borderRadius: 8, padding: 10 }}>
      <p style={{ fontFamily: UI, fontSize: 13, color: SOFT, margin: "0 0 2px" }}>{label}</p>
      <p style={{ fontFamily: "'Fraunces',serif", fontSize: 17, fontWeight: 700, margin: 0, fontVariantNumeric: "tabular-nums" }}>{value}</p>
    </div>
  );

  return (
    <div>
      <button onClick={onBack} style={{ fontFamily: UI, fontSize: 14, background: "transparent",
        border: "none", color: SOFT, cursor: "pointer", padding: "6px 0", marginBottom: 10, minHeight: 32 }}>← Back to all teams</button>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4, gap: 8, flexWrap: "wrap" }}>
        <h2 style={{ fontFamily: "'Fraunces',serif", fontSize: 22, fontWeight: 700, color: INK, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
          {team.name}
          {listTeam?.looks_test && <Pill bg="#EDE9FE" color="#5B21B6">Test?</Pill>}
        </h2>
        <Pill bg={team.draft_locked ? "#E8F8EF" : "#FEF3C7"} color={team.draft_locked ? "#1A5C35" : "#92400E"}>
          {team.draft_locked ? (team.review?.label || "Submitted") : (team.review?.status === "changes_requested" ? "Sent back" : "Not submitted")}
        </Pill>
      </div>
      <p style={{ fontFamily: UI, fontSize: 14, color: SOFT, margin: "0 0 4px" }}>
        {team.division_label} · Captain: {team.captain_name || "—"}
      </p>
      {team.updated_at && (
        <p style={{ fontFamily: UI, fontSize: 13, color: SOFT, margin: "0 0 16px" }}>
          Updated {new Date(team.updated_at.replace(" ", "T")).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}
        </p>
      )}

      {listTeam && <ReadinessCard team={{ ...listTeam, player_count: team.player_count, goalie_count: team.goalie_count ?? listTeam.goalie_count,
        draft_locked: team.draft_locked, review_status: team.review?.status ?? listTeam.review_status }} />}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: 10, marginBottom: 16 }}>
        {stat("Players", `${team.player_count} of ${team.max_players} (min ${team.min_players})`)}
        {stat("Skill score", team.skill_score !== null ? team.skill_score.toFixed(1) : "—")}
        {stat("Parity score", team.parity_score !== null ? team.parity_score.toFixed(1) : "—")}
        <div style={{ background: "#F0EFE8", borderRadius: 8, padding: 10 }}>
          <p style={{ fontFamily: UI, fontSize: 13, color: SOFT, margin: "0 0 2px" }}>Balance band</p>
          <Pill bg={band.bg} color={band.color}>{band.label}</Pill>
        </div>
      </div>

      <AddPlayerForm onAdd={handleAdd} busy={busy} error={error} />

      {undo && (
        <div role="status" style={{ display: "flex", alignItems: "center", gap: 12, background: "#FFFBEB", border: "1px solid #F59E0B", borderRadius: 8, padding: "8px 12px", margin: "0 0 10px", fontFamily: UI, fontSize: 14 }}>
          <span style={{ flex: 1 }}>Removed {undo.player.first_name} {undo.player.last_name}.</span>
          <button onClick={handleUndo} style={{ ...btnGhost, padding: "6px 14px", minHeight: 32 }}>Undo</button>
        </div>
      )}

      {team.players.length === 0 && <p style={{ fontFamily: UI, fontSize: 14, color: SOFT }}>No players on this roster yet. Add the first one above, or ask the captain to add them.</p>}
      {team.players.map((p) => <PlayerRow key={p.roster_id} player={p} onRemove={handleRemove} />)}

      {team.draft_locked && <ReviewControls team={team} busy={busy} onSet={handleReview} />}

      {team.draft_locked && (
        <button disabled={busy} onClick={handleUnlock}
          style={{ ...btnGhost, width: "100%", marginTop: 14, opacity: busy ? 0.5 : 1 }}>
          {busy ? "Unlocking…" : "Unlock roster (allow further changes)"}
        </button>
      )}

      {listTeam?.cleanup?.can_manage && <DangerZone team={listTeam} onRemove={() => setRemoving(true)} />}
      {removing && (
        <RemoveTeamDialog team={listTeam} api={apiFetch} onClose={() => setRemoving(false)} onRemoved={(msg) => { setRemoving(false); onRemoved(msg); }} />
      )}
    </div>
  );
}

// ─── Empty state ─────────────────────────────────────────────────────────────
function EmptyState({ expected, removedCount, onRefresh, checkedAt }) {
  return (
    <section aria-label="No captain teams yet" style={{ background: "#fff", border: "1px solid #E8E6DF", borderRadius: 14, padding: "28px 24px", maxWidth: 640, margin: "8px 0 0" }}>
      <h2 style={{ fontFamily: "'Fraunces',serif", fontSize: 20, fontWeight: 700, color: INK, margin: "0 0 6px" }}>No captain teams yet</h2>
      <p style={{ fontFamily: UI, fontSize: 15, color: SOFT, margin: "0 0 16px", lineHeight: 1.5 }}>
        This season has no teams that a captain registered as a group. Once a captain submits the form, their team shows up here for you to check.
        Checked {checkedAt}.
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <a href={adminLink("grsh-tm-invite-captain")} style={btnPrimary}>Invite a captain</a>
        <a href={adminLink("grsh-captain-sync")} style={btnGhost}>Check Captain Sync</a>
        <button style={btnGhost} onClick={onRefresh}>Refresh</button>
      </div>
      {expected && expected.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <p style={{ fontFamily: UI, fontSize: 14, fontWeight: 600, color: INK, margin: "0 0 4px" }}>What Settings expects</p>
          <ul style={{ margin: 0, paddingLeft: 18, fontFamily: UI, fontSize: 14, color: SOFT, lineHeight: 1.6 }}>
            {expected.map((r) => <li key={r.key}>{r.text}</li>)}
          </ul>
        </div>
      )}
      {removedCount > 0 && (
        <p style={{ fontFamily: UI, fontSize: 14, color: "#92400E", background: "#FEF3C7", borderRadius: 8, padding: "8px 12px", margin: "16px 0 0" }}>
          {removedCount} team{removedCount === 1 ? " was" : "s were"} removed earlier this season, so an empty list may be on purpose. You can restore them from Removed teams below.
        </p>
      )}
      <p style={{ fontFamily: UI, fontSize: 14, color: SOFT, margin: "16px 0 0" }}>
        Divisions that draft players are on <a href={adminLink("grsh-tm-rosters")} style={{ color: INK }}>Rosters</a>.
      </p>
    </section>
  );
}

const stripTile = (label, value, tone) => (
  <div key={label} role="listitem" style={{ background: "#fff", border: "1px solid #E8E6DF", borderRadius: 10, padding: "8px 14px", minWidth: 96 }}>
    <div style={{ fontFamily: "'Fraunces',serif", fontSize: 22, fontWeight: 700, color: tone === "warn" && value > 0 ? "#92400E" : INK, fontVariantNumeric: "tabular-nums" }}>{value}</div>
    <div style={{ fontFamily: UI, fontSize: 13, color: SOFT }}>{label}</div>
  </div>
);

// ─── Main component ─────────────────────────────────────────────────────────
export default function FullTeamRosters() {
  const [teams, setTeams] = useState(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);       // the list row for the open team
  const [filters, setFilters] = useState(() => decodeFilters(typeof window !== "undefined" ? window.location.search : ""));
  const [picked, setPicked] = useState([]);              // team ids ticked for bulk removal
  const [notice, setNotice] = useState(null);            // { type: "ok" | "err", text }
  const [bulkOpen, setBulkOpen] = useState(false);
  const [removed, setRemoved] = useState([]);
  const [restoringId, setRestoringId] = useState(null);
  const [checkedAt, setCheckedAt] = useState("");
  const [expected, setExpected] = useState(null);        // Captain Sync's expected vs registered, null when unavailable
  const [overlap, setOverlap] = useState(null);          // { running, done, total, rows, failed }
  const [chaseOpen, setChaseOpen] = useState(false);
  const searchRef = useRef(null);

  const stamp = () => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  const load = useCallback(() => {
    setError("");
    apiFetch("/admin/full-teams").then((t) => { setTeams(t); setCheckedAt(stamp()); }).catch((e) => setError(e.message));
  }, []);

  // Admin-only; a committee member simply gets nothing back and the panel stays hidden.
  const loadRemoved = useCallback(() => {
    apiFetch("/admin/full-teams/removed").then(setRemoved).catch(() => setRemoved([]));
  }, []);

  // Settings' expected team counts, from Captain Sync. Optional: the page works without it.
  const loadExpected = useCallback(() => {
    apiFetch("/captain-sync/overview").then((o) => setExpected(expectedRows(o && o.balance && o.balance.rows))).catch(() => setExpected(null));
  }, []);

  useEffect(() => { load(); loadRemoved(); loadExpected(); }, [load, loadRemoved, loadExpected]);

  // Drop ticks for teams that no longer exist after a reload.
  useEffect(() => {
    if (teams) setPicked((p) => p.filter((id) => teams.some((t) => t.id === id)));
  }, [teams]);

  // Keep the filters in the address bar so a filtered view can be bookmarked or sent on. No database involved.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      ["q", "div", "st", "show", "sort", "need"].forEach((k) => params.delete(k));
      new URLSearchParams(encodeFilters(filters)).forEach((v, k) => params.set(k, v));
      window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
    } catch (e) { /* address bar not available: filters still work */ }
  }, [filters]);

  // "/" jumps to search, as on the Rosters page.
  useEffect(() => {
    const h = (e) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target && e.target.tagName) || "";
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag) || (e.target && e.target.isContentEditable)) return;
      if (searchRef.current) { e.preventDefault(); searchRef.current.focus(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const afterChange = (text) => {
    setNotice({ type: "ok", text });
    setSelected(null); setBulkOpen(false); setPicked([]);
    load(); loadRemoved(); loadExpected();
  };

  const handleRestore = (item) => {
    setRestoringId(item.audit_id);
    apiFetch("/captain-sync/restore-team", { method: "POST", body: JSON.stringify({ audit_id: item.audit_id }) })
      .then((r) => { setNotice({ type: "ok", text: r.message || "Team restored." }); load(); loadRemoved(); loadExpected(); })
      .catch((e) => setNotice({ type: "err", text: e.message }))
      .finally(() => setRestoringId(null));
  };

  // Looks at every team's roster (four requests at a time) and lists players who are on more than one captain team.
  const runOverlapCheck = async () => {
    const list = (teams || []).filter((t) => !t.looks_test);
    setOverlap({ running: true, done: 0, total: list.length, rows: [], failed: 0 });
    const detail = {}; let done = 0, failed = 0; const queue = [...list];
    const worker = async () => {
      while (queue.length) {
        const t = queue.shift();
        try { const d = await apiFetch(`/admin/full-teams/${t.id}`); detail[t.id] = { id: t.id, name: t.name, players: d.players || [] }; }
        catch (e) { failed++; }
        done++; setOverlap((o) => (o ? { ...o, done } : o));
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    setOverlap({ running: false, done, total: list.length, rows: duplicatePlayers(detail), failed });
  };

  const copyChase = (rows) => {
    const text = chaseText(rows);
    const ok = () => setNotice({ type: "ok", text: `Copied ${rows.length} captain${rows.length === 1 ? "" : "s"} to the clipboard. Nothing was sent.` });
    const fail = () => setNotice({ type: "err", text: "Could not copy. Select the list and copy it by hand." });
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, fail); else fail();
  };

  const page = { fontFamily: "'Fraunces',Georgia,serif", background: "#F6F5F0",
    minHeight: "100vh", padding: "20px 24px 60px" };

  if (selected) {
    return (
      <div className="ftr" style={page}>
        <style>{CSS}</style>
        <TeamDetail teamId={selected.id} listTeam={selected} onBack={() => { setSelected(null); load(); }} onRemoved={afterChange} />
      </div>
    );
  }

  const canManage = !!teams && teams.some((t) => t.cleanup && t.cleanup.can_manage);
  const shown = teams ? filterAndSort(teams, filters) : [];
  const summary = summarize(teams || []);
  const strip = stripNumbers(teams || []);
  const divisionChips = divisionCounts(teams || []);
  const attnCounts = attentionCounts(teams || []);
  const divisionLabels = Object.fromEntries(divisionChips.map((d) => [d.key, d.label]));
  const chase = chaseList(teams || []);
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const gaps = (expected || []).filter((r) => r.delta !== 0);

  return (
    <div className="ftr" style={page}>
      <style>{CSS}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ fontFamily: "'Fraunces',serif", fontSize: 26, fontWeight: 700, color: INK, margin: "0 0 4px" }}>Captain Teams</h1>
        {teams && <p style={{ fontFamily: UI, fontSize: 14, color: SOFT, margin: 0 }}>
          {teams.length} team{teams.length === 1 ? "" : "s"} this season · checked {checkedAt}{" "}
          <button style={{ background: "none", border: 0, padding: "4px 2px", color: INK, textDecoration: "underline", cursor: "pointer", fontFamily: UI, fontSize: 14 }} onClick={() => { load(); loadRemoved(); loadExpected(); }}>Refresh</button>
        </p>}
      </div>
      <p style={{ fontFamily: UI, fontSize: 15, color: SOFT, margin: "0 0 6px", maxWidth: 720 }}>
        Teams a captain signed up as a group. They are not part of the draft.
      </p>
      <p style={{ fontFamily: UI, fontSize: 14, color: SOFT, margin: "0 0 16px" }}>
        Related: <a href={adminLink("grsh-tm-invite-captain")} style={{ color: INK }}>Invite Captain</a> · <a href={adminLink("grsh-captain-sync")} style={{ color: INK }}>Captain Sync</a> · <a href={adminLink("grsh-tm-rosters")} style={{ color: INK }}>Rosters (draft pool)</a>
      </p>

      {notice && (
        <div role="status" style={{ ...errBox, color: notice.type === "ok" ? "#14532D" : "#991B1B",
          background: notice.type === "ok" ? "#F0FDF4" : "#FEF2F2", border: `1px solid ${notice.type === "ok" ? "#86EFAC" : "#FCA5A5"}`,
          display: "flex", justifyContent: "space-between", gap: 12 }}>
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss" style={{ background: "transparent", border: "none", cursor: "pointer", color: "inherit", minWidth: 32, minHeight: 32 }}>✕</button>
        </div>
      )}
      {error && (
        <div role="alert" style={{ ...errBox, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <span>The list did not load: {error}. This is not the same as having no teams.</span>
          <button style={{ ...btnGhost, padding: "6px 14px", minHeight: 32 }} onClick={() => { load(); loadRemoved(); }}>Retry</button>
        </div>
      )}
      {!teams && !error && (
        <div aria-busy="true" role="status">
          <span className="sr">Loading captain teams</span>
          {[0, 1, 2].map((i) => <div key={i} style={{ height: 52, background: "#EBEAE2", borderRadius: 10, marginBottom: 8, maxWidth: 1000 }} />)}
        </div>
      )}

      {teams && teams.length === 0 && (
        <EmptyState expected={expected} removedCount={removed.length} checkedAt={checkedAt} onRefresh={() => { load(); loadRemoved(); loadExpected(); }} />
      )}

      {teams && teams.length > 0 && (
        <>
          <div role="list" aria-label="Totals" style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "0 0 14px" }}>
            {stripTile("Teams", strip.teams)}
            {stripTile("Players", strip.players)}
            {stripTile("Approved", strip.approved)}
            {stripTile("Short of players", strip.short, "warn")}
            {stripTile("No goalie", strip.noGoalie, "warn")}
            {stripTile("Waivers missing", strip.waiversOpen, "warn")}
            {stripTile("No deposit", strip.noDeposit, "warn")}
          </div>

          {gaps.length > 0 && (
            <div style={{ fontFamily: UI, fontSize: 14, color: "#92400E", background: "#FEF3C7", borderRadius: 8, padding: "8px 12px", margin: "0 0 14px", maxWidth: 760 }}>
              <strong>Compared with Settings:</strong> {gaps.map((r) => r.text).join(" · ")}
            </div>
          )}

          <ListToolbar filters={filters} setFilters={setFilters} divisionChips={divisionChips} attnCounts={attnCounts} summary={summary} canManage={canManage}
            selectedCount={picked.length} shownCount={shown.length} searchRef={searchRef}
            onSelectTest={() => setPicked(testTeamIds(teams))}
            onSelectShown={() => setPicked(shown.map((t) => t.id))}
            onClearSelection={() => setPicked([])}
            onBulkRemove={() => setBulkOpen(true)} />
          <p className="sr" role="status">{shown.length} of {teams.length} teams shown</p>
          <div style={{ overflowX: "auto" }}>
            <ColumnHeader canManage={canManage} />
            {shown.map((t) => (
              <TeamRow key={t.id} team={t} canManage={canManage} selected={picked.includes(t.id)} onToggle={toggle} onOpen={setSelected} />
            ))}
          </div>
          {shown.length === 0 && (
            <p style={{ fontFamily: UI, fontSize: 15, color: SOFT }}>
              No teams match these filters.{" "}
              <button style={{ background: "transparent", border: "none", color: INK, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: "inherit", padding: 0 }}
                onClick={() => setFilters({ q: "", division: "all", status: "all", show: "all", sort: filters.sort, attn: "all" })}>Clear filters</button>
            </p>
          )}

          <section aria-label="Checks and lists" style={{ marginTop: 22, display: "grid", gap: 12, maxWidth: 760 }}>
            <div style={{ background: "#fff", border: "1px solid #E8E6DF", borderRadius: 10, padding: 14 }}>
              <p style={{ fontFamily: UI, fontSize: 15, fontWeight: 600, color: INK, margin: "0 0 4px" }}>Players on two teams</p>
              <p style={{ fontFamily: UI, fontSize: 14, color: SOFT, margin: "0 0 8px" }}>
                Looks through every captain team and lists anyone whose email is on more than one. It only reads; nothing is changed. It does not look at the draft pool.
              </p>
              <button style={btnGhost} disabled={!!(overlap && overlap.running)} onClick={runOverlapCheck}>
                {overlap && overlap.running ? `Checking… ${overlap.done} of ${overlap.total}` : overlap ? "Check again" : "Check for players on two teams"}
              </button>
              {overlap && !overlap.running && (
                <div role="status" style={{ marginTop: 10, fontFamily: UI, fontSize: 14, color: SOFT }}>
                  {overlap.failed > 0 && <p style={{ color: "#991B1B", margin: "0 0 6px" }}>{overlap.failed} team{overlap.failed === 1 ? "" : "s"} could not be read, so this result is incomplete.</p>}
                  {overlap.rows.length === 0
                    ? <p style={{ margin: 0 }}>No one is on two captain teams ({overlap.total - overlap.failed} teams checked). Test-looking teams were skipped.</p>
                    : <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
                        {overlap.rows.map((r) => <li key={r.email}><strong>{r.name || maskEmail(r.email)}</strong> ({maskEmail(r.email)}) is on {r.teams.map((t) => t.name).join(" and ")}</li>)}
                      </ul>}
                </div>
              )}
            </div>

            <div style={{ background: "#fff", border: "1px solid #E8E6DF", borderRadius: 10, padding: 14 }}>
              <button onClick={() => setChaseOpen((o) => !o)} aria-expanded={chaseOpen}
                style={{ display: "flex", width: "100%", minHeight: 32, alignItems: "center", gap: 8, textAlign: "left", fontFamily: UI, fontSize: 15, fontWeight: 600, background: "transparent", border: "none", cursor: "pointer", color: INK, padding: 0 }}>
                <span aria-hidden="true">{chaseOpen ? "▾" : "▸"}</span> Captains who have not submitted ({chase.length})
              </button>
              {chaseOpen && (
                <div style={{ marginTop: 8 }}>
                  <p style={{ fontFamily: UI, fontSize: 14, color: SOFT, margin: "0 0 8px" }}>
                    A list for you to use in Constant Contact or a message of your own. Nothing is sent from here, and copying is not recorded in the history. Teams that look like test data are left out.
                  </p>
                  {chase.length === 0 ? <p style={{ fontFamily: UI, fontSize: 14, color: SOFT, margin: 0 }}>Every team has been submitted.</p> : (
                    <>
                      <ul style={{ margin: "0 0 10px", paddingLeft: 18, fontFamily: UI, fontSize: 14, color: SOFT, lineHeight: 1.6 }}>
                        {chase.map((c) => <li key={c.id}><strong style={{ color: INK }}>{c.captain || "No captain name"}</strong>, {c.team} ({c.division}), {c.status.toLowerCase()}{c.email ? "" : ", no email on file"}</li>)}
                      </ul>
                      <button style={btnGhost} onClick={() => copyChase(chase)}>Copy list ({chase.length})</button>
                    </>
                  )}
                </div>
              )}
            </div>
          </section>
        </>
      )}

      <RemovedPanel items={removed} divisionLabels={divisionLabels} busyId={restoringId} onRestore={handleRestore} />

      {bulkOpen && (
        <BulkRemoveDialog plan={bulkPlan(teams || [], picked)} api={apiFetch} onClose={() => setBulkOpen(false)} onDone={afterChange} />
      )}
    </div>
  );
}
