const API = "/api";

const els = {
  regNo: document.getElementById("regNo"),
  holderName: document.getElementById("holderName"),
  examDate: document.getElementById("examDate"),
  countdown: document.getElementById("countdown"),
  statTotal: document.getElementById("statTotal"),
  statDue: document.getElementById("statDue"),
  statReadiness: document.getElementById("statReadiness"),
  addForm: document.getElementById("addForm"),
  subjectInput: document.getElementById("subjectInput"),
  topicInput: document.getElementById("topicInput"),
  todayList: document.getElementById("todayList"),
  allList: document.getElementById("allList"),
  dueCount: document.getElementById("dueCount"),
};

// ---------- Settings (name / exam date) ----------

function makeRegNo() {
  const stored = localStorage.getItem("rr_regno");
  if (stored) return stored;
  const n = "RR-" + String(Math.floor(100000 + Math.random() * 899999));
  localStorage.setItem("rr_regno", n);
  return n;
}

async function loadSettings() {
  els.regNo.textContent = makeRegNo();
  try {
    const res = await fetch(`${API}/settings`);
    const data = await res.json();
    if (data.holderName) els.holderName.value = data.holderName;
    if (data.examDate) els.examDate.value = data.examDate;
    updateCountdown();
  } catch (e) {
    console.error("settings load failed", e);
  }
}

let saveTimer;
function saveSettingsDebounced() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await fetch(`${API}/settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          holderName: els.holderName.value,
          examDate: els.examDate.value,
        }),
      });
    } catch (e) {
      console.error("settings save failed", e);
    }
  }, 500);
}

function updateCountdown() {
  if (!els.examDate.value) {
    els.countdown.textContent = "";
    return;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(els.examDate.value);
  const days = Math.ceil((target - today) / 86400000);
  if (days > 0) {
    els.countdown.textContent = `${days} day${days === 1 ? "" : "s"} to go`;
  } else if (days === 0) {
    els.countdown.textContent = "Exam is today — all the best.";
  } else {
    els.countdown.textContent = "Target date has passed.";
  }
}

els.holderName.addEventListener("input", saveSettingsDebounced);
els.examDate.addEventListener("change", () => {
  saveSettingsDebounced();
  updateCountdown();
});

// ---------- Data loading ----------

async function loadSummary() {
  const res = await fetch(`${API}/summary`);
  const s = await res.json();
  els.statTotal.textContent = s.total;
  els.statDue.textContent = s.due_today;
  els.statReadiness.textContent = `${s.readiness_pct}%`;
}

function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

async function loadToday() {
  const res = await fetch(`${API}/today`);
  const entries = await res.json();
  els.dueCount.textContent = entries.length ? `(${entries.length})` : "";
  els.todayList.innerHTML = "";

  if (entries.length === 0) {
    els.todayList.innerHTML = `<div class="ledger-empty">${els.todayList.dataset.emptyText}</div>`;
    return;
  }

  entries.forEach((e) => {
    const row = document.createElement("div");
    row.className = "ledger-row";
    row.innerHTML = `
      <div class="entry-main">
        <div class="entry-topic">${escapeHtml(e.topic)}
          ${e.days_overdue > 0 ? `<span class="entry-overdue">${e.days_overdue}d overdue</span>` : ""}
        </div>
        <div class="entry-subject">${escapeHtml(e.subject)} · Box ${e.box}</div>
      </div>
      <div class="entry-actions">
        <button class="btn btn--easy" data-id="${e.id}" data-result="easy">Easy</button>
        <button class="btn btn--hard" data-id="${e.id}" data-result="hard">Hard</button>
      </div>
    `;
    els.todayList.appendChild(row);
  });
}

async function loadAll() {
  const res = await fetch(`${API}/entries`);
  const entries = await res.json();
  els.allList.innerHTML = "";

  if (entries.length === 0) {
    els.allList.innerHTML = `<div class="ledger-empty">${els.allList.dataset.emptyText}</div>`;
    return;
  }

  entries.forEach((e) => {
    const row = document.createElement("div");
    row.className = "ledger-row";
    row.innerHTML = `
      <div class="entry-main">
        <div class="entry-topic">${escapeHtml(e.topic)}</div>
        <div class="entry-subject">${escapeHtml(e.subject)}</div>
      </div>
      <div class="box-stamp">${e.box}</div>
      <div class="cell-date">${fmtDate(e.last_revised)}</div>
      <div class="cell-date ${e.is_due ? "cell-date--due" : ""}">${fmtDate(e.next_due)}</div>
      <button class="btn btn--delete" data-id="${e.id}" title="Remove entry">✕</button>
    `;
    els.allList.appendChild(row);
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

async function refreshAll() {
  await Promise.all([loadSummary(), loadToday(), loadAll()]);
}

// ---------- Actions ----------

els.addForm.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const subject = els.subjectInput.value.trim();
  const topic = els.topicInput.value.trim();
  if (!subject || !topic) return;

  await fetch(`${API}/entries`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subject, topic }),
  });

  els.subjectInput.value = "";
  els.topicInput.value = "";
  els.subjectInput.focus();
  await refreshAll();
});

document.addEventListener("click", async (ev) => {
  const btn = ev.target.closest("button[data-id]");
  if (!btn) return;
  const id = btn.dataset.id;

  if (btn.classList.contains("btn--delete")) {
    if (!confirm("Remove this entry from the register?")) return;
    await fetch(`${API}/entries/${id}`, { method: "DELETE" });
    await refreshAll();
    return;
  }

  const result = btn.dataset.result;
  if (result) {
    await fetch(`${API}/entries/${id}/revise`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ result }),
    });
    await refreshAll();
  }
});

// ---------- Init ----------
loadSettings();
refreshAll();
