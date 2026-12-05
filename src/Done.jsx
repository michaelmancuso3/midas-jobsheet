import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import EmptyContainerPhoto from "./EmptyContainerPhoto.jsx";

// ── CONFIG ────────────────────────────────────────────────────────────────────
const SUPABASE_URL = "https://ektichcptphekmkhibde.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVrdGljaGNwdHBoZWtta2hpYmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI1NjU4MDAsImV4cCI6MjA4ODE0MTgwMH0.xbtKl33uVx6KaZd-gxxcUeJqslITWX2b_tfhYhzQDjE";

const sbHeaders = {
  "Content-Type": "application/json",
  "apikey": SUPABASE_ANON_KEY,
  "Authorization": `Bearer ${SUPABASE_ANON_KEY}`,
};
async function sbRpc(name, params) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, { method: "POST", headers: sbHeaders, body: JSON.stringify(params) });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}
async function sbGet(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: sbHeaders });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}
// Throws an Error carrying the HTTP status and parsed body, so callers can tell
// "not on this container" (403) from a failure worth retrying.
async function sbFn(name, body) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, { method: "POST", headers: sbHeaders, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || `HTTP ${res.status}`);
    e.status = res.status;
    throw e;
  }
  return data;
}

// ── STYLES ────────────────────────────────────────────────────────────────────
const GOLD = "#c9a84c", BG = "#050402", CARD = "#0a0906", BORDER = "#1a1814";
const TEXT = "#f0ead6", MUTED = "#a89878", ERROR = "#f87171", SUCCESS = "#22c55e";

// ── HELPERS ───────────────────────────────────────────────────────────────────
const DOW = ["SUN","MON","TUE","WED","THU","FRI","SAT"];
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

const todayISO = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD (Toronto locale)

function parseISO(s) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s || "").trim());
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
function dayLabel(jobDate, today) {
  const d = parseISO(jobDate), t = parseISO(today);
  if (!d) return jobDate;
  const diff = Math.round((d - t) / 86400000);
  const ds = `${MON[d.getMonth()]} ${d.getDate()}`;
  if (diff < 0) return `⚠ OVERDUE · ${ds}`;
  if (diff === 0) return `TODAY · ${ds}`;
  if (diff === 1) return `TOMORROW · ${ds}`;
  return `${DOW[d.getDay()]} · ${ds}`;
}
const mapLink = (loc) => `https://maps.google.com/?q=${encodeURIComponent(loc || "")}`;
const money = (n) => `$${Number(n || 0).toFixed(0)}`;
// current local time as "HH:MM" — the value <input type="time"> uses
const nowHHMM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
// minutes from start to finish ("HH:MM" each); a finish earlier than the
// start wraps past midnight. Must stay in step with finish-container.
const MAX_SHIFT_MINUTES = 12 * 60;
const shiftMinutes = (start, end) => {
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  return (mins(end) - mins(start) + 1440) % 1440;
};
const cleanTime = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || "")); return m ? `${m[1].padStart(2,"0")}:${m[2]}` : (t || ""); };

function Shell({ name, children }) {
  return (
    <div style={{ minHeight: "100vh", background: BG, fontFamily: "'Barlow', sans-serif", color: TEXT }}>
      <div style={{ background: CARD, borderBottom: `1px solid ${BORDER}`, padding: "14px 20px", position: "sticky", top: 0, zIndex: 100 }}>
        <div style={{ maxWidth: 600, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: TEXT, fontFamily: "'Barlow Condensed', sans-serif", letterSpacing: "0.06em" }}>MIDAS INDUSTRIAL SERVICES</div>
            <div style={{ fontSize: 9, color: GOLD, fontWeight: 700, letterSpacing: "0.15em" }}>MY CONTAINERS</div>
          </div>
          {name && <div style={{ fontSize: 13, color: GOLD, fontWeight: 800 }}>{name}</div>}
        </div>
      </div>
      <div style={{ maxWidth: 600, margin: "0 auto", padding: 20 }}>{children}</div>
    </div>
  );
}

