const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
const SERIAL_PORT = process.env.SERIAL_PORT || '';
const BAUD_RATE = Number(process.env.BAUD_RATE || 9600);

const DATA = path.join(__dirname, 'data');
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8'));
const writeJson = (file, data) => fs.writeFileSync(path.join(DATA, file), JSON.stringify(data, null, 2));

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function normalizeUid(raw) {
  return String(raw)
    .replace(/^UID:/i, '')
    .replace(/[^0-9a-fA-F]/g, ' ')
    .trim()
    .split(/\s+/)
    .map(x => x.padStart(2, '0').toUpperCase())
    .join(' ');
}

function todayISO() {
  // Defence demo timezone: Azerbaijan/Baku local date, not server UTC date.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baku',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function nowAZ() {
  return new Date().toLocaleString('az-AZ', { timeZone: 'Asia/Baku' });
}

function getAvailability(date = todayISO()) {
  const halls = readJson('halls.json');
  const slots = readJson('slots.json');
  const reservations = readJson('reservations.json').filter(r => r.date === date && r.status !== 'cancelled');

  return halls.map(hall => ({
    ...hall,
    slots: slots.map(slot => {
      const taken = reservations.find(r => r.hallId === hall.id && r.slot === slot && r.status !== 'cancelled');
      return { slot, available: !taken, reservation: taken || null };
    })
  }));
}

function slotStartHour(slot) {
  return Number(String(slot).slice(0, 2));
}

function slotGroup(slot) {
  const h = slotStartHour(slot);
  if (h < 12) return 'Səhər';
  if (h < 17) return 'Günorta';
  return 'Axşam';
}

