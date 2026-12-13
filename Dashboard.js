/* Mock data. When the backend is ready, replace these arrays with API calls (GET /appointments?date=, /records, /schedules). */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const key = d => d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
const fmt = k => new Date(k + "T00:00:00").toLocaleDateString("en-PH", {month:"short", day:"numeric", year:"numeric"});
const DOCS = [{id:1,name:"Dr. Maria Reyes"},{id:2,name:"Dr. Paolo Santos"},{id:3,name:"Dr. Liza Cruz"}];
const dn = id => (DOCS.find(d => d.id == id) || {}).name || "";
const DAYN = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const PEOPLE = [
 ["1234501","Ana Villanueva","student","BS Information Technology"],["1234502","Marco Dizon","student","BS Nursing"],
 ["1234503","Bea Santiago","student","BS Education"],["1234504","Carlo Mendoza","student","BS Engineering"],
 ["1234505","Dana Ramos","student","BS Business Administration"],["1234506","Ethan Lim","student","BS Information Technology"],
 ["1234507","Faith Aquino","student","BS Nursing"],["1234508","Gio Bautista","student","BS Education"],
 ["7654301","Mrs. Helen Garcia","employee",null],["7654302","Mr. Ramon Torres","employee",null],
 ["7654303","Ms. Irene Navarro","employee",null],["1234509","Jules Castillo","student","BS Engineering"]
].map(p => ({id:p[0], name:p[1], type:p[2], prog:p[3]}));
const CASES = [["Headache","Tension headache"],["Fever and cough","Upper respiratory infection"],["Stomach pain","Gastritis"],["Toothache","Dental caries",3],["Dizziness","Low blood pressure"],["Skin rash","Contact dermatitis"],["Sprained ankle","Mild ankle sprain"]];
let seed = 11; const rnd = () => (seed = (seed*1664525 + 1013904223) >>> 0) / 4294967296;
const pick = a => a[Math.floor(rnd()*a.length)];
const records = Array.from({length:70}, () => {
  const p = pick(PEOPLE), c = pick(CASES), d = new Date(); d.setDate(d.getDate() - 1 - Math.floor(rnd()*150));
  return {date:key(d), ...p, complaint:c[0], dx:c[1], doc:c[2] || pick([1,2]), temp:(36.2 + rnd()*2).toFixed(1), bp:pick(["110/70","120/80","100/65","118/76"]), pulse:62 + Math.floor(rnd()*35), wt:"", status:"Completed"};
}).sort((a,b) => b.date.localeCompare(a.date));
records.unshift(...STORE.logs());   // clinic logs saved earlier on this computer
let shifts = []; let sid = 1;
DOCS.forEach(d => (d.id===1 ? [1,2,3,4,5] : d.id===2 ? [1,3,5] : [2,4]).forEach(day =>
  shifts.push({id:sid++, doc:d.id, day, s:d.id===2 ? "13:00" : "08:00", e:d.id===2 ? "17:00" : "12:00", cap:2})));

function toast(msg, ok) { const t = $("toast"); t.textContent = msg; t.className = ok ? "ok" : "bad"; t.style.display = "block"; clearTimeout(toast.t); toast.t = setTimeout(() => t.style.display = "none", 3200); }

