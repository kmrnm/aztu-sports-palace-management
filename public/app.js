const socket = io();
let currentStudent = null;
let selected = null;
let availability = [];
let myReservations = [];

const $ = (id) => document.getElementById(id);
const toast = (msg) => {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2600);
};

function initials(name) {
  return name.split(' ').map(x => x[0]).join('').slice(0, 2).toUpperCase();
}

function statusLabel(status) {
  const map = {
    active: 'Aktiv',
    checked_in: 'Check-in edilib',
    no_show: 'Gəlməyib',
    cancelled: 'Ləğv edilib'
  };
  return map[status] || status;
}

function showProfile(student, scannedAt) {
  currentStudent = student;
  $('profileEmpty').classList.add('hidden');
  $('profile').classList.remove('hidden');
  $('avatar').textContent = initials(student.name);
  $('studentName').textContent = student.name;
  $('studentMeta').textContent = `${student.role} • ${student.faculty} • ${student.group}`;
  $('studentUid').textContent = `UID: ${student.uid}`;
  $('scanStatus').textContent = `Son oxunma: ${scannedAt}`;
}

function renderMyReservations(items = myReservations) {
  myReservations = items || [];
  const box = $('myReservations');
  if (!currentStudent) {
    box.className = 'my-reservations empty';
    box.innerHTML = 'Kart oxunandan sonra istifadəçinin rezervasiyaları burada görünəcək.';
    return;
  }
  const visible = myReservations.filter(r => r.status !== 'cancelled');
  if (!visible.length) {
    box.className = 'my-reservations empty';
    box.innerHTML = 'Bu istifadəçi üçün rezervasiya yoxdur.';
    return;
  }
  box.className = 'my-reservations';
  box.innerHTML = visible.map(r => `
    <div class="my-reservation" data-id="${r.id}">
      <div>
        <strong>${r.hallName}</strong>
        <div class="meta">${r.date} • ${r.slot} • ${r.purpose || ''}</div>
        <div class="tag mini">${statusLabel(r.status)}</div>
      </div>
      <button class="secondary checkInBtn" ${r.status === 'active' ? '' : 'disabled'}>Check-in</button>
    </div>
  `).join('');

  document.querySelectorAll('.checkInBtn').forEach(btn => {
    const id = btn.closest('.my-reservation').dataset.id;
    btn.addEventListener('click', () => checkIn(id));
  });
}

function renderAvailability(items) {
  availability = items;
  $('availability').innerHTML = items.map(hall => `
    <div class="hall">
      <div class="hall-top">
        <div>
          <h3>${hall.name}</h3>
          <div class="muted small">${hall.type}</div>
        </div>
        <div class="capacity">Tutum: ${hall.capacity} nəfər</div>
      </div>
      <div class="slots">
        ${hall.slots.map(s => `
          <button class="slot ${s.available ? '' : 'taken'} ${selected && selected.hallId === hall.id && selected.slot === s.slot ? 'selected' : ''}"
            ${s.available ? '' : 'disabled'}
            data-hall-id="${hall.id}"
            data-hall-name="${hall.name}"
            data-slot="${s.slot}">
            ${s.slot}${s.available ? '' : ' · dolu'}
          </button>
        `).join('')}
      </div>
    </div>
  `).join('');

  document.querySelectorAll('.slot:not(.taken)').forEach(btn => {
    btn.addEventListener('click', () => {
      selected = {
        hallId: btn.dataset.hallId,
        hallName: btn.dataset.hallName,
        slot: btn.dataset.slot
      };
      $('selectedSlot').textContent = `${selected.hallName} — ${selected.slot}`;
      $('bookBtn').disabled = !currentStudent;
      renderAvailability(availability);
    });
  });
}

async function loadState() {
  const res = await fetch('/api/state');
  const state = await res.json();
  renderAvailability(state.availability);
}

async function scanDemo() {
  const res = await fetch('/api/mock-scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uid: 'DE AD BE EF' })
  });
  const data = await res.json();
  showProfile(data.student, data.scannedAt);
  renderAvailability(data.availability);
  renderMyReservations(data.myReservations || []);
  if (data.checkedInReservation) toast('RFID check-in edildi: ' + data.checkedInReservation.hallName);
  else toast('Kart oxundu: ' + data.student.name);
}

async function checkIn(reservationId) {
  const res = await fetch('/api/check-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reservationId })
  });
  const data = await res.json();
  if (!res.ok) return toast(data.error || 'Check-in alınmadı.');
  toast('Check-in uğurla qeyd edildi.');
  scanDemo();
}

$('mockScanBtn').addEventListener('click', scanDemo);

$('bookBtn').addEventListener('click', async () => {
  if (!currentStudent || !selected) return;
  const res = await fetch('/api/book', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      uid: currentStudent.uid,
      hallId: selected.hallId,
      slot: selected.slot,
      purpose: $('purpose').value,
      expectedUsers: $('expectedUsers').value
    })
  });
  const data = await res.json();
  if (!res.ok) return toast(data.error || 'Rezervasiya alınmadı.');
  toast('Rezervasiya yaradıldı. İndi kartı yenidən oxudub check-in göstərə bilərsən.');
  selected = null;
  $('selectedSlot').textContent = 'Seçilmiş saat yoxdur.';
  $('bookBtn').disabled = true;
  myReservations.unshift(data);
  renderMyReservations(myReservations);
});

socket.on('card-scanned', payload => {
  showProfile(payload.student, payload.scannedAt);
  renderAvailability(payload.availability);
  renderMyReservations(payload.myReservations || []);
  if (payload.checkedInReservation) toast('RFID check-in edildi: ' + payload.checkedInReservation.hallName);
  else toast('RFID oxundu: ' + payload.student.name);
});

socket.on('dashboard', data => renderAvailability(data.availability));
socket.on('reservation-created', () => loadState());
loadState();
