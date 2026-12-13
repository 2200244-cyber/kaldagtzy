/* ---- API layer: the only place to change when the real backend is ready ---- */
const API = { BASE: "http://localhost:3000/api", MOCK: true };
const rules = {            // keep in sync with the server and the mobile app
  student:  { re: /^\d{7}$/, msg: "Student ID must be exactly 7 digits, numbers only." },
  employee: { re: /^\d{7}$/, msg: "Employee ID must be exactly 7 digits, numbers only." }
};
const DOCTORS = [
  { id: 1, name: "Dr. Maria Reyes", spec: "General physician", days: [1,2,3,4,5], start: 8, end: 12 },
  { id: 2, name: "Dr. Paolo Santos", spec: "General physician", days: [1,3,5], start: 13, end: 17 },
  { id: 3, name: "Dr. Liza Cruz", spec: "Dentist", days: [2,4], start: 8, end: 12 }
];
const CAP = 2, mock = { appts: [], leave: {} };
const delay = ms => new Promise(r => setTimeout(r, ms));
const key = d => d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
const hash = s => [...s].reduce((a,c) => (a*31 + c.charCodeAt(0)) >>> 0, 7);
const days = Array.from({length:7}, (_,i) => { const d = new Date(); d.setDate(d.getDate()+i); return d; });
mock.leave[key(days[2]) + "|1"] = "On leave";

async function apiSchedule(date){           // GET /schedules?date=
  if (!API.MOCK) return (await fetch(`${API.BASE}/schedules?date=${date}`)).json();
  await delay(150);
  const d = new Date(date + "T00:00:00");
  return DOCTORS.filter(x => x.days.includes(d.getDay())).map(x => {
    const slots = [];
    for (let m = x.start*60; m < x.end*60; m += 30) {
      const t = String(Math.floor(m/60)).padStart(2,"0") + ":" + String(m%60).padStart(2,"0");
      const taken = hash(x.id + date + t) % 3 + mock.appts.filter(a => a.doctorId===x.id && a.date===date && a.time===t).length;
      slots.push({ time: t, left: Math.max(0, CAP - taken) });
    }
    return { ...x, leave: mock.leave[date + "|" + x.id] || null, slots };
  });
}
async function apiBook(b){                  // POST /appointments
  if (!API.MOCK) { const r = await fetch(`${API.BASE}/appointments`, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(b)}); if(!r.ok) throw await r.json(); return r.json(); }
  await delay(200);
  if (mock.appts.some(a => a.pid===b.pid && a.date===b.date && a.time===b.time)) throw { error:"DOUBLE_BOOKING", message:"You already have an appointment at this time." };
  const day = (await apiSchedule(b.date)).find(x => x.id===b.doctorId), s = day && day.slots.find(x => x.time===b.time);
  if (!day || day.leave) throw { error:"DOCTOR_UNAVAILABLE", message:"This doctor is not on duty at that time." };
  if (!s || s.left < 1) throw { error:"SLOT_FULL", message:"That time just filled up. Please pick another." };
  const a = { id: Date.now(), ...b, doctor: day.name }; mock.appts.push(a); return a;
}
async function apiCancel(id){               // DELETE /appointments/:id
  if (!API.MOCK) { await fetch(`${API.BASE}/appointments/${id}`, {method:"DELETE"}); return; }
  await delay(120); mock.appts = mock.appts.filter(a => a.id !== id);
}

/* ---- UI ---- */
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let type = "student", user = null, date = key(days[0]), pick = null;

function toast(msg, ok) { const t = $("toast"); t.textContent = msg; t.className = ok ? "ok" : "bad"; t.style.display = "block"; clearTimeout(toast.t); toast.t = setTimeout(() => t.style.display = "none", 3600); }
function setType(t) {
  type = t; $("tStudent").classList.toggle("on", t==="student"); $("tEmployee").classList.toggle("on", t==="employee");
  $("pidLabel").textContent = t==="student" ? "Student ID" : "Employee ID";
  $("pid").placeholder = "1234567";
  $("pid").inputMode = "numeric"; $("pid").maxLength = 7; $("pid").value = "";
  $("progWrap").hidden = t==="employee";
  $("idHint").textContent = t==="student" ? "Student ID: 7 digits, numbers only." : "Employee ID: 7 digits, numbers only.";
  ["pidErr","nameErr","progErr"].forEach(i => $(i).textContent = "");
}
$("tStudent").onclick = () => setType("student");
$("tEmployee").onclick = () => setType("employee");

$("verifyBtn").onclick = () => {
  const id = $("pid").value.trim(), name = $("pname").value.trim(), prog = $("prog").value;
  const e1 = rules[type].re.test(id) ? "" : rules[type].msg;
  const e2 = name.length < 3 ? "Enter your full name." : "";
  const e3 = type==="student" && !prog ? "Choose your program or course." : "";
  $("pidErr").textContent = e1; $("nameErr").textContent = e2; $("progErr").textContent = e3;
  if (e1 || e2 || e3) return toast("Please fix the highlighted fields.", false);
  user = { pid: id.toUpperCase(), name, type, program: type==="student" ? prog : null };
  $("bookCard").classList.remove("locked"); $("myCard").hidden = false;
  toast("Verified. Welcome, " + name.split(" ")[0] + ".", true);
  renderMine(); load();
};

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
    await apiBook({ pid: user.pid, patient: user.name, program: user.program, doctorId: pick.doctorId, date, time: pick.time, reason });
    toast("Booked. See you at the clinic.", true); $("reason").value = ""; $("confirm").hidden = true; pick = null; renderMine(); load();
  } catch (e) { toast(e.message || "Could not book. Please try again.", false); load(); }
  $("bookBtn").disabled = false;
};
function renderMine() {
  const mine = mock.appts.filter(a => a.pid === user.pid).sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time));
  $("myList").innerHTML = mine.length ? mine.map(a => `
    <div class="appt"><div><strong>${esc(a.doctor)}</strong><br>${new Date(a.date+"T00:00:00").toLocaleDateString("en-PH",{month:"short",day:"numeric"})} at ${a.time} <span class="badge">Booked</span></div>
    <button type="button" data-id="${a.id}">Cancel</button></div>`).join("") : '<p class="empty">No appointments yet. Pick a time on the right.</p>';
  $("myList").querySelectorAll("button").forEach(b => b.onclick = async () => {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again to cancel"; return; }
    await apiCancel(+b.dataset.id); toast("Appointment cancelled.", true); renderMine(); load();
  });
}
renderDates(); setType("student");