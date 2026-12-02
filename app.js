
import {
  db, collection, doc, getDoc, getDocs,
  runTransaction, onSnapshot
} from './firebase.js';

const EMAIL_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyjvp_ZkicASVBgzAZk44xDTbqR7Fu8K5f_ZEKgPFWFmine-Y2eZRjPHyvTkB5Jwzhdug/exec';
const EMAIL_API_TOKEN = 'LMC-2026-EMAIL-RESERVAS-9f7c2a81d4e6b0c3a5f8192d7e4b6c0a';

async function enviarEventoEmail(dados) {
  try {
    await fetch(EMAIL_SCRIPT_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify({
        ...dados,
        token: EMAIL_API_TOKEN
      })
    });
  } catch (error) {
    console.error('Não foi possível enviar a notificação por e-mail:', error);
  }
}

const shortDays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const defaultHours = {
  1: [['07:00', '12:00'], ['13:00', '22:00']],
  2: [['07:00', '12:00'], ['13:00', '22:00']],
  3: [['07:00', '12:00'], ['13:00', '22:00']],
  4: [['07:00', '12:00'], ['13:00', '22:00']],
  5: [['07:00', '12:00'], ['13:00', '22:00']],
  6: [['07:00', '12:00'], ['13:00', '22:00']]
};

let state = { requests: [], hours: defaultHours, blocks: [] };
let cursor = new Date();
let view = 'month';
let selectedDate = iso(new Date());

const $ = id => document.getElementById(id);

function iso(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function parseDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function minutes(time) {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

function overlaps(a, b, c, d) {
  return a < d && c < b;
}

function intervalsFor(date) {
  return state.hours[parseDate(date).getDay()] || [];
}

function eventsFor(date) {
  const requests = state.requests.filter(request =>
    request.date === date && ['pending', 'approved'].includes(request.status)
  );

  const blocks = state.blocks
    .filter(block => block.date === date)
    .map(block => ({ ...block, status: 'blocked' }));

  return [...requests, ...blocks].sort((a, b) => a.start.localeCompare(b.start));
}

function openRequest(date) {
  selectedDate = date;
  $('rDate').value = date;
  $('rDate').disabled = true;
  $('rStart').value = '';
  $('rEnd').value = '';
  $('formMessage').textContent = '';

  if (!$('requestDialog').open) {
    $('requestDialog').showModal();
  }

  render();
}

function render() {
  $('periodTitle').textContent = view === 'month'
    ? cursor.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
    : `Semana de ${iso(startWeek(cursor))}`;

  $('viewHint').textContent = view === 'month'
    ? 'Visualização mensal'
    : 'Visualização semanal';

  if (view === 'month') renderMonth();
  else renderWeek();
}

function startWeek(date) {
  const result = new Date(date);
  result.setDate(result.getDate() - (result.getDay() || 7) + 1);
  return result;
}

function renderMonth() {
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const first = new Date(year, month, 1);
  const offset = first.getDay();
  const days = new Date(year, month + 1, 0).getDate();

  let html = '<div class="month-grid">';
  html += shortDays.map(day => `<div class="weekday">${day}</div>`).join('');

  for (let i = 0; i < 42; i++) {
    const number = i - offset + 1;
    const dateObject = new Date(year, month, number);
    const date = iso(dateObject);
    const insideMonth = number > 0 && number <= days;
    const events = insideMonth ? eventsFor(date) : [];

    html += `
      <div class="day ${insideMonth ? '' : 'other'} ${date === selectedDate ? 'selected' : ''}"
           data-date="${date}" ${insideMonth ? '' : 'aria-disabled="true"'}>
        <div class="day-num">${dateObject.getDate()}</div>
        <div class="day-events">
          ${events.slice(0, 3).map(event => `
            <div class="event ${event.status === 'blocked' ? 'pending' : event.status}">
              ${event.start} ${event.status === 'blocked' ? 'Bloqueado' : event.status === 'pending' ? 'Pendente' : 'Reservado'}
            </div>
          `).join('')}
          ${events.length > 3 ? `<small>+${events.length - 3} mais</small>` : ''}
        </div>
      </div>`;

    if (i >= offset + days - 1 && i >= 34) break;
  }

  html += '</div>';
  $('calendar').innerHTML = html;

  document.querySelectorAll('.day[data-date]').forEach(element => {
    if (element.classList.contains('other')) return;
    element.addEventListener('click', () => openRequest(element.dataset.date));
  });
}

function renderWeek() {
  const start = startWeek(cursor);
  const dates = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(start);
    date.setDate(date.getDate() + index);
    return date;
  });

  let html = '<div class="week-grid">';
  html += '<div class="week-head">Hora</div>';
  html += dates.map(date =>
    `<div class="week-head">${shortDays[date.getDay()]}<br>${date.getDate()}/${date.getMonth() + 1}</div>`
  ).join('');

  for (let hour = 7; hour < 22; hour++) {
    html += `<div class="time-label">${String(hour).padStart(2, '0')}:00</div>`;

    html += dates.map(dateObject => {
      const date = iso(dateObject);
      const events = eventsFor(date).filter(event =>
        minutes(event.start) < (hour + 1) * 60 && minutes(event.end) > hour * 60
      );

      const statusClass = events.some(event => event.status === 'approved')
        ? 'busy-approved'
        : events.length ? 'busy-pending' : '';

      return `<div class="week-cell ${statusClass}" title="${events.map(event =>
        event.status === 'approved' ? 'Reservado' : 'Indisponível'
      ).join(', ')}" data-date="${date}"></div>`;
    }).join('');
  }

  html += '</div>';
  $('calendar').innerHTML = html;

  document.querySelectorAll('.week-cell[data-date]').forEach(element => {
    element.addEventListener('click', () => openRequest(element.dataset.date));
  });
}

