// Mounts the real Players page in jsdom (demo data, no WordPress) and clicks through the main paths.
// Catches what a webpack build cannot: undefined variables, bad JSX, crashes on first render.
import { JSDOM } from "jsdom";
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const out = path.join(here, ".build", "players.smoke.bundle.mjs");

await build({
  stdin: { contents: `export { default } from "./src/pages/Players.jsx"; import * as React from "react"; export { React }; export { createRoot } from "react-dom/client";`, resolveDir: root, loader: "jsx" },
  outfile: out, bundle: true, format: "esm", platform: "node", jsx: "automatic",
  loader: { ".js": "jsx" }, define: { "process.env.NODE_ENV": '"development"' },
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: "silent",
});

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: "http://localhost/wp-admin/admin.php?page=grsh-tm-players", pretendToBeVisual: true });
const g = globalThis;
g.window = dom.window; g.document = dom.window.document;
Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
for (const k of ["HTMLElement", "Node", "Event", "KeyboardEvent", "MouseEvent", "getComputedStyle", "localStorage", "requestAnimationFrame", "cancelAnimationFrame"]) {
  try { g[k] = dom.window[k]; } catch { /* some are read-only in newer Node */ }
}
g.IS_REACT_ACT_ENVIRONMENT = true;
const noFetch = () => Promise.resolve({ ok: false, status: 0, json: async () => ({}) });
g.fetch = noFetch; dom.window.fetch = noFetch;
dom.window.matchMedia = dom.window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
dom.window.scrollTo = () => {};

const errors = [];
const origErr = console.error;
console.error = (...a) => { errors.push(a.map(String).join(" ")); };

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log("FAIL", name, "\n ", e.message); } };

const mod = await import(pathToFileURL(out).href);
const Players = mod.default, React = mod.React, createRoot = mod.createRoot;
const act = React.act || React.unstable_act;

const host = document.getElementById("root");
const root_ = createRoot(host);
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 30)); }); };
const click = async (el) => { await act(async () => { el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); }); };
const byText = (sel, re) => [...document.querySelectorAll(sel)].find((e) => re.test(e.textContent));

let crashed = null;
try {
  await act(async () => { root_.render(React.createElement(Players)); });
  await flush();
} catch (e) { crashed = e; }

console.log("players smoke: first render");
t("renders without throwing", () => { if (crashed) throw crashed; });
t("shows the page title and rows", () => {
  assert(host.textContent.includes("Players"), "no title");
  assert(document.querySelectorAll("tr.prow, .prow").length > 0, "no player rows");
});
t("section nav is present", () => assert(document.querySelector('nav[aria-label="GRSH sections"]'), "no nav"));
t("stat chips are buttons", () => assert(document.querySelector('[role="group"][aria-label="Quick filters"] button'), "no chip buttons"));

t("no 'Invite N to register' button or 'not invited yet' wording (invites go out via Constant Contact)", () => {
  assert(!byText("button", /Invite\s+\d+\s+to register/i), "invite button still on the page");
  assert(!/not invited yet/i.test(document.body.textContent), "'not invited yet' wording still shown");
});
t("no empty Registration pipeline card", () => {
  const hasCard = /Registration pipeline/i.test(document.body.textContent);
  const stages = document.body.textContent.match(/Registered|Approved|Draft Eligible|Assigned/g);
  assert(!hasCard || stages, "pipeline card shown with no stages");
});

