/* ---- API layer: the only place to change when the real backend is ready ---- */
const API = { BASE: "http://localhost:3000/api", MOCK: true };
const ID_RE = /^\d{7}$/;   // Student ID and Employee ID: exactly 7 digits. Keep in sync with the server and the mobile app.
const DOCTORS = [
  { id: 1, name: "Dr. Maria Reyes", spec: "General physician", days: [1,2,3,4,5], start: 8, end: 12 },
  { id: 2, name: "Dr. Paolo Santos", spec: "General physician", days: [1,3,5], start: 13, end: 17 },
  { id: 3, name: "Dr. Liza Cruz", spec: "Dentist", days: [2,4], start: 8, end: 12 }
];
const CAP = 2, mock = { leave: {} };
const delay = ms => new Promise(r => setTimeout(r, ms));
const key = d => d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
const hash = s => [...s].reduce((a,c) => (a*31 + c.charCodeAt(0)) >>> 0, 7);
const days = Array.from({length:7}, (_,i) => { const d = new Date(); d.setDate(d.getDate()+i); return d; });
mock.leave[key(days[2]) + "|1"] = "On leave";

async function apiSchedule(date){           // GET /schedules?date=
  if (!API.MOCK) return (await fetch(`${API.BASE}/schedules?date=${date}`)).json();
  await delay(150);
  const d = new Date(date + "T00:00:00"), all = STORE.appts();
  return DOCTORS.filter(x => x.days.includes(d.getDay())).map(x => {
    const slots = [];
    for (let m = x.start*60; m < x.end*60; m += 30) {
      const t = String(Math.floor(m/60)).padStart(2,"0") + ":" + String(m%60).padStart(2,"0");
      const taken = all.filter(a => a.doctorId === x.id && a.date === date && a.time === t && a.status !== "Cancelled").length;
      slots.push({ time: t, left: Math.max(0, CAP - taken) });
    }
    return { ...x, leave: mock.leave[date + "|" + x.id] || null, slots };
  });
}
async function apiBook(b){                  // POST /appointments
  if (!API.MOCK) { const r = await fetch(`${API.BASE}/appointments`, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(b)}); if(!r.ok) throw await r.json(); return r.json(); }
  await delay(200);
  if (STORE.appts().some(a => a.pid===b.pid && a.date===b.date && a.time===b.time && a.status !== "Cancelled")) throw { error:"DOUBLE_BOOKING", message:"You already have an appointment at this time." };
  const day = (await apiSchedule(b.date)).find(x => x.id===b.doctorId), s = day && day.slots.find(x => x.time===b.time);
  if (!day || day.leave) throw { error:"DOCTOR_UNAVAILABLE", message:"This doctor is not on duty at that time." };
  if (!s || s.left < 1) throw { error:"SLOT_FULL", message:"That time just filled up. Please pick another." };
  const a = { id: STORE.newId(), pid:b.pid, name:b.patient, type:b.type, program:b.program, doctorId:b.doctorId, doctor:day.name, date:b.date, time:b.time, reason:b.reason, status:"Booked", createdAt:Date.now() };
  STORE.addAppt(a); return a;
}
async function apiCancel(id){               // DELETE /appointments/:id (the record is kept with status Cancelled)
  if (!API.MOCK) { await fetch(`${API.BASE}/appointments/${id}`, {method:"DELETE"}); return; }
  await delay(120); STORE.updateAppt(id, { status:"Cancelled" });
}

/* ---- UI ---- */
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let user = null, curPid = null, date = key(days[0]), pick = null, idle = null, fails = 0;
const PASSWORD = "student123";   // demo only: every patient shares it. The real system checks each account on the server.
const SAMPLES = [                // pre-registered accounts: they skip the profile step
 ["1234501","Ana Villanueva","student","BS Information Technology"],["1234502","Marco Dizon","student","BS Nursing"],
 ["1234503","Bea Santiago","student","BS Education"],["1234504","Carlo Mendoza","student","BS Engineering"],
 ["1234505","Dana Ramos","student","BS Business Administration"],["1234506","Ethan Lim","student","BS Information Technology"],
 ["1234507","Faith Aquino","student","BS Nursing"],["1234508","Gio Bautista","student","BS Education"],
 ["1234509","Jules Castillo","student","BS Engineering"],["7654301","Mrs. Helen Garcia","employee",null],
 ["7654302","Mr. Ramon Torres","employee",null],["7654303","Ms. Irene Navarro","employee",null]
];