function calculateAnalytics(date = todayISO()) {
  const halls = readJson('halls.json');
  const slots = readJson('slots.json');
  const reservations = readJson('reservations.json').filter(r => r.status !== 'cancelled');
  const todays = reservations.filter(r => r.date === date);
  const totalSlotsToday = halls.length * slots.length;
  const usedSlotsToday = todays.length;
  const utilizationRate = totalSlotsToday ? Math.round((usedSlotsToday / totalSlotsToday) * 100) : 0;

  const expectedCapacity = todays.reduce((sum, r) => {
    const hall = halls.find(h => h.id === r.hallId);
    return sum + (hall?.capacity || 0);
  }, 0);
  const estimatedUsers = todays.reduce((sum, r) => sum + Number(r.expectedUsers || 1), 0);
  const occupancyRate = expectedCapacity ? Math.round((estimatedUsers / expectedCapacity) * 100) : 0;

  const byHall = halls.map(hall => {
    const hallReservations = todays.filter(r => r.hallId === hall.id);
    const booked = hallReservations.length;
    const rate = Math.round((booked / slots.length) * 100);
    const users = hallReservations.reduce((sum, r) => sum + Number(r.expectedUsers || 1), 0);
    return { hallId: hall.id, hallName: hall.name, type: hall.type, capacity: hall.capacity, booked, total: slots.length, rate, users };
  }).sort((a, b) => b.rate - a.rate);

  const bySlot = slots.map(slot => {
    const booked = todays.filter(r => r.slot === slot).length;
    const rate = Math.round((booked / halls.length) * 100);
    return { slot, booked, rate, group: slotGroup(slot) };
  });

  const peak = [...bySlot].sort((a, b) => b.booked - a.booked)[0] || { slot: '-', booked: 0, rate: 0 };
  const mostUsed = byHall[0] || null;
  const leastUsed = [...byHall].sort((a, b) => a.rate - b.rate)[0] || null;
  const checkedInCount = reservations.filter(r => r.status === 'checked_in').length;
  const noShowCount = reservations.filter(r => r.status === 'no_show').length;
  const controlledCount = checkedInCount + noShowCount;
  const noShowRate = controlledCount ? Math.round((noShowCount / controlledCount) * 100) : 0;
  const rescheduledCount = reservations.filter(r => Number(r.rescheduleCount || 0) > 0).length;

  const groups = ['Səhər', 'Günorta', 'Axşam'];
  const timeGroups = groups.map(group => {
    const groupSlots = slots.filter(s => slotGroup(s) === group);
    const booked = todays.filter(r => slotGroup(r.slot) === group).length;
    const total = groupSlots.length * halls.length;
    return { group, booked, total, rate: total ? Math.round((booked / total) * 100) : 0 };
  });

  const recommendations = [];
  if (mostUsed && mostUsed.rate >= 70) {
    recommendations.push({
      level: 'Yüksək yüklənmə',
      title: `${mostUsed.hallName} çox yüklənib`,
      text: `${mostUsed.hallName} üzrə bugünkü istifadə ${mostUsed.rate}%-dir. Axşam slotlarında rezervasiya müddətini qısaltmaq və ya oxşar fəaliyyətləri daha az istifadə olunan zallara yönləndirmək olar.`
    });
  }
  if (leastUsed && leastUsed.rate <= 30) {
    recommendations.push({
      level: 'Az istifadə',
      title: `${leastUsed.hallName} zəif istifadə olunur`,
      text: `${leastUsed.hallName} üzrə istifadə ${leastUsed.rate}%-dir. Səhər/günorta saatlarında tələbə qrupları, açıq məşq sessiyaları və ya turnir formatlı tədbirlər təklif oluna bilər.`
    });
  }
  if (peak.booked >= Math.ceil(halls.length * 0.5)) {
    recommendations.push({
      level: 'Pik saat',
      title: `Pik interval: ${peak.slot}`,
      text: `${peak.slot} intervalında zalların ${peak.rate}%-i tutulub. Menecer bu intervala əlavə nəzarət tətbiq edə və alternativ saatları təşviq edə bilər.`
    });
  }
  if (noShowRate >= 15) {
    recommendations.push({
      level: 'Gəlməmə riski',
      title: `Gəlməmə göstəricisi ${noShowRate}%-dir`,
      text: `Təkrar gəlməmə halları olan istifadəçilər üçün təsdiqli rezervasiya, xatırlatma bildirişi və ya müvəqqəti limit tətbiq oluna bilər.`
    });
  }
  if (!recommendations.length) {
    recommendations.push({
      level: 'Sabit vəziyyət',
      title: 'Yüklənmə balanslı görünür',
      text: 'Bugünkü rezervasiyalar üzrə kəskin yüklənmə müşahidə olunmur. Sistem real data yığdıqca daha dəqiq qərar tövsiyələri formalaşacaq.'
    });
  }

  return {
    date,
    kpis: {
      totalReservations: reservations.length,
      todayReservations: todays.length,
      utilizationRate,
      occupancyRate,
      peakHour: peak.slot,
      mostUsedHall: mostUsed?.hallName || '-',
      leastUsedHall: leastUsed?.hallName || '-',
      noShowRate,
      rescheduledCount
    },
    byHall,
    bySlot,
    timeGroups,
    recommendations
  };
}

function getDashboardPayload() {
  return {
    availability: getAvailability(),
    reservations: readJson('reservations.json')
      .sort((a, b) => `${b.date} ${b.slot}`.localeCompare(`${a.date} ${a.slot}`)),
    analytics: calculateAnalytics()
  };
}

function emitDashboard() {
  io.emit('dashboard', getDashboardPayload());
}

function autoCheckIn(uid) {
  const reservations = readJson('reservations.json');
  const index = reservations.findIndex(r => r.uid === uid && r.date === todayISO() && r.status === 'active');
  if (index === -1) return null;
  reservations[index].status = 'checked_in';
  reservations[index].checkedInAt = new Date().toISOString();
  reservations[index].checkInMethod = 'RFID scan';
  writeJson('reservations.json', reservations);
  return reservations[index];
}

function handleCardScan(rawUid, source = 'rfid') {
  const uid = normalizeUid(rawUid);
  const students = readJson('students.json');
  const student = students.find(s => s.uid === uid) || {
    uid,
    name: 'Naməlum kart',
    role: 'Qeydiyyatsız istifadəçi',
    faculty: 'Sistemə əlavə edilməyib',
    group: '-'
  };

  const checkedInReservation = student.name !== 'Naməlum kart' ? autoCheckIn(uid) : null;

  const payload = {
    source,
    scannedAt: nowAZ(),
    student,
    checkedInReservation,
    myReservations: readJson('reservations.json').filter(r => r.uid === uid).sort((a, b) => `${b.date} ${b.slot}`.localeCompare(`${a.date} ${a.slot}`)),
    availability: getAvailability(),
    analytics: calculateAnalytics()
  };

  io.emit('card-scanned', payload);
  emitDashboard();
  console.log(`[${source}] UID: ${uid} -> ${student.name}${checkedInReservation ? ' | checked in' : ''}`);
  return payload;
}

