/* Shared by the student portal and the clinic dashboard.
   Both pages must load this file, so they read and write the exact same localStorage keys.
   When the real backend is ready, replace these functions with API calls. */
const STORE = (() => {
  const K = { appts: "ubclinic_appointments_v1", profiles: "ubclinic_profiles_v1", logs: "ubclinic_logs_v1" };
  const mem = {};   // fallback if the browser blocks localStorage
  const read = (k, d) => { try { const v = localStorage.getItem(k); if (v !== null) return JSON.parse(v); } catch (e) {} return k in mem ? mem[k] : d; };
  const write = (k, v) => { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const dkey = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const weekday = d => { while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return d; };

  function seed() {   // only 2 sample appointments, created once on first use
    const d1 = weekday(new Date()), d2 = new Date(d1); d2.setDate(d2.getDate() + 1); weekday(d2);
    return [
      { id: "sample1", pid: "1234501", name: "Ana Villanueva", type: "student", program: "BS Information Technology", doctorId: 1, doctor: "Dr. Maria Reyes", date: dkey(d1), time: "10:00", reason: "Headache since morning", status: "Booked", createdAt: Date.now() },
      { id: "sample2", pid: "7654301", name: "Mrs. Helen Garcia", type: "employee", program: null, doctorId: 1, doctor: "Dr. Maria Reyes", date: dkey(d2), time: "09:30", reason: "Blood pressure check", status: "Booked", createdAt: Date.now() }
    ];
  }
  const appts = () => { let a = read(K.appts, null); if (a === null) { a = seed(); write(K.appts, a); } return a; };
  const save = a => write(K.appts, a);

  return {
    appts,
    addAppt: a => { const l = appts(); l.push(a); save(l); },
    updateAppt: (id, patch) => { const l = appts(), i = l.findIndex(x => x.id === id); if (i < 0) return null; l[i] = { ...l[i], ...patch }; save(l); return l[i]; },
    newId: () => "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    profile: pid => read(K.profiles, {})[pid] || null,
    saveProfile: (pid, p) => { const all = read(K.profiles, {}); all[pid] = p; write(K.profiles, all); },
    renameAppts: (pid, p) => save(appts().map(a => a.pid === pid && (a.status === "Booked" || a.status === "Arrived") ? { ...a, name: p.name, type: p.type, program: p.program } : a)),
    logs: () => read(K.logs, []),
    addLog: r => { const l = read(K.logs, []); l.unshift(r); write(K.logs, l); },
    reset: () => Object.values(K).forEach(k => { delete mem[k]; try { localStorage.removeItem(k); } catch (e) {} }),
    onChange: cb => window.addEventListener("storage", e => { if (!e.key || e.key === K.appts || e.key === K.logs) cb(); })
  };
})();