function toast(msg, ok) { const t = $("toast"); t.textContent = msg; t.className = ok ? "ok" : "bad"; t.style.display = "block"; clearTimeout(toast.t); toast.t = setTimeout(() => t.style.display = "none", 3600); }

async function apiLogin(id, pw) {              // POST /auth/login -> { token, pid }
  if (!API.MOCK) { const r = await fetch(`${API.BASE}/auth/login`, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({id, password:pw})}); if (!r.ok) throw new Error("bad"); return r.json(); }
  await delay(250);
  if (!ID_RE.test(id) || pw !== PASSWORD) throw new Error("bad");   // demo: any 7-digit ID works
  return { token:"demo-" + Date.now(), pid:id };
}
function profileOf(pid) {
  const saved = STORE.profile(pid); if (saved && saved.name) return saved;
  const s = SAMPLES.find(x => x[0] === pid); return s ? { name:s[1], type:s[2], program:s[3] } : null;
}
function setProgLabel() { $("fProgLabel").textContent = $("fType").value === "student" ? "Program or course (optional)" : "Department (optional)"; }
$("fType").onchange = setProgLabel;

function resetIdle() { clearTimeout(idle); if (curPid) idle = setTimeout(() => signOut("You were signed out after 10 minutes of inactivity."), 10*60*1000); }
["click","keydown","mousemove","touchstart"].forEach(ev => document.addEventListener(ev, resetIdle));
function signOut(msg) {
  user = null; curPid = null; pick = null; clearTimeout(idle);
  $("myList").innerHTML = ""; $("docs").innerHTML = ""; $("confirm").hidden = true; $("reason").value = ""; $("ppass").value = ""; $("fName").value = ""; $("fProg").value = "";
  ["acct","myCard","profCard","editName"].forEach(i => $(i).hidden = true); $("idCard").hidden = false; $("bookCard").classList.add("locked");
  $("passErr").textContent = msg || "";
}
function enter(p) {                            // open the booking screen
  user = { pid:curPid, name:p.name, type:p.type, program:p.program || null };
  ["idCard","profCard"].forEach(i => $(i).hidden = true);
  ["acct","myCard","editName"].forEach(i => $(i).hidden = false);
  $("bookCard").classList.remove("locked");
  $("acctName").textContent = "Welcome, " + user.name;
  $("acctSub").textContent = (user.type === "student" ? "Student" : "Employee") + (user.program ? ", " + user.program : "") + ", ID " + curPid;
  renderMine(); load(); resetIdle();
}
function startProfile(isEdit) {                // "Complete your profile" step, also used by "Edit name"
  const p = isEdit ? user : null;
  ["idCard","acct","myCard","editName"].forEach(i => $(i).hidden = true);
  $("profCard").hidden = false; $("bookCard").classList.add("locked");
  $("profTitle").textContent = isEdit ? "Edit your name" : "Complete your profile";
  $("profId").textContent = curPid; $("fName").value = p ? p.name : ""; $("fType").value = p ? p.type : "student"; $("fProg").value = p && p.program ? p.program : "";
  $("nameErr").textContent = ""; $("profCancel").hidden = !isEdit; setProgLabel(); resetIdle();
}
$("editName").onclick = () => startProfile(true);
$("profCancel").onclick = () => enter(user);
$("profOut").onclick = () => signOut("");
$("outBtn").onclick = () => signOut("");
$("profSave").onclick = () => {
  const name = $("fName").value.trim().replace(/\s+/g, " ");
  if (name.length < 5 || name.split(" ").length < 2 || !/^[\p{L}][\p{L} .,'’-]*$/u.test(name)) { $("nameErr").textContent = "Enter your full name (first and last name), using letters only."; return; }
  const p = { name, type:$("fType").value, program:$("fProg").value.trim().slice(0, 60) || null };
  STORE.saveProfile(curPid, p); STORE.renameAppts(curPid, p); enter(p); toast("Profile saved.", true);
};
$("verifyBtn").onclick = async () => {
  const id = $("pid").value.trim(), pw = $("ppass").value;
  $("pidErr").textContent = ID_RE.test(id) ? "" : "ID must be exactly 7 digits, numbers only.";
  $("passErr").textContent = pw ? "" : "Enter your password.";
  if (!ID_RE.test(id) || !pw) return;
  $("verifyBtn").disabled = true;
  try {
    const a = await apiLogin(id, pw);
    fails = 0; curPid = a.pid; $("pid").value = ""; $("ppass").value = ""; $("passErr").textContent = "";
    const p = profileOf(curPid);
    if (p) enter(p); else startProfile(false);
  } catch (e) {
    fails++; $("passErr").textContent = fails >= 5 ? "Too many attempts. Wait 30 seconds and try again." : "Wrong ID or password.";
    if (fails >= 5) { setTimeout(() => { fails = 0; $("verifyBtn").disabled = false; }, 30000); return; }
  }
  $("verifyBtn").disabled = false;
};
STORE.onChange(() => { if (user && !$("acct").hidden) { renderMine(); load(); } });   // refresh when the clinic edits an appointment

function renderDates() {
  $("dates").innerHTML = days.map(d => { const k = key(d);
    return `<button type="button" class="date ${k===date?"on":""}" data-d="${k}"><small>${d.toLocaleDateString("en-PH",{weekday:"short"})}</small>${d.toLocaleDateString("en-PH",{month:"short",day:"numeric"})}</button>`; }).join("");
  $("dates").querySelectorAll("button").forEach(b => b.onclick = () => { date = b.dataset.d; pick = null; $("confirm").hidden = true; renderDates(); load(); });
}
async function load() {
  $("docs").innerHTML = '<p class="empty">Loading doctor shifts…</p>';
  try {
    const list = await apiSchedule(date);
    if (!list.length) { $("docs").innerHTML = '<p class="empty">No doctors are on duty this day. Try another date.</p>'; return; }
    $("docs").innerHTML = list.map(d => `
      <div class="doc ${d.leave?"off":""}"><h3>${esc(d.name)}</h3>
        <div class="meta">${esc(d.spec)}, on duty ${d.start}:00 to ${d.end}:00</div>
        ${d.leave ? `<div class="notice">${esc(d.name)} is unavailable on this day (${esc(d.leave)}). Please choose another doctor or date.</div>` :
        `<div class="slots">${d.slots.map(s => `<button type="button" class="slot ${s.left?"":"full"}" ${s.left?"":"disabled"} data-doc="${d.id}" data-name="${esc(d.name)}" data-t="${s.time}">${s.time}<small>${s.left ? s.left+" open" : "Full"}</small></button>`).join("")}</div>`}
      </div>`).join("");
    $("docs").querySelectorAll(".slot:not(.full)").forEach(b => b.onclick = () => {
      pick = { doctorId: +b.dataset.doc, doctor: b.dataset.name, time: b.dataset.t };
      $("docs").querySelectorAll(".slot").forEach(x => x.classList.toggle("sel", x === b));
      $("confirmText").textContent = `${pick.doctor}, ${new Date(date+"T00:00:00").toLocaleDateString("en-PH",{weekday:"long",month:"long",day:"numeric"})} at ${pick.time}`;
      $("confirm").hidden = false; $("reasonErr").textContent = "";
    });
  } catch (e) { $("docs").innerHTML = '<p class="notice">Could not load the schedule. Check your connection and try again.</p>'; }
}
$("bookBtn").onclick = async () => {
  const reason = $("reason").value.trim();
  if (reason.length < 3) { $("reasonErr").textContent = "Tell the clinic briefly why you are coming."; return; }
  $("bookBtn").disabled = true;
  try {
    await apiBook({ pid: user.pid, patient: user.name, type: user.type, program: user.program, doctorId: pick.doctorId, date, time: pick.time, reason });
    toast("Booked. See you at the clinic.", true); $("reason").value = ""; $("confirm").hidden = true; pick = null; renderMine(); load();
  } catch (e) { toast(e.message || "Could not book. Please try again.", false); load(); }
  $("bookBtn").disabled = false;
};
function renderMine() {
  if (!user) return;
  const mine = STORE.appts().filter(a => a.pid === user.pid).sort((a,b) => (a.date + a.time).localeCompare(b.date + b.time));
  $("myList").innerHTML = mine.length ? mine.map(a => `
    <div class="appt"><div><strong>${esc(a.doctor)}</strong><br>${new Date(a.date+"T00:00:00").toLocaleDateString("en-PH",{month:"short",day:"numeric"})} at ${a.time} <span class="badge ${a.status==="Cancelled"?"off":""}">${esc(a.status)}</span></div>
    ${a.status === "Booked" ? `<button type="button" data-id="${a.id}">Cancel</button>` : ""}</div>`).join("") : '<p class="empty">No appointments yet. Pick a time on the right.</p>';
  $("myList").querySelectorAll("button").forEach(b => b.onclick = async () => {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again to cancel"; return; }
    await apiCancel(b.dataset.id); toast("Appointment cancelled.", true); renderMine(); load();
  });
}
renderDates();