app.get('/api/state', (req, res) => {
  res.json({
    date: todayISO(),
    halls: readJson('halls.json'),
    availability: getAvailability(),
    reservations: readJson('reservations.json'),
    students: readJson('students.json').map(s => ({ ...s, uidPreview: s.uid })),
    analytics: calculateAnalytics()
  });
});

app.get('/api/analytics', (req, res) => {
  res.json(calculateAnalytics(req.query.date || todayISO()));
});

app.post('/api/mock-scan', (req, res) => {
  const { uid = 'DE AD BE EF' } = req.body;
  res.json(handleCardScan(uid, 'demo-button'));
});

app.post('/api/book', (req, res) => {
  const { uid, hallId, slot, date = todayISO(), purpose = 'İdman zalından istifadə', expectedUsers = 1 } = req.body;
  const student = readJson('students.json').find(s => s.uid === normalizeUid(uid));
  const hall = readJson('halls.json').find(h => h.id === hallId);

  if (!student) return res.status(404).json({ error: 'Bu UID ilə tələbə tapılmadı.' });
  if (!hall) return res.status(404).json({ error: 'Zal tapılmadı.' });
  if (!slot) return res.status(400).json({ error: 'Saat aralığı seçilməyib.' });

  const reservations = readJson('reservations.json');
  const conflict = reservations.find(r => r.date === date && r.hallId === hallId && r.slot === slot && r.status !== 'cancelled');
  if (conflict) return res.status(409).json({ error: 'Bu saat artıq rezerv olunub.' });

  const reservation = {
    id: `res_${Date.now()}`,
    date,
    hallId,
    hallName: hall.name,
    slot,
    purpose,
    expectedUsers: Math.max(1, Math.min(Number(expectedUsers || 1), hall.capacity)),
    uid: student.uid,
    studentName: student.name,
    faculty: student.faculty,
    createdAt: new Date().toISOString(),
    status: 'active',
    rescheduleCount: 0
  };

  reservations.push(reservation);
  writeJson('reservations.json', reservations);
  emitDashboard();
  io.emit('reservation-created', reservation);
  res.status(201).json(reservation);
});

app.post('/api/check-in', (req, res) => {
  const { reservationId, uid } = req.body;
  const reservations = readJson('reservations.json');
  const index = reservationId
    ? reservations.findIndex(r => r.id === reservationId)
    : reservations.findIndex(r => r.uid === normalizeUid(uid) && r.date === todayISO() && r.status === 'active');

  if (index === -1) return res.status(404).json({ error: 'Check-in üçün aktiv rezervasiya tapılmadı.' });
  reservations[index].status = 'checked_in';
  reservations[index].checkedInAt = new Date().toISOString();
  reservations[index].checkInMethod = 'Manual / RFID confirmation';
  writeJson('reservations.json', reservations);
  emitDashboard();
  res.json(reservations[index]);
});

app.post('/api/manager/login', (req, res) => {
  const { username, password } = req.body;
  if (username === 'admin' && password === 'admin123') {
    return res.json({ ok: true, manager: 'İdman Sarayı Meneceri' });
  }
  res.status(401).json({ error: 'Login və ya şifrə yanlışdır.' });
});

app.patch('/api/reservations/:id', (req, res) => {
  const reservations = readJson('reservations.json');
  const index = reservations.findIndex(r => r.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'Rezervasiya tapılmadı.' });

  const old = reservations[index];
  const next = { ...old, ...req.body, updatedAt: new Date().toISOString() };
  const moved = (req.body.hallId && req.body.hallId !== old.hallId) || (req.body.slot && req.body.slot !== old.slot);
  if (moved) next.rescheduleCount = Number(old.rescheduleCount || 0) + 1;

  const conflict = reservations.find(r =>
    r.id !== next.id && r.date === next.date && r.hallId === next.hallId && r.slot === next.slot && r.status !== 'cancelled'
  );
  if (conflict) return res.status(409).json({ error: 'Seçilmiş yeni saat artıq doludur.' });

  const hall = readJson('halls.json').find(h => h.id === next.hallId);
  if (hall) next.hallName = hall.name;

  reservations[index] = next;
  writeJson('reservations.json', reservations);
  emitDashboard();
  res.json(next);
});