function validate(request) {
  if (!request.date || !request.start || !request.end) {
    return 'Preencha a data e os horários.';
  }

  if (request.date < iso(new Date())) {
    return 'Escolha uma data a partir de hoje.';
  }

  if (minutes(request.end) <= minutes(request.start)) {
    return 'O horário final deve ser posterior ao inicial.';
  }

  const insideAvailableInterval = intervalsFor(request.date).some(([start, end]) =>
    minutes(request.start) >= minutes(start) &&
    minutes(request.end) <= minutes(end)
  );

  if (!insideAvailableInterval) {
    return 'Esse horário não está dentro dos períodos disponibilizados pelo gestor.';
  }

  const conflicts = [
    ...state.requests.filter(item =>
      item.date === request.date && ['pending', 'approved'].includes(item.status)
    ),
    ...state.blocks.filter(item => item.date === request.date)
  ];

  if (conflicts.some(item =>
    overlaps(
      minutes(request.start),
      minutes(request.end),
      minutes(item.start),
      minutes(item.end)
    )
  )) {
    return 'Esse horário conflita com outra solicitação ou bloqueio. Escolha outro período.';
  }

  return '';
}

$('requestForm').onsubmit = async event => {
  event.preventDefault();

  const request = {
    date: $('rDate').value,
    start: $('rStart').value,
    end: $('rEnd').value,
    name: $('rName').value.trim(),
    email: $('rEmail').value.trim(),
    role: $('rRole').value.trim(),
    purpose: $('rPurpose').value.trim(),
    status: 'pending',
    createdAt: new Date().toISOString()
  };

  const errorMessage = validate(request);
  if (errorMessage) {
    $('formMessage').textContent = errorMessage;
    return;
  }

  const submitButton = $('requestForm').querySelector('[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = 'Enviando...';

  try {
    const requestRef = doc(collection(db, 'solicitacoes'));
    const dayRef = doc(db, 'ocupacao_dias', request.date);

    await runTransaction(db, async transaction => {
      const daySnapshot = await transaction.get(dayRef);
      const items = daySnapshot.exists() ? (daySnapshot.data().items || []) : [];

      const hasConflict = items.some(item =>
        ['pending', 'approved', 'blocked'].includes(item.status) &&
        overlaps(
          minutes(request.start),
          minutes(request.end),
          minutes(item.start),
          minutes(item.end)
        )
      );

      if (hasConflict) {
        throw new Error('Esse horário acabou de ser ocupado. Atualize a agenda e escolha outro.');
      }

      transaction.set(dayRef, {
        items: [
          {
            id: requestRef.id,
            start: request.start,
            end: request.end,
            status: 'pending'
          },
          ...items
        ]
      });

      transaction.set(requestRef, request);

      transaction.set(doc(db, 'agenda_publica', requestRef.id), {
        date: request.date,
        start: request.start,
        end: request.end,
        status: 'pending'
      });
    });

    // A solicitação já foi salva no Firebase.
    // Agora enviamos a notificação ao gestor.
    await enviarEventoEmail({
      action: 'new_request',
      requestId: requestRef.id,
      ...request
    });

    $('requestDialog').close();
    $('requestForm').reset();
    alert('Solicitação enviada! Aguarde a aprovação do gestor.');
  } catch (error) {
    $('formMessage').textContent = error.message || 'Não foi possível enviar a solicitação.';
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = 'Enviar solicitação';
  }
};

document.querySelectorAll('[data-close]').forEach(button => {
  button.addEventListener('click', () => $('requestDialog').close());
});

$('requestDialog').addEventListener('close', () => {
  $('requestForm').reset();
  $('rDate').value = selectedDate;
  $('rDate').disabled = true;
});

document.querySelectorAll('[data-view]').forEach(button => {
  button.addEventListener('click', () => {
    view = button.dataset.view;
    document.querySelectorAll('[data-view]').forEach(item => {
      item.classList.toggle('active', item === button);
    });
    render();
  });
});

$('prev').addEventListener('click', () => {
  cursor.setDate(1);
  cursor.setMonth(cursor.getMonth() - 1);
  render();
});

$('next').addEventListener('click', () => {
  cursor.setDate(1);
  cursor.setMonth(cursor.getMonth() + 1);
  render();
});

$('today').addEventListener('click', () => {
  cursor = new Date();
  selectedDate = iso(cursor);
  render();
});

async function loadInitial() {
  try {
    const [hoursSnapshot, agendaSnapshot] = await Promise.all([
      getDoc(doc(db, 'disponibilidade', 'semana')),
      getDocs(collection(db, 'agenda_publica'))
    ]);

    state.hours = hoursSnapshot.exists()
      ? hoursSnapshot.data().hours
      : defaultHours;

    const publicItems = agendaSnapshot.docs.map(document => ({
      id: document.id,
      ...document.data()
    }));

    state.requests = publicItems.filter(item => item.status !== 'blocked');
    state.blocks = publicItems.filter(item => item.status === 'blocked');
    render();
  } catch (error) {
    $('viewHint').textContent = 'Não foi possível carregar a agenda. Verifique a configuração do Firebase.';
    console.error(error);
  }
}

onSnapshot(collection(db, 'agenda_publica'), snapshot => {
  const publicItems = snapshot.docs.map(document => ({
    id: document.id,
    ...document.data()
  }));

  state.requests = publicItems.filter(item => item.status !== 'blocked');
  state.blocks = publicItems.filter(item => item.status === 'blocked');
  render();
});

onSnapshot(doc(db, 'disponibilidade', 'semana'), snapshot => {
  if (snapshot.exists()) {
    state.hours = snapshot.data().hours;
    render();
  }
});

loadInitial();
