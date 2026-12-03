// Pure helpers for the Players page: activity timeline, division health, nudge rules.
// Everything here works from data the Players API already returns. Nothing is sent anywhere.

const DAY = 86400000;

// MySQL "YYYY-MM-DD HH:MM:SS" (site time) -> Date. Returns null when missing or unreadable.
export function parseWhen(s) {
  if (!s) return null;
  const d = new Date(String(s).replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d;
}

export const isImportedRecord = (p) => !!p.imported_at || /historical import/i.test(p.notes || "");

// A registration that came from a real form submission (not the historical import).
export const isFormRegistration = (p) =>
  p.registered_this_season !== false && !!parseWhen(p.registered_at) && !isImportedRecord(p);

export const daysSince = (s, now = new Date()) => {
  const d = parseWhen(s);
  return d ? Math.floor((now.getTime() - d.getTime()) / DAY) : null;
};

// ---------- nudge rules (lists for a human to act on, never auto-sent) ----------

// Invited at least `days` ago, never opened the invite, and still not registered.
export function invitedNotOpened(p, invites, now = new Date(), days = 7) {
  if (p.registered_this_season !== false) return false;
  const i = invites?.[p.id];
  if (!i || i.opened_at) return false;
  const d = daysSince(i.sent_at, now);
  return d !== null && d >= days;
}

// Registered by form at least `days` ago and payment still pending (waived subs are not "pending").
export function unpaidForDays(p, now = new Date(), days = 7) {
  if (p.registered_this_season === false || p.payment_status !== "pending") return false;
  const d = daysSince(p.registered_at, now);
  return d !== null && d >= days;
}

// ---------- Player 360 timeline ----------

export function playerTimeline(p, invite) {
  const ev = [];
  const add = (when, label, kind, detail) => { const d = parseWhen(when); if (d) ev.push({ when: d, label, kind, detail }); };
  if (invite) {
    add(invite.sent_at, invite.send_count > 1 ? `Renewal invite sent (${invite.send_count} times, latest shown)` : "Renewal invite sent", "invite");
    add(invite.opened_at, invite.open_count > 1 ? `Opened the invite (${invite.open_count} times)` : "Opened the invite", "invite");
  }
  if (p.registered_this_season !== false && p.registered_at) {
    add(p.registered_at, isImportedRecord(p) ? "Registration record created by the historical import" : "Registered for this season", isImportedRecord(p) ? "import" : "register");
  }
  if (p.imported_at && p.imported_at !== p.registered_at) add(p.imported_at, "Imported from history", "import");
  if (p.payment_status === "paid") ev.push({ when: null, label: `Paid${p.payment_method ? " by " + p.payment_method : ""}${p.amount_paid ? " ($" + p.amount_paid + ")" : ""}`, kind: "pay", detail: "Payment date is not stored on the player record" });
  if (p.payment_status === "waived") ev.push({ when: null, label: "Fee waived", kind: "pay" });
  ev.sort((a, b) => (a.when && b.when ? a.when - b.when : a.when ? -1 : 1));
  return ev;
}

// ---------- Division health ----------

// caps: { div: number }, order: [div ids], labels: { div: label }.
// Pace uses only form registrations from the last 14 days, so the historical import cannot fake a surge.
// teamOnly: division ids that run on registered teams (no player draft). Their player counts and goalies
// are not meaningful here, so they get no cap, pace or goalie warning.
export function divisionHealth({ players, caps, order, labels, teamOnly = [], now = new Date(), windowDays = 14, minRecent = 5 }) {
  return order.map((div) => {
    const reg = players.filter((p) => p.registered_this_season !== false && p.division_requested === div);
    if (teamOnly.includes(div)) {
      return { div, label: labels?.[div] || div, registered: reg.length, paid: 0, waived: 0, goalies: 0, cap: 0, pct: null, recent: 0, teamOnly: true,
        projection: { kind: "teams", text: "Team-based division: counted by teams, not players" }, flags: [] };
    }
    const cap = caps?.[div] || 0;
    const paid = reg.filter((p) => p.payment_status === "paid").length;
    const waived = reg.filter((p) => p.payment_status === "waived").length;
    const goalies = reg.filter((p) => p.position === "goaltender").length;
    const recent = reg.filter((p) => isFormRegistration(p) && (now - parseWhen(p.registered_at)) / DAY <= windowDays).length;
    const perDay = recent / windowDays;
    const pct = cap > 0 ? Math.round((reg.length / cap) * 100) : null;
    let projection = { kind: "none", text: "No cap set" };
    if (cap > 0) {
      if (reg.length >= cap) projection = { kind: "full", text: "Full" };
      else if (recent < minRecent) projection = { kind: "unknown", text: `Not enough recent sign-ups to project (${recent} in ${windowDays} days)` };
      else {
        const days = Math.ceil((cap - reg.length) / perDay);
        const d = new Date(now.getTime() + days * DAY);
        projection = { kind: "date", days, date: d, text: `At the last ${windowDays} days' pace: about ${d.toLocaleDateString([], { month: "short", day: "numeric" })}` };
      }
    }
    const flags = [];
    if (cap > 0 && reg.length > cap) flags.push({ sev: "high", text: `Over capacity by ${reg.length - cap}` });
    if (reg.length > 0 && goalies === 0) flags.push({ sev: "high", text: "No goalies registered" });
    if (pct !== null && pct >= 80 && reg.length <= cap) flags.push({ sev: "info", text: "Filling fast (80% or more)" });
    if (reg.length > 0 && paid + waived < reg.length) flags.push({ sev: "med", text: `${reg.length - paid - waived} not paid yet` });
    return { div, label: labels?.[div] || div, registered: reg.length, paid, waived, goalies, cap, pct, recent, projection, flags };
  });
}

// Unique, non-empty, lower-cased addresses for a list of players.
export function recipientEmails(list) {
  const seen = new Set();
  for (const p of list) { const e = (p.email || "").trim().toLowerCase(); if (e) seen.add(e); }
  return [...seen];
}