app.delete('/api/reservations/:id', (req, res) => {
  const reservations = readJson('reservations.json');
  const next = reservations.map(r => r.id === req.params.id ? { ...r, status: 'cancelled', cancelledAt: new Date().toISOString() } : r);
  writeJson('reservations.json', next);
  emitDashboard();
  res.json({ ok: true });
});

app.post('/api/demo/seed', (req, res) => {
  const today = todayISO();
  const sample = [
    { id: 'seed_1', date: today, hallId: 'main', hallName: 'Böyük oyun zalı', slot: '17:00-18:00', purpose: 'Basketbol məşqi', expectedUsers: 38, uid: '11 22 33 44', studentName: 'Kamal Ağayev', faculty: 'Kompüter mühəndisliyi', createdAt: new Date().toISOString(), status: 'checked_in', checkedInAt: new Date().toISOString(), rescheduleCount: 0 },
    { id: 'seed_2', date: today, hallId: 'main', hallName: 'Böyük oyun zalı', slot: '18:00-19:00', purpose: 'Mini futbol', expectedUsers: 42, uid: 'A1 B2 C3 D4', studentName: 'Aysel Əliyeva', faculty: 'İnformasiya texnologiyaları', createdAt: new Date().toISOString(), status: 'active', rescheduleCount: 1 },
    { id: 'seed_3', date: today, hallId: 'fitness', hallName: 'Fitness zalı', slot: '18:00-19:00', purpose: 'Fərdi məşq', expectedUsers: 12, uid: 'DE AD BE EF', studentName: 'Kamran Məmmədov', faculty: 'Kompüter mühəndisliyi', createdAt: new Date().toISOString(), status: 'no_show', rescheduleCount: 0 },
    { id: 'seed_4', date: today, hallId: 'martial', hallName: 'Döyüş idman zalı', slot: '19:00-20:00', purpose: 'Karate qrupu', expectedUsers: 18, uid: 'A1 B2 C3 D4', studentName: 'Aysel Əliyeva', faculty: 'İnformasiya texnologiyaları', createdAt: new Date().toISOString(), status: 'checked_in', checkedInAt: new Date().toISOString(), rescheduleCount: 0 },
    { id: 'seed_5', date: today, hallId: 'table', hallName: 'Stolüstü tennis zonası', slot: '10:00-11:00', purpose: 'Stolüstü tennis', expectedUsers: 4, uid: '11 22 33 44', studentName: 'Kamal Ağayev', faculty: 'Kompüter mühəndisliyi', createdAt: new Date().toISOString(), status: 'checked_in', checkedInAt: new Date().toISOString(), rescheduleCount: 0 }
  ];
  writeJson('reservations.json', sample);
  emitDashboard();
  res.json({ ok: true, count: sample.length });
});

app.post('/api/demo/clear', (req, res) => {
  writeJson('reservations.json', []);
  emitDashboard();
  res.json({ ok: true });
});

io.on('connection', socket => {
  socket.emit('dashboard', getDashboardPayload());
});

async function startSerial() {
  if (!SERIAL_PORT) {
    console.log('Serial disabled. Use mock scan buttons or start with SERIAL_PORT=/dev/tty.usbmodemXXXX npm start');
    return;
  }
  try {
    const { SerialPort } = require('serialport');
    const { ReadlineParser } = require('@serialport/parser-readline');
    const port = new SerialPort({ path: SERIAL_PORT, baudRate: BAUD_RATE });
    const parser = port.pipe(new ReadlineParser({ delimiter: '\n' }));

    parser.on('data', line => {
      const text = String(line).trim();
      if (text.toUpperCase().startsWith('UID:')) handleCardScan(text, 'arduino-rfid');
    });

    port.on('open', () => console.log(`Serial connected: ${SERIAL_PORT} @ ${BAUD_RATE}`));
    port.on('error', err => console.error('Serial error:', err.message));
  } catch (err) {
    console.error('Serial could not start:', err.message);
  }
}

server.listen(PORT, () => {
  console.log(`AzTU Sports RFID demo running: http://localhost:${PORT}`);
  startSerial();
});
