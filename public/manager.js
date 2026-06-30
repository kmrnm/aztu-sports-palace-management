const socket = io();
let loggedIn = false;
let reservations = [];
let halls = [];
let slots = [];
let analytics = null;

const $ = (id) => document.getElementById(id);
const toast = (msg) => {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2600);
};

async function loadState() {
  const res = await fetch('/api/state');
  const state = await res.json();
  reservations = state.reservations;
  halls = state.halls;
  analytics = state.analytics;
  slots = state.availability[0]?.slots.map(s => s.slot) || [];
  renderAnalytics();
  renderReservations();
}

function statusLabel(status) {
  const map = {
    active: 'Aktiv',
    checked_in: 'Gəlib / check-in',
    no_show: 'Gəlməyib / no-show',
    cancelled: 'Ləğv edilib'
  };
  return map[status] || status;
}

function renderAnalytics() {
  if (!analytics) return;
  const k = analytics.kpis;
  $('kpiCards').innerHTML = [
    ['Bugünkü Rezervasiya', k.todayReservations],
    ['Səmərəlilik Əmsalı', `${k.utilizationRate}%`],
    ['Doluluq Əmsalı', `${k.occupancyRate}%`],
    ['Pik Saat', k.peakHour],
    ['Ən çox istifadə olunan zal', k.mostUsedHall],
    ['İştirak etməyənlər', `${k.noShowRate}%`],
    ['Vaxtı dəyişənlər', k.rescheduledCount],
    ['Ən az istifadə olunan zal', k.leastUsedHall]
  ].map(([label, value]) => `
    <div class="kpi-card">
      <div class="kpi-value">${value}</div>
      <div class="kpi-label">${label}</div>
    </div>
  `).join('');

  $('hallBars').innerHTML = analytics.byHall.map(h => `
    <div class="bar-row">
      <div class="bar-title"><strong>${h.hallName}</strong><span>${h.rate}%</span></div>
      <div class="bar-track"><div class="bar-fill" style="width:${h.rate}%"></div></div>
      <div class="muted small">${h.booked}/${h.total} slot • təxmini istifadəçi: ${h.users}</div>
    </div>
  `).join('');

  $('heatmap').innerHTML = analytics.bySlot.map(s => {
    const level = s.rate >= 70 ? 'high' : s.rate >= 35 ? 'medium' : 'low';
    return `<div class="heat-cell ${level}"><strong>${s.slot}</strong><span>${s.rate}%</span><small>${s.group}</small></div>`;
  }).join('');

  $('recommendations').innerHTML = analytics.recommendations.map(r => `
    <div class="recommendation">
      <span>${r.level}</span>
      <h3>${r.title}</h3>
      <p>${r.text}</p>
    </div>
  `).join('');
}

function renderReservations() {
  const box = $('reservations');
  const visible = reservations.filter(r => r.status !== 'cancelled');
  if (!visible.length) {
    box.innerHTML = '<div class="empty">Aktiv rezervasiya yoxdur. Demo dashboard üçün “Demo datanı yüklə” düyməsini sıx.</div>';
    return;
  }

  box.innerHTML = visible.map(r => `
    <div class="reservation" data-id="${r.id}">
      <div>
        <strong>${r.studentName}</strong>
        <div class="meta">${r.hallName} • ${r.date} • ${r.slot}</div>
        <div class="meta">${r.purpose || ''}</div>
        <div class="tag mini">${statusLabel(r.status)}${r.expectedUsers ? ` • ${r.expectedUsers} nəfər` : ''}</div>
      </div>
      <div>
        <label>Zal</label>
        <select class="hallSelect">
          ${halls.map(h => `<option value="${h.id}" ${h.id === r.hallId ? 'selected' : ''}>${h.name}</option>`).join('')}
        </select>
      </div>
      <div>
        <label>Saat</label>
        <select class="slotSelect">
          ${slots.map(s => `<option value="${s}" ${s === r.slot ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </div>
      <div>
        <label>Status</label>
        <select class="statusSelect">
          <option value="active" ${r.status === 'active' ? 'selected' : ''}>Aktiv</option>
          <option value="checked_in" ${r.status === 'checked_in' ? 'selected' : ''}>Check-in</option>
          <option value="no_show" ${r.status === 'no_show' ? 'selected' : ''}>Gəlməyib</option>
        </select>
      </div>
      <div>
        <button class="secondary saveBtn">Yadda saxla</button>
        <button class="secondary deleteBtn" style="margin-top:8px;">Ləğv et</button>
      </div>
    </div>
  `).join('');

  document.querySelectorAll('.reservation').forEach(row => {
    const id = row.dataset.id;
    row.querySelector('.saveBtn').addEventListener('click', () => updateReservation(id, {
      hallId: row.querySelector('.hallSelect').value,
      slot: row.querySelector('.slotSelect').value,
      status: row.querySelector('.statusSelect').value
    }));
    row.querySelector('.deleteBtn').addEventListener('click', () => deleteReservation(id));
  });
}

async function updateReservation(id, body) {
  const res = await fetch(`/api/reservations/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) return toast(data.error || 'Dəyişiklik alınmadı.');
  toast('Rezervasiya yeniləndi. Dashboard yenidən hesablandı.');
  loadState();
}

async function deleteReservation(id) {
  const res = await fetch(`/api/reservations/${id}`, { method: 'DELETE' });
  if (!res.ok) return toast('Ləğv alınmadı.');
  toast('Rezervasiya ləğv edildi.');
  loadState();
}

async function seedDemo() {
  const res = await fetch('/api/demo/seed', { method: 'POST' });
  const data = await res.json();
  if (!res.ok) return toast('Demo data yüklənmədi.');
  toast(`${data.count} demo rezervasiya yükləndi.`);
  loadState();
}

async function clearDemo() {
  const res = await fetch('/api/demo/clear', { method: 'POST' });
  if (!res.ok) return toast('Data təmizlənmədi.');
  toast('Rezervasiya datası təmizləndi.');
  loadState();
}

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await fetch('/api/manager/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: $('username').value, password: $('password').value })
  });
  const data = await res.json();
  if (!res.ok) return toast(data.error || 'Daxil olmaq alınmadı.');
  loggedIn = true;
  $('managerPanel').classList.remove('hidden');
  toast('Menecer panelinə daxil oldunuz.');
  loadState();
});

$('refreshBtn')?.addEventListener('click', loadState);
$('seedBtn')?.addEventListener('click', seedDemo);
$('clearBtn')?.addEventListener('click', clearDemo);
socket.on('dashboard', () => loggedIn && loadState());