/* ---- sign in: the server decides the role; the token stays in memory only, so a refresh signs you out ---- */
const API = { BASE: "http://localhost:3000/api", MOCK: true };
const DEMO = { clinichead:{role:"admin", name:"Clinic head"}, nurse:{role:"nurse", name:"School nurse"} };
let session = null, idle = null, fails = 0;
async function apiLogin(u, p) {                        // POST /auth/login -> { token, role, name }
  if (!API.MOCK) { const r = await fetch(`${API.BASE}/auth/login`, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({username:u, password:p})}); if (!r.ok) throw new Error("bad"); return r.json(); }
  await new Promise(r => setTimeout(r, 250));
  const a = DEMO[u.toLowerCase()]; if (!a || p !== "12345678") throw new Error("bad");
  return { token:"demo-" + Date.now(), ...a };
}
async function authFetch(path, opts = {}) {             // use this for every real API call so the token is always sent
  const r = await fetch(API.BASE + path, {...opts, headers:{...(opts.headers || {}), Authorization:"Bearer " + session.token}});
  if (r.status === 401) signOut("Your session expired. Please sign in again.");
  if (r.status === 403) toast("You do not have permission to view this.", false);
  return r;
}
function resetIdle() { clearTimeout(idle); if (session) idle = setTimeout(() => signOut("You were signed out after 10 minutes of inactivity to protect patient privacy."), 10*60*1000); }
["click","keydown","mousemove","touchstart"].forEach(ev => document.addEventListener(ev, resetIdle));
function signOut(msg) {
  session = null; clearTimeout(idle);
  ["qBody","sBody","rBody","tiles","byDoc","byProg","byDx"].forEach(i => $(i).innerHTML = "");
  ["rSearch","pass","lComp","lTemp","lBp","lPulse","lWt","lDx"].forEach(i => $(i).value = "");
  $("logForm").hidden = true; $("editForm").hidden = true; $("app").hidden = true; $("login").hidden = false;
  $("who").textContent = "Clinic staff dashboard. Sign in to continue."; $("loginErr").textContent = msg || "";
}
$("outBtn").onclick = () => signOut("");
$("loginBtn").onclick = async () => {
  const u = $("user").value.trim(), p = $("pass").value;
  if (!u || !p) { $("loginErr").textContent = "Enter your username and password."; return; }
  $("loginBtn").disabled = true;
  try {
    session = await apiLogin(u, p); fails = 0; $("loginErr").textContent = ""; $("user").value = ""; $("pass").value = "";
    $("login").hidden = true; $("app").hidden = false;
    $("who").textContent = `Signed in as ${session.name} (${session.role === "admin" ? "clinic head" : "nurse or staff"})`;
    $("resetBtn").hidden = session.role !== "admin"; buildTabs(); show("queue"); resetIdle();
  } catch (e) {
    fails++; $("loginErr").textContent = fails >= 5 ? "Too many attempts. Wait 30 seconds and try again." : "Wrong username or password.";
    if (fails >= 5) { setTimeout(() => { fails = 0; $("loginBtn").disabled = false; }, 30000); return; }
  }
  $("loginBtn").disabled = false;
};

const VIEWS = {queue:["Appointments",0], schedule:["Doctor schedules",1], records:["Patient records",0], reports:["Reports",1]};
function buildTabs() {
  $("tabs").innerHTML = Object.entries(VIEWS).filter(([k,v]) => !v[1] || session.role === "admin").map(([k,v]) => `<button type="button" data-v="${k}">${v[0]}</button>`).join("");
  $("tabs").querySelectorAll("button").forEach(b => b.onclick = () => show(b.dataset.v));
}
function show(k) {
  if (!session || (VIEWS[k][1] && session.role !== "admin")) return;
  Object.keys(VIEWS).forEach(x => $("v-" + x).hidden = x !== k);
  $("tabs").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.v === k));
  ({queue:renderQueue, schedule:renderShifts, records:renderRecords, reports:renderReport})[k]();
}