// ── MAIN ──────────────────────────────────────────────────────────────────────
export default function Done() {
  const who = (new URLSearchParams(window.location.search).get("who") || "").toLowerCase().trim();
  const today = useMemo(() => todayISO(), []);

  // crew comes from the database — adding a lumper is a row in lumper_handles,
  // never an edit here. null = still loading, [] = load failed or came back empty.
  const [crew, setCrew] = useState(null);
  const [crewFailed, setCrewFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await sbGet(
          `lumper_handles?active=eq.true&order=sort_order.asc,handle.asc&select=handle,display_name`
        );
        if (cancelled) return;
        if (!Array.isArray(data) || data.length === 0) { setCrewFailed(true); setCrew([]); return; }
        setCrew(data);
      } catch { if (!cancelled) { setCrewFailed(true); setCrew([]); } }
    })();
    return () => { cancelled = true; };
  }, []);

  // handle → display name
  const NAMES = useMemo(() => Object.fromEntries(
    (crew || []).map(c => [String(c.handle || "").toLowerCase(), c.display_name || c.handle])
  ), [crew]);
  const valid = crew !== null && who in NAMES;
  const name = NAMES[who] || "";

  const [rows, setRows] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [err, setErr] = useState("");
  const [notice, setNotice] = useState(""); // neutral news, e.g. a co-worker finished it
  const [openId, setOpenId] = useState(null); // which can's finish form is open
  const [form, setForm] = useState({});
  // Set synchronously, so two taps in the same frame can't both send a finish.
  const finishing = useRef(false);

  const load = useCallback(async () => {
    if (!valid) return;
    try {
      // Every container this person is on — assigned to them OR on its crew in
      // the Command Centre — via crew_containers: every UNFINISHED can (any
      // date, so a missed day never vanishes) plus everything dated today or
      // later; cancelled ones hidden.
      const data = await sbRpc("crew_containers", { p_handle: who });
      setRows(data);
    } catch { setErr("Couldn't load your jobs — pull to refresh."); }
  }, [who, valid]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  // Somebody else on the crew finished the container whose form is open here:
  // close it as done, not as an error.
  useEffect(() => {
    const r = openId && (rows || []).find(x => x.id === openId);
    if (r && r.completed) {
      setOpenId(null);
      setNotice(`${r.container_number || "That container"}: already finished by ${r.finished_by_name || "someone on your crew"}.`);
    }
  }, [rows, openId]);

  const LOADS = [["standard", "Standard"], ["highcube_tipped_mixed", "Highcube / Tipped / Mixed"], ["fully_tipped_mixed", "Fully Tipped / Mixed"]];
  const WEIGHTS = [["standard", "Standard"], ["heavy", "Heavy 45lb+"], ["super_heavy", "Super Heavy 100lb+"]];

  const openFinish = (r) => {
    setErr(""); setNotice("");
    setForm({
      piece_count: String(r.piece_count ?? ""),
      load_type: "standard", product_weight: "standard",
      sku_count: "", wait_minutes: "", wait_cause: "", was_cancelled: false, notes: "",
      photo_path: "",
      crew_start_time: "", crew_end_time: nowHHMM(),
      has_discrepancy: false, discrepancy_notes: "",
      showExceptions: false,
    });
    setOpenId(r.id);
  };
  const setF = (k, v) => setForm(prev => ({ ...prev, [k]: v }));

  const submitFinish = async (r) => {
    if (finishing.current) return; // one finish request at a time
    if (!form.piece_count || parseInt(form.piece_count) <= 0) { setErr("Enter the final piece count."); return; }
    // Times: not needed for a same-day cancellation (nothing was unloaded)
    if (!form.was_cancelled) {
      if (!form.crew_start_time) { setErr("Enter the time you started."); return; }
      if (!form.crew_end_time) { setErr("Enter the time you finished."); return; }
    }
    // A finish earlier than the start means after midnight; reject 12h or more.
    // Same rule as finish-container.
    if (form.crew_start_time && form.crew_end_time && shiftMinutes(form.crew_start_time, form.crew_end_time) >= MAX_SHIFT_MINUTES) {
      setErr("Start to finish is 12 hours or more — check both times.");
      return;
    }
    const discrepancyNote = form.discrepancy_notes.trim();
    if (form.has_discrepancy && !discrepancyNote) {
      setErr("Describe the count or damage issue, or switch it back to No.");
      return;
    }
    // No empty container to photograph on a same-day cancellation
    if (!form.photo_path && !form.was_cancelled) {
      setErr("Take a photo of the empty container first — the invoice can't be sent without it.");
      return;
    }
    finishing.current = true;
    setBusyId(r.id); setErr(""); setNotice("");
    try {
      // finish-container writes the photo, times and discrepancy onto the job
      // sheet it creates (the anon key can't update job_sheets directly).
      // finished_by: anyone on the container may finish it, once. Who did the
      // work for pay is the Command Centre's assignment, not this form.
      const res = await sbFn("finish-container", {
        assignment_id: r.id,
        finished_by: who,
        piece_count: parseInt(form.piece_count) || 0,
        load_type: form.load_type,
        product_weight: form.product_weight,
        sku_count: parseInt(form.sku_count) || 0,
        wait_minutes: parseInt(form.wait_minutes) || 0,
        wait_cause: form.wait_cause || null,
        was_cancelled: !!form.was_cancelled,
        notes: form.notes || null,
        photo_path: form.photo_path || null,
        crew_start_time: form.crew_start_time || null,
        crew_end_time: form.crew_end_time || null,
        has_discrepancy: !!form.has_discrepancy,
        discrepancy_notes: form.has_discrepancy ? discrepancyNote : null,
      });
      setOpenId(null);
      // First finish wins. Losing the race is not an error: the container is done.
      if (res?.already_finished) {
        setNotice(`${r.container_number || "That container"}: already finished by ${res.finished_by_name || "someone on your crew"}.`);
      }
      await load();
    } catch (e) {
      if (e?.status === 403) setErr("You're no longer on this container's crew. Pull to refresh, or text Michael.");
      else setErr("Couldn't finish that container. Try again.");
    }
    finally { finishing.current = false; setBusyId(null); }
  };

  // hooks must run before any early return — groups uses useMemo internally
  const groups = useMemoGroups(rows);

  // A failed crew fetch must never look like "Wrong link" — that reads as being fired.
  if (crewFailed) {
    return (
      <Shell name="">
        <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10, padding: 24, marginTop: 40, textAlign: "center" }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: TEXT, marginBottom: 8 }}>Couldn't load the crew list</div>
          <div style={{ fontSize: 12, color: MUTED, lineHeight: 1.6 }}>
            Your link is fine — the app just couldn't reach the server. Pull to refresh. Text Michael if it keeps happening.
          </div>
        </div>
      </Shell>
    );
  }

  if (crew === null) {
    return <Shell name=""><div style={{ color: MUTED, fontSize: 12 }}>Loading…</div></Shell>;
  }

  if (!valid) {
    const handles = Object.keys(NAMES);
    return (
      <Shell name="">
        <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10, padding: 24, marginTop: 40, textAlign: "center" }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: TEXT, marginBottom: 8 }}>Wrong link</div>
          <div style={{ fontSize: 12, color: MUTED, lineHeight: 1.6 }}>
            Use your personal link. It should end in{" "}
            {handles.map((h, i) => (
              <span key={h}>
                {i > 0 && (i === handles.length - 1 ? (handles.length > 2 ? ", or " : " or ") : ", ")}
                <span style={{ color: GOLD, whiteSpace: "nowrap" }}>?who={h}</span>
              </span>
            ))}
            . Text Michael if you don't have it.
          </div>
        </div>
      </Shell>
    );
  }

  // today's counts (no pay shown to crew)
  const todayTotal = (rows || []).filter(r => r.job_date === today).length;
  const todayOpen = (rows || []).filter(r => r.job_date === today && !r.completed).length;

  return (
    <Shell name={name}>
      {/* earnings band */}
      <div style={{ background: "#0a1a0a", border: `1px solid #22c55e40`, borderRadius: 10, padding: 14, marginBottom: 16 }}>
        <div style={{ fontSize: 9, fontWeight: 700, color: SUCCESS, letterSpacing: "0.18em", marginBottom: 4 }}>TODAY</div>
        <div style={{ fontSize: 22, fontWeight: 800, color: TEXT }}>{todayTotal} can{todayTotal === 1 ? "" : "s"} <span style={{ fontSize: 12, color: MUTED, fontWeight: 600 }}>· {todayOpen} left</span></div>
      </div>

      {err && <div style={{ background: "#1a0a0a", border: `1px solid ${ERROR}40`, borderRadius: 6, padding: 10, marginBottom: 12, color: ERROR, fontSize: 12 }}>{err}</div>}
      {notice && <div style={{ background: "#0a1a0a", border: `1px solid ${SUCCESS}40`, borderRadius: 6, padding: 10, marginBottom: 12, color: SUCCESS, fontSize: 12 }}>✓ {notice}</div>}

      {rows === null && <div style={{ color: MUTED, fontSize: 12 }}>Loading…</div>}
      {rows !== null && rows.length === 0 && (
        <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10, padding: 24, textAlign: "center", color: MUTED, fontSize: 13 }}>
          No containers assigned to you right now. Check back when Michael sends the next schedule.
        </div>
      )}

      {groups.map(g => (
        <div key={g.date} style={{ marginBottom: 6 }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: GOLD, letterSpacing: "0.2em", marginTop: 16, marginBottom: 8, paddingBottom: 6, borderBottom: `1px solid ${BORDER}` }}>
            {dayLabel(g.date, today)} <span style={{ color: MUTED, marginLeft: 6 }}>· {g.items.length} can{g.items.length === 1 ? "" : "s"}</span>
          </div>
          {g.items.map(r => {
            const done = r.completed, busy = busyId === r.id;
            const others = Array.isArray(r.with_names) ? r.with_names : [];
            return (
              <div key={r.id} style={{
                background: done ? "#0c0c0a" : CARD,
                border: `1px solid ${done ? "#1a1814" : BORDER}`,
                borderRadius: 10, padding: 14, marginBottom: 10, opacity: done ? 0.55 : 1,
              }}>
                <div style={{ marginBottom: 6 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: done ? MUTED : GOLD, fontFamily: "'Barlow Condensed', sans-serif", letterSpacing: "0.04em", textDecoration: done ? "line-through" : "none" }}>
                    {r.container_number || "(container)"}
                  </div>
                </div>
                <div style={{ fontSize: 12, color: MUTED, marginBottom: 4 }}>
                  {cleanTime(r.scheduled_time) && <span style={{ color: TEXT }}>{cleanTime(r.scheduled_time)} · </span>}
                  {r.piece_count} pcs
                  {r.confirmed && <span style={{ color: SUCCESS, marginLeft: 8, fontWeight: 700 }}>✓ CONFIRMED</span>}
                </div>
                {others.length > 0 && (
                  <div style={{ fontSize: 12, color: TEXT, marginBottom: 4 }}>
                    <span style={{ color: MUTED }}>With: </span>{others.join(", ")}
                  </div>
                )}
                {r.location && (
                  <a href={mapLink(r.location)} target="_blank" rel="noreferrer"
                    style={{ fontSize: 12, color: GOLD, textDecoration: "none", display: "block", marginBottom: 12 }}>
                    📍 {r.location}
                  </a>
                )}
                {!done && openId !== r.id && (
                  <button onClick={() => openFinish(r)}
                    style={{ display: "block", width: "100%", background: GOLD, color: "#050402",
                      border: "none", borderRadius: 8, padding: "13px 0", fontWeight: 800, fontSize: 14, letterSpacing: "0.08em",
                      cursor: "pointer", fontFamily: "'Barlow', sans-serif", marginTop: 4 }}>
                    FINISH CONTAINER ▸
                  </button>
                )}
                {!done && openId === r.id && (
                  <div style={{ marginTop: 6, borderTop: `1px solid ${BORDER}`, paddingTop: 12 }}>
                    <div style={{ fontSize: 9, fontWeight: 700, color: MUTED, letterSpacing: "0.12em", marginBottom: 5 }}>FINAL PIECE COUNT</div>
                    <input type="number" inputMode="numeric" value={form.piece_count} onChange={e => setF("piece_count", e.target.value)}
                      style={{ width: "100%", boxSizing: "border-box", background: "#080706", border: `1px solid ${BORDER}`, borderRadius: 6, padding: "10px 12px", color: TEXT, fontSize: 14, marginBottom: 12, fontFamily: "'Barlow', sans-serif" }} />

                    {/* Native time pickers: one tap opens the phone's wheel/clock. */}
                    <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                      {[["crew_start_time", "STARTED"], ["crew_end_time", "FINISHED"]].map(([k, l]) => (
                        <label key={k} style={{ flex: 1, display: "block" }}>
                          <div style={{ fontSize: 9, fontWeight: 700, color: MUTED, letterSpacing: "0.12em", marginBottom: 5 }}>
                            {l}{form.was_cancelled ? " (OPTIONAL)" : ""}
                          </div>
                          <input type="time" value={form[k]} onChange={e => setF(k, e.target.value)}
                            style={{ width: "100%", boxSizing: "border-box", minHeight: 52, background: "#080706",
                              border: `1px solid ${!form[k] && !form.was_cancelled ? GOLD + "80" : BORDER}`, borderRadius: 6,
                              padding: "12px", color: TEXT, fontSize: 18, fontWeight: 700, colorScheme: "dark", fontFamily: "'Barlow', sans-serif" }} />
                        </label>
                      ))}
                    </div>

                    <div style={{ fontSize: 9, fontWeight: 700, color: MUTED, letterSpacing: "0.12em", marginBottom: 5 }}>LOAD TYPE</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
                      {LOADS.map(([v, l]) => {
                        const active = form.load_type === v;
                        return (
                          <button key={v} onClick={() => setF("load_type", v)}
                            style={{ textAlign: "left", padding: "10px 12px", borderRadius: 6, fontSize: 13, fontWeight: 700,
                              border: `1px solid ${active ? GOLD : BORDER}`, background: active ? "#c9a84c22" : "#080706",
                              color: active ? GOLD : MUTED, cursor: "pointer", fontFamily: "'Barlow', sans-serif" }}>{l}</button>
                        );
                      })}
                    </div>

                    <div style={{ fontSize: 9, fontWeight: 700, color: MUTED, letterSpacing: "0.12em", marginBottom: 5 }}>PRODUCT WEIGHT</div>
                    <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
                      {WEIGHTS.map(([v, l]) => {
                        const active = form.product_weight === v;
                        return (
                          <button key={v} onClick={() => setF("product_weight", v)}
                            style={{ flex: 1, padding: "9px 4px", borderRadius: 6, fontSize: 11, fontWeight: 700,
                              border: `1px solid ${active ? GOLD : BORDER}`, background: active ? "#c9a84c22" : "#080706",
                              color: active ? GOLD : MUTED, cursor: "pointer", fontFamily: "'Barlow', sans-serif" }}>{l}</button>
                        );
                      })}
                    </div>

                    <div style={{ fontSize: 9, fontWeight: 700, color: MUTED, letterSpacing: "0.12em", marginBottom: 5 }}>COUNT OR DAMAGE ISSUE?</div>
                    <div style={{ display: "flex", gap: 6, marginBottom: form.has_discrepancy ? 8 : 12 }}>
                      {[[false, "No"], [true, "Yes"]].map(([v, l]) => {
                        const active = !!form.has_discrepancy === v;
                        const tint = v ? ERROR : GOLD;
                        return (
                          <button key={l} onClick={() => setF("has_discrepancy", v)}
                            style={{ flex: 1, padding: "13px 0", borderRadius: 6, fontSize: 14, fontWeight: 800,
                              border: `1px solid ${active ? tint : BORDER}`, background: active ? tint + "22" : "#080706",
                              color: active ? tint : MUTED, cursor: "pointer", fontFamily: "'Barlow', sans-serif" }}>{l}</button>
                        );
                      })}
                    </div>
                    {form.has_discrepancy && (
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: ERROR, marginBottom: 5 }}>
                          ⚠ The customer will see this note. Keep it factual.
                        </div>
                        <textarea value={form.discrepancy_notes} onChange={e => setF("discrepancy_notes", e.target.value)}
                          rows={2} maxLength={500} placeholder="e.g. 12 cases short · 3 cartons crushed"
                          style={{ width: "100%", boxSizing: "border-box", background: "#080706", border: `1px solid ${ERROR}60`, borderRadius: 6,
                            padding: "12px", color: TEXT, fontSize: 16, resize: "vertical", fontFamily: "'Barlow', sans-serif" }} />
                      </div>
                    )}

                    {!form.showExceptions && (
                      <button onClick={() => setF("showExceptions", true)}
                        style={{ background: "transparent", border: "none", color: GOLD, fontSize: 12, fontWeight: 700, cursor: "pointer", padding: 0, marginBottom: 12 }}>
                        + Add SKUs / wait time / cancellation
                      </button>
                    )}
                    {form.showExceptions && (
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ fontSize: 9, fontWeight: 700, color: MUTED, letterSpacing: "0.12em", marginBottom: 5 }}># SKUs (if over 10)</div>
                        <input type="number" inputMode="numeric" value={form.sku_count} onChange={e => setF("sku_count", e.target.value)} placeholder="10"
                          style={{ width: "100%", boxSizing: "border-box", background: "#080706", border: `1px solid ${BORDER}`, borderRadius: 6, padding: "10px 12px", color: TEXT, fontSize: 14, marginBottom: 10, fontFamily: "'Barlow', sans-serif" }} />
                        <div style={{ fontSize: 9, fontWeight: 700, color: MUTED, letterSpacing: "0.12em", marginBottom: 5 }}>WAIT TIME (minutes)</div>
                        <input type="number" inputMode="numeric" value={form.wait_minutes} onChange={e => setF("wait_minutes", e.target.value)} placeholder="0"
                          style={{ width: "100%", boxSizing: "border-box", background: "#080706", border: `1px solid ${BORDER}`, borderRadius: 6, padding: "10px 12px", color: TEXT, fontSize: 14, marginBottom: 10, fontFamily: "'Barlow', sans-serif" }} />
                        <input type="text" value={form.wait_cause} onChange={e => setF("wait_cause", e.target.value)} placeholder="Cause of wait (optional)"
                          style={{ width: "100%", boxSizing: "border-box", background: "#080706", border: `1px solid ${BORDER}`, borderRadius: 6, padding: "10px 12px", color: TEXT, fontSize: 13, marginBottom: 10, fontFamily: "'Barlow', sans-serif" }} />
                        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: TEXT, marginBottom: 10, cursor: "pointer" }}>
                          <input type="checkbox" checked={!!form.was_cancelled} onChange={e => setF("was_cancelled", e.target.checked)} />
                          Same-day cancellation
                        </label>
                        <input type="text" value={form.notes} onChange={e => setF("notes", e.target.value)} placeholder="Notes (optional, printed on the invoice)"
                          style={{ width: "100%", boxSizing: "border-box", background: "#080706", border: `1px solid ${BORDER}`, borderRadius: 6, padding: "10px 12px", color: TEXT, fontSize: 13, fontFamily: "'Barlow', sans-serif" }} />
                      </div>
                    )}

                    <div style={{ fontSize: 9, fontWeight: 700, color: MUTED, letterSpacing: "0.12em", marginBottom: 5 }}>
                      EMPTY CONTAINER PHOTO{form.was_cancelled ? " (NOT NEEDED — CANCELLED)" : " (REQUIRED)"}
                    </div>
                    <EmptyContainerPhoto
                      path={form.photo_path}
                      onChange={v => setF("photo_path", v)}
                      containerNumber={r.container_number}
                    />

                    <div style={{ display: "flex", gap: 8 }}>
                      <button onClick={() => setOpenId(null)} disabled={busy}
                        style={{ flex: 1, background: "transparent", color: MUTED, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "13px 0", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "'Barlow', sans-serif" }}>
                        CANCEL
                      </button>
                      <button onClick={() => submitFinish(r)} disabled={busy}
                        style={{ flex: 2, background: busy ? "#5a4a20" : SUCCESS, color: "#05140a", border: "none", borderRadius: 8, padding: "13px 0", fontWeight: 800, fontSize: 14, letterSpacing: "0.06em", cursor: busy ? "wait" : "pointer", fontFamily: "'Barlow', sans-serif" }}>
                        {busy ? "SUBMITTING…" : "FINISH & SUBMIT ✓"}
                      </button>
                    </div>
                  </div>
                )}
                {done && (
                  <div style={{ fontSize: 11, color: SUCCESS, fontWeight: 700, letterSpacing: "0.1em" }}>
                    ✓ DONE{r.finished_by_name ? ` · FINISHED BY ${r.finished_by_name.toUpperCase()}` : ""}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}

      <div style={{ marginTop: 24, fontSize: 10, color: MUTED, textAlign: "center", lineHeight: 1.6 }}>
        Tap MARK DONE when a container is fully unloaded.<br />Your pay tallies automatically — paid weekly.
      </div>
    </Shell>
  );
}

// group rows by job_date preserving order, with per-day pay total
function useMemoGroups(rows) {
  return useMemo(() => {
    if (!rows) return [];
    const map = new Map();
    for (const r of rows) {
      if (!map.has(r.job_date)) map.set(r.job_date, { date: r.job_date, items: [], pay: 0 });
      const g = map.get(r.job_date);
      g.items.push(r);
      g.pay += Number(r.assigned_pay || 0);
    }
    // within a day: open cans first, done last
    for (const g of map.values()) g.items.sort((a, b) => (a.completed === b.completed ? 0 : a.completed ? 1 : -1));
    return Array.from(map.values());
  }, [rows]);
}