console.log("players smoke: Division health");
const more = byText("button", /^More/);
t("More menu exists", () => assert(more, "no More button"));
if (more) {
  await click(more);
  const dh = byText("button", /Division health/);
  t("Division health menu item", () => assert(dh, "missing"));
  if (dh) {
    await click(dh);
    t("modal opens with a row per division", () => {
      const d = document.querySelector('[role="dialog"][aria-label="Division health"]');
      assert(d, "no dialog");
      assert(d.querySelectorAll("tbody tr").length >= 1, "no rows");
      assert(/Limits:/.test(d.textContent), "limits note missing");
    });
    await act(async () => { window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    t("Escape closes it", () => assert(!document.querySelector('[role="dialog"][aria-label="Division health"]'), "still open"));
    await click(more);
    const el = byText("button", /Export log/);
    t("Export log menu item", () => assert(el, "missing"));
    if (el) {
      await click(el);
      await flush();
      t("Export log opens and says why it is empty in demo mode", () => {
        const d = document.querySelector('[role="dialog"][aria-label="Export log"]');
        assert(d, "no dialog");
        assert(/demo mode/i.test(d.textContent), "no demo-mode message");
      });
      await act(async () => { window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    }
  }
}

console.log("players smoke: drawer");
const row = document.querySelector("tr.prow");
if (row) {
  await click(row);
  await flush();
  t("drawer shows Activity section", () => assert(/Activity/.test(document.body.textContent), "no Activity"));
}

console.log("players smoke: last played division");
{
  const rowOf = (re) => [...document.querySelectorAll("tr.prow")].find((x) => re.test(x.textContent));
  // The page opens on "Registered"; returning players only appear under the Returning tab.
  const tab = [...document.querySelectorAll('[role="tab"]')].find((x) => /Returning/.test(x.textContent));
  if (tab) { await click(tab); await flush(); }
  const ret = rowOf(/Returner/);
  t("a returning player with no 2027 division shows their last played division, marked as history", () => {
    // Returning players may be hidden by the default scope; only assert when the row is on screen.
    assert(ret, "no returning-player row on screen (default scope may be hiding it)");
    const el = ret.querySelector('[data-testid="last-played-division"]');
    assert(el, "no last-played marker");
    assert(/Senior B/.test(el.textContent) && /’26/.test(el.textContent) && /last played/i.test(el.textContent), "wrong text: " + el.textContent);
  });
  const regTab = [...document.querySelectorAll('[role="tab"]')].find((x) => /^Registered/.test(x.textContent));
  if (regTab) { await click(regTab); await flush(); }
  t("a registered player with a division shows the normal pill, not the history marker", () => {
    const r = rowOf(/Kowalski/);
    assert(r && !r.querySelector('[data-testid="last-played-division"]'), "history marker on a registered player");
  });
}

console.log("players smoke: fill in missing info");
const setVal = async (el, v) => {
  const proto = el.tagName === "SELECT" ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
  await act(async () => { el.dispatchEvent(new dom.window.Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); });
};
const openRow = async (re) => { const r = [...document.querySelectorAll("tr.prow")].find((x) => re.test(x.textContent)); if (r) { await click(r); await flush(); } return !!r; };
const fixer = () => document.querySelector('[data-testid="fill-missing-info"]');
const breslinRow = [...document.querySelectorAll("tr.prow")].find((x) => /Breslin/.test(x.textContent));
t("a sub's ticked positions show in the list", () => {
  assert(breslinRow, "no Breslin row");
  assert(/Center/.test(breslinRow.textContent) && /Winger/.test(breslinRow.textContent), "sub positions not listed: " + (breslinRow && breslinRow.textContent.slice(0, 120)));
});
if (await openRow(/Breslin/)) {
  t("a sub who ticked positions is not asked for one", () => assert(!fixer(), "box shown although positions exist"));
}
if (await openRow(/Kowalski/)) {
  t("a complete primary player gets no box", () => assert(!fixer(), "box shown for complete player"));
}
if (await openRow(/Buchanan/)) {
  t("a player with no age gets the fill-in box", () => assert(fixer(), "no fill-in box"));
  const saveBtn = () => [...fixer().querySelectorAll("button")].find((x) => /^Save$/.test(x.textContent));
  t("Save is disabled until something is entered", () => assert(saveBtn() && saveBtn().disabled, "Save should be disabled"));
  t("a sub can still be given a position (optional)", () => assert(fixer().querySelector('select[aria-label="Position"]'), "no position select for sub"));
  const ageInp = fixer() && fixer().querySelector('input[aria-label="Age"]');
  t("age field is offered", () => assert(ageInp, "no age input"));
  if (ageInp) {
    await setVal(ageInp, "5");
    t("an age under 10 keeps Save disabled", () => assert(saveBtn().disabled, "Save should stay disabled"));
    await setVal(ageInp, "48");
    t("a valid age enables Save", () => assert(!saveBtn().disabled, "Save still disabled"));
    await click(saveBtn());
    await flush();
    t("saved age removes the age field", () => assert(!fixer() || !fixer().querySelector('input[aria-label="Age"]'), "age field still showing"));
    const posSel = fixer() && fixer().querySelector('select[aria-label="Position"]');
    if (posSel) {
      await setVal(posSel, "center");
      await click(saveBtn());
      await flush();
      t("saving a sub's position removes the box", () => assert(!fixer(), "box still showing after position saved"));
    }
  }
}

console.log("players smoke: filters");
const chipBtn = byText('[role="group"][aria-label="Quick filters"] button', /Unpaid/i);
if (chipBtn) {
  await click(chipBtn);
  t("filter chip toggles pressed state", () => assert(chipBtn.getAttribute("aria-pressed") === "true", "not pressed"));
  t("results strip appears with a filter on", () => assert(/Nothing is sent from here/.test(document.body.textContent) || /0 players/.test(document.body.textContent), "no strip"));
}

console.error = origErr;
const bad = errors.filter((e) => /is not defined|Cannot read|is not a function|Minified React error|Invalid hook|Objects are not valid/.test(e));
t("no runtime errors logged", () => assert(bad.length === 0, bad.slice(0, 3).join("\n  ")));
const warns = errors.filter((e) => !bad.includes(e));
if (warns.length) console.log(`(${warns.length} React warnings, first: ${warns[0].slice(0, 160).replace(/\n/g, " ")})`);

function assert(c, m) { if (!c) throw new Error(m); }

await act(async () => { root_.unmount(); });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