/* ---- today's queue ---- */
$("qDoc").innerHTML = '<option value="">All doctors</option>' + DOCS.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join("");
$("qDoc").onchange = $("qWhen").onchange = () => renderQueue();
$("eDoc").innerHTML = DOCS.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join("");
$("resetBtn").onclick = () => { const b = $("resetBtn"); if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again to erase all demo appointments and logs"; return; } STORE.reset(); location.reload(); };
const SHIFT_AT = (doc, date, time) => shifts.find(s => s.doc == doc && s.day === new Date(date + "T00:00:00").getDay() && time >= s.s && time < s.e);
function visibleAppts() {
  const f = $("qDoc").value, w = $("qWhen").value, t0 = key(new Date()), e = new Date(); e.setDate(e.getDate() + 7);
  return STORE.appts().filter(a => (!f || a.doctorId == f) && (w === "all" || (w === "today" ? a.date === t0 : a.date >= t0 && a.date <= key(e))))
    .sort((a,b) => (a.date + a.time).localeCompare(b.date + b.time));
}
function renderQueue() {
  const list = visibleAppts(), n = s => list.filter(a => a.status === s).length;
  $("qCount").textContent = `${n("Booked")} waiting, ${n("Arrived")} arrived, ${n("Done")} done`;
  $("qBody").innerHTML = list.length ? list.map(a => {
    const open = a.status === "Booked" || a.status === "Arrived", btn = (k, label, cls = "") => `<button type="button" class="${cls}" data-a="${a.id}" data-k="${k}">${label}</button>`;
    return `<tr><td>${fmt(a.date)}</td><td>${a.time}</td><td><strong>${esc(a.name)}</strong><br>${esc(a.pid)}</td><td>${esc(a.program || "Employee")}</td><td>${esc(dn(a.doctorId))}</td><td>${esc(a.reason)}</td><td><span class="st b-${a.status}">${a.status}</span></td><td class="acts">${open ? btn("edit","Edit") : ""}${a.status === "Booked" ? btn("arrive","Mark arrived") : ""}${a.status === "Arrived" ? btn("log","Write clinic log","on") : ""}${open ? btn("done","Mark done") : ""}</td></tr>`;
  }).join("") : '<tr><td colspan="8">No appointments for this filter.</td></tr>';
  $("qBody").querySelectorAll("button").forEach(b => b.onclick = () => {
    const a = STORE.appts().find(x => x.id === b.dataset.a); if (!a) return renderQueue();
    const k = b.dataset.k;
    if (k === "edit") return openEdit(a);
    if (k === "log") return openLog(a);
    STORE.updateAppt(a.id, { status: k === "arrive" ? "Arrived" : "Done" });
    toast(k === "arrive" ? "Patient marked as arrived." : "Appointment marked as done.", true); renderQueue();
  });
}

/* ---- edit an appointment: change doctor, date, time, reason or status ---- */
let editFor = null;
function openEdit(a) {
  editFor = a; $("logForm").hidden = true;
  $("editWho").textContent = `Edit appointment for ${a.name} (ID ${a.pid})`;
  $("eDoc").value = a.doctorId; $("eDate").value = a.date; $("eTime").value = a.time; $("eStat").value = a.status; $("eReason").value = a.reason;
  $("editErr").textContent = ""; $("editForm").hidden = false; showAvail(); $("editForm").scrollIntoView({behavior:"smooth", block:"center"});
}
function showAvail() {
  const dt = $("eDate").value, tm = $("eTime").value; if (!dt || !tm) { $("eAvail").textContent = ""; return; }
  const on = DOCS.filter(x => SHIFT_AT(x.id, dt, tm)).map(x => x.name);
  $("eAvail").textContent = on.length ? "Doctors on duty at that time: " + on.join(", ") + "." : "No doctor is on duty at that date and time.";
}
$("eDate").onchange = $("eTime").onchange = showAvail;
$("editCancel").onclick = () => { $("editForm").hidden = true; editFor = null; };
$("editSave").onclick = () => {
  const doc = +$("eDoc").value, dt = $("eDate").value, tm = $("eTime").value, reason = $("eReason").value.trim(), status = $("eStat").value, errs = [];
  if (!dt) errs.push("Choose a date.");
  if (!tm) errs.push("Choose a time.");
  if (reason.length < 3) errs.push("Enter the reason for the visit.");
  if (dt && tm && status !== "Cancelled") {
    const others = STORE.appts().filter(x => x.id !== editFor.id && x.date === dt && x.time === tm && x.status !== "Cancelled"), sh = SHIFT_AT(doc, dt, tm);
    if (!sh) errs.push(`${dn(doc)} is not on duty at that date and time. Pick another doctor or time.`);
    else if (others.filter(x => x.doctorId === doc).length >= sh.cap) errs.push("That time slot is already full for this doctor.");
    if (others.some(x => x.pid === editFor.pid)) errs.push("This patient already has an appointment at that time.");
  }
  $("editErr").innerHTML = errs.map(esc).join("<br>"); if (errs.length) return;
  STORE.updateAppt(editFor.id, { doctorId:doc, doctor:dn(doc), date:dt, time:tm, reason, status });
  $("editForm").hidden = true; editFor = null; toast("Appointment updated.", true); renderQueue();
};

/* ---- clinic log entry (becomes a record when saved) ---- */
let logFor = null;
function openLog(a) {
  logFor = a; $("editForm").hidden = true; $("logWho").textContent = `Clinic log for ${a.name} (ID ${a.pid}), ${dn(a.doctorId)}`;
  $("lComp").value = a.reason; ["lTemp","lBp","lPulse","lWt","lDx"].forEach(i => $(i).value = ""); $("lStat").value = "Completed";
  $("logErr").textContent = ""; $("logForm").hidden = false; $("logForm").scrollIntoView({behavior:"smooth", block:"center"});
}
$("logCancel").onclick = () => { $("logForm").hidden = true; logFor = null; };
$("logSave").onclick = () => {
  const comp = $("lComp").value.trim(), t = parseFloat($("lTemp").value), bp = $("lBp").value.trim(), pr = parseInt($("lPulse").value, 10), wt = $("lWt").value, dx = $("lDx").value.trim(), errs = [];
  if (comp.length < 3) errs.push("Enter the chief complaint.");
  if (!(t >= 34 && t <= 43)) errs.push("Temperature must be between 34 and 43 °C.");
  const m = /^(\d{2,3})\/(\d{2,3})$/.exec(bp);
  if (!m || +m[1] < 60 || +m[1] > 260 || +m[2] < 30 || +m[2] > 160 || +m[2] >= +m[1]) errs.push("Blood pressure must look like 120/80.");
  if (!(pr >= 30 && pr <= 220)) errs.push("Pulse must be between 30 and 220 bpm.");
  if (wt && !(wt > 0 && wt < 300)) errs.push("Weight must be a realistic number in kg.");
  if (dx.length < 5) errs.push("Enter the diagnosis or notes.");
  $("logErr").innerHTML = errs.map(esc).join("<br>"); if (errs.length) return;
  const a = logFor;
  const rec = {date:key(new Date()), id:a.pid, name:a.name, type:a.type, prog:a.program, complaint:comp, dx, doc:a.doctorId, temp:t.toFixed(1), bp, pulse:pr, wt, status:$("lStat").value, by:session.name};
  records.unshift(rec); STORE.addLog(rec);
  STORE.updateAppt(a.id, { status:"Done" }); $("logForm").hidden = true; logFor = null; toast("Clinic log saved and added to the records.", true); renderQueue();
};

/* ---- doctor schedules ---- */
$("sDoc").innerHTML = DOCS.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join("");
$("sDay").innerHTML = DAYN.map((n,i) => `<option value="${i}">${n}</option>`).join("");
$("sDay").value = 1;
function renderShifts() {
  const rows = [...shifts].sort((a,b) => a.doc - b.doc || a.day - b.day || a.s.localeCompare(b.s));
  $("sBody").innerHTML = rows.map(s => `<tr><td>${esc(dn(s.doc))}</td><td>${DAYN[s.day]}</td><td>${s.s} to ${s.e}</td><td>${s.cap} per slot</td><td><button type="button" data-s="${s.id}">Remove</button></td></tr>`).join("") || '<tr><td colspan="5">No shifts yet. Add one above.</td></tr>';
  $("sBody").querySelectorAll("button").forEach(b => b.onclick = () => {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again"; return; }
    shifts = shifts.filter(s => s.id != b.dataset.s); toast("Shift removed.", true); renderShifts();
  });
}
$("sAdd").onclick = () => {
  const doc = +$("sDoc").value, day = +$("sDay").value, s = $("sStart").value, e = $("sEnd").value, cap = parseInt($("sCap").value, 10);
  let err = "";
  if (!s || !e) err = "Enter both a start and an end time.";
  else if (e <= s) err = "The end time must be later than the start time.";
  else if (!(cap >= 1 && cap <= 10)) err = "Capacity must be a number from 1 to 10.";
  else if (shifts.some(x => x.doc === doc && x.day === day && s < x.e && e > x.s)) err = `${dn(doc)} already has a shift that overlaps this time on ${DAYN[day]}.`;
  $("sErr").textContent = err; if (err) return;
  shifts.push({id:sid++, doc, day, s, e, cap}); toast("Shift added.", true); renderShifts();
};

/* ---- patient records ---- */
$("rSearch").oninput = $("rType").onchange = () => renderRecords();
function renderRecords() {
  const q = $("rSearch").value.trim().toLowerCase(), t = $("rType").value;
  const list = records.filter(r => (!t || r.type === t) && (!q || [r.id, r.name, r.prog || "employee"].some(v => String(v).toLowerCase().includes(q))));
  $("rCount").textContent = `${list.length} record${list.length === 1 ? "" : "s"} found`;
  $("rBody").innerHTML = list.length ? list.slice(0,100).map(r => `<tr><td>${fmt(r.date)}</td><td>${esc(r.id)}</td><td>${esc(r.name)}</td><td>${esc(r.prog || "Employee")}</td><td>${esc(r.complaint)}</td><td>${esc(r.dx)}</td><td>${esc(dn(r.doc))}</td><td>${r.temp}°C, ${esc(r.bp)}, ${r.pulse} bpm</td><td>${esc(r.status)}</td></tr>`).join("") : '<tr><td colspan="9">No records match. Check the ID or try part of the name.</td></tr>';
}

/* ---- monthly report ---- */
(() => { const now = new Date(); $("mSel").innerHTML = Array.from({length:6}, (_,i) => { const d = new Date(now.getFullYear(), now.getMonth()-i, 1);
  return `<option value="${key(d).slice(0,7)}">${d.toLocaleDateString("en-PH",{month:"long",year:"numeric"})}</option>`; }).join(""); })();
$("mSel").onchange = () => renderReport();
const monthRecs = () => records.filter(r => r.date.startsWith($("mSel").value));
const tally = (arr, fn) => Object.entries(arr.reduce((o,r) => (o[fn(r)] = (o[fn(r)] || 0) + 1, o), {})).sort((a,b) => b[1] - a[1]);
const rows = e => e.length ? e.map(([k,v]) => `<tr><td>${esc(k)}</td><td><strong>${v}</strong></td></tr>`).join("") : '<tr><td>No data this month</td></tr>';
function renderReport() {
  const m = monthRecs();
  $("tiles").innerHTML = `<div class="tile"><b>${m.length}</b>Total consultations</div><div class="tile"><b>${m.filter(r => r.type==="student").length}</b>Students</div><div class="tile"><b>${m.filter(r => r.type==="employee").length}</b>Employees</div>`;
  $("byDoc").innerHTML = rows(tally(m, r => dn(r.doc)));
  $("byProg").innerHTML = rows(tally(m, r => r.prog || "Employee"));
  $("byDx").innerHTML = rows(tally(m, r => r.dx).slice(0,5));
}
$("csvBtn").onclick = () => {
  const m = monthRecs(), q = v => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const csv = [["Date","ID","Name","Type","Program","Chief complaint","Diagnosis","Doctor","Temp (C)","Blood pressure","Pulse","Status"].map(q).join(",")]
    .concat(m.map(r => [r.date, r.id, r.name, r.type, r.prog || "", r.complaint, r.dx, dn(r.doc), r.temp, r.bp, r.pulse, r.status].map(q).join(","))).join("\r\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], {type:"text/csv"}));
  a.download = "clinic-report-" + $("mSel").value + ".csv"; a.click(); toast("CSV downloaded.", true);
};
$("printBtn").onclick = () => window.print();
STORE.onChange(() => { if (session && !$("v-queue").hidden && $("editForm").hidden && $("logForm").hidden) renderQueue(); });   // new bookings from the portal appear automatically