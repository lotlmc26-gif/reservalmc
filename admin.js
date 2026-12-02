
import {
  db, auth, collection, doc, getDoc, getDocs, setDoc, deleteDoc,
  runTransaction, signInWithEmailAndPassword, signOut, onAuthStateChanged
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

const days = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

const defaultHours = {
  1: [['07:00', '12:00'], ['13:00', '22:00']],
  2: [['07:00', '12:00'], ['13:00', '22:00']],
  3: [['07:00', '12:00'], ['13:00', '22:00']],
  4: [['07:00', '12:00'], ['13:00', '22:00']],
  5: [['07:00', '12:00'], ['13:00', '22:00']],
  6: [['07:00', '12:00'], ['13:00', '22:00']]
};

const ADMIN_EMAIL = 'lotlmc26@gmail.com';
const $ = id => document.getElementById(id);

let state = { requests: [], hours: defaultHours, blocks: [] };
let logged = false;

function mins(t) {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

function overlaps(a, b, c, d) {
  return a < d && c < b;
}

function esc(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);
}

function label(s) {
  return {
    pending: 'Pendente',
    approved: 'Aprovada',
    rejected: 'Rejeitada',
    cancelled: 'Cancelada'
  }[s] || s;
}

async function login() {
  const email = $('adminEmail').value.trim().toLowerCase();
  const password = $('adminPassword').value;

  if (!email || !password) {
    $('loginMessage').textContent = 'Informe e-mail e senha.';
    return;
  }

  if (email !== ADMIN_EMAIL) {
    $('loginMessage').textContent = 'Este e-mail não está autorizado a administrar o sistema.';
    return;
  }

  $('loginButton').disabled = true;
  $('loginMessage').textContent = 'Verificando acesso...';

  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);

    if ((credential.user.email || '').toLowerCase() !== ADMIN_EMAIL) {
      await signOut(auth);
      throw new Error('Conta sem permissão administrativa.');
    }

    await showAdmin();
  } catch (e) {
    $('loginMessage').textContent = authError(e);
  } finally {
    $('loginButton').disabled = false;
  }
}

function authError(e) {
  const code = e?.code || '';

  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(code)) {
    return 'E-mail ou senha incorretos.';
  }

  if (code === 'auth/too-many-requests') {
    return 'Muitas tentativas. Aguarde um pouco e tente novamente.';
  }

  if (code === 'auth/network-request-failed') {
    return 'Falha de conexão. Verifique sua internet.';
  }

  return 'Não foi possível entrar: ' + (e.message || code);
}

async function showAdmin() {
  if (!auth.currentUser || ((auth.currentUser.email || '').toLowerCase() !== ADMIN_EMAIL)) {
    await signOut(auth);
    return;
  }

  logged = true;
  $('loginPanel').classList.add('hidden');
  $('adminContent').classList.remove('hidden');
  $('loginMessage').textContent = '';

  try {
    await loadData();
  } catch (e) {
    $('loginMessage').textContent = 'Erro ao carregar dados: ' + e.message;
    console.error(e);
  }
}

$('loginButton').onclick = login;

$('adminPassword').addEventListener('keydown', e => {
  if (e.key === 'Enter') login();
});

$('adminEmail').addEventListener('keydown', e => {
  if (e.key === 'Enter') login();
});

$('logoutButton').onclick = async () => {
  logged = false;
  await signOut(auth);
  $('adminContent').classList.add('hidden');
  $('loginPanel').classList.remove('hidden');
  $('adminPassword').value = '';
};

onAuthStateChanged(auth, async user => {
  if (user && (user.email || '').toLowerCase() === ADMIN_EMAIL) {
    await showAdmin();
  } else {
    if (user) await signOut(auth);
    logged = false;
    $('adminContent').classList.add('hidden');
    $('loginPanel').classList.remove('hidden');
  }
});

async function loadData() {
  const [req, blocks, hours] = await Promise.all([
    getDocs(collection(db, 'solicitacoes')),
    getDocs(collection(db, 'bloqueios')),
    getDoc(doc(db, 'disponibilidade', 'semana'))
  ]);

  state.requests = req.docs.map(d => ({ id: d.id, ...d.data() }));
  state.blocks = blocks.docs.map(d => ({ id: d.id, ...d.data() }));
  state.hours = hours.exists() ? hours.data().hours : defaultHours;

  renderRequests();
  renderHours();
  renderBlocks();
}

function renderRequests() {
  const filter = $('statusFilter').value;

  const list = state.requests
    .filter(r => filter === 'all' || r.status === filter)
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

  $('requestList').innerHTML = list.length
    ? list.map(r => `
      <article class="request-row">
        <div>
          <h3>${esc(r.name)} <span class="status ${r.status}">${label(r.status)}</span></h3>
          <p><b>${r.date}</b> · ${r.start}–${r.end} · ${esc(r.email)}</p>
          <p>${esc(r.role || 'Sem vínculo informado')} · ${esc(r.purpose)}</p>
          ${r.status === 'rejected' && r.rejectionReason
            ? `<p><b>Motivo da rejeição:</b> ${esc(r.rejectionReason)}</p>`
            : ''}
        </div>
        <div class="row-actions">
          ${r.status === 'pending'
            ? `<button class="small-btn approve" data-action="approved" data-id="${r.id}">Aprovar</button>
               <button class="small-btn reject" data-action="rejected" data-id="${r.id}">Rejeitar</button>`
            : ''}
          ${r.status === 'approved'
            ? `<button class="small-btn reject" data-action="cancelled" data-id="${r.id}">Cancelar</button>`
            : ''}
        </div>
      </article>
    `).join('')
    : '<div class="empty">Nenhuma solicitação encontrada.</div>';

  document.querySelectorAll('[data-action]').forEach(button => {
    button.onclick = () => changeStatus(button.dataset.id, button.dataset.action);
  });
}

async function changeStatus(id, status) {
  const r = state.requests.find(x => x.id === id);
  if (!r) return;

  let reason = '';

  if (status === 'rejected') {
    reason = prompt('Informe o motivo da rejeição:');

    if (reason === null) return;

    reason = reason.trim();

    if (!reason) {
      alert('É necessário informar o motivo da rejeição.');
      return;
    }
  }

  try {
    await runTransaction(db, async tx => {
      const dayRef = doc(db, 'ocupacao_dias', r.date);
      const reqRef = doc(db, 'solicitacoes', id);

      const [daySnap, reqSnap] = await Promise.all([
        tx.get(dayRef),
        tx.get(reqRef)
      ]);

      if (!reqSnap.exists()) {
        throw new Error('Solicitação não encontrada.');
      }

      const currentStatus = reqSnap.data().status;

      if (
        (status === 'cancelled' && currentStatus !== 'approved') ||
        (status !== 'cancelled' && currentStatus !== 'pending')
      ) {
        throw new Error('Esta solicitação já foi analisada ou não pode ser alterada.');
      }

      let items = daySnap.exists()
        ? (daySnap.data().items || [])
        : [];

      if (
        status === 'approved' &&
        items.some(x =>
          x.id !== id &&
          ['approved', 'blocked'].includes(x.status) &&
          overlaps(
            mins(r.start),
            mins(r.end),
            mins(x.start),
            mins(x.end)
          )
        )
      ) {
        throw new Error('Conflito com outra reserva aprovada ou bloqueio.');
      }

      items = items.filter(x => x.id !== id);

      if (['pending', 'approved'].includes(status)) {
        items.push({
          id,
          start: r.start,
          end: r.end,
          status
        });
      }

      tx.set(dayRef, { items });

      const updateData = {
        status,
        decisionAt: new Date().toISOString()
      };

      if (status === 'rejected') {
        updateData.rejectionReason = reason;
      }

      tx.update(reqRef, updateData);

      tx.set(doc(db, 'agenda_publica', id), {
        date: r.date,
        start: r.start,
        end: r.end,
        status
      });
    });

    // O e-mail só é solicitado depois que a transação foi concluída.
    if (status === 'approved' || status === 'rejected') {
      await enviarEventoEmail({
        action: 'decision',
        requestId: id,
        name: r.name,
        email: r.email,
        role: r.role || '',
        date: r.date,
        start: r.start,
        end: r.end,
        purpose: r.purpose,
        status,
        reason
      });
    }

    await loadData();

  } catch (e) {
    alert(e.message);
  }
}

function renderHours() {
  $('hoursEditor').innerHTML = days.map((d, i) => {
    const ranges = state.hours[i] || [];

    return `
      <div class="hours-row">
        <strong>${d}</strong>
        <div class="intervals">
          ${ranges.map((r, j) => `
            <span class="interval">
              ${r[0]}–${r[1]}
              <button title="Remover intervalo" data-day="${i}" data-index="${j}">×</button>
            </span>
          `).join('') || '<small class="muted">Sem disponibilidade</small>'}
        </div>
        <div class="hours-add">
          <input type="time" id="start${i}" value="07:00">
          <input type="time" id="end${i}" value="22:00">
          <button data-add="${i}">＋ Adicionar</button>
        </div>
      </div>
    `;
  }).join('');

  document.querySelectorAll('[data-add]').forEach(button => {
    button.onclick = () => {
      const i = button.dataset.add;
      const a = $('start' + i).value;
      const z = $('end' + i).value;
      const arr = state.hours[i] || [];

      if (!a || !z || mins(z) <= mins(a)) {
        alert('Informe um intervalo válido.');
        return;
      }

      if (arr.some(x => mins(a) < mins(x[1]) && mins(x[0]) < mins(z))) {
        alert('Os intervalos não podem se sobrepor.');
        return;
      }

      arr.push([a, z]);
      arr.sort((x, y) => x[0].localeCompare(y[0]));
      state.hours[i] = arr;
      renderHours();
    };
  });

  document.querySelectorAll('[data-index]').forEach(button => {
    button.onclick = () => {
      state.hours[button.dataset.day].splice(Number(button.dataset.index), 1);
      renderHours();
    };
  });
}

$('saveHours').onclick = async () => {
  try {
    await setDoc(doc(db, 'disponibilidade', 'semana'), { hours: state.hours });
    alert('Horários salvos no Firebase.');
  } catch (e) {
    alert('Erro ao salvar: ' + e.message);
  }
};

function renderBlocks() {
  $('blockList').innerHTML = state.blocks.length
    ? state.blocks.map(b => `
      <div class="block-row">
        <div>
          <b>${b.date} · ${b.start}–${b.end}</b>
          <p>${esc(b.reason)}</p>
        </div>
        <button class="small-btn remove" data-remove="${b.id}">Remover</button>
      </div>
    `).join('')
    : '<div class="empty">Nenhum bloqueio cadastrado.</div>';

  document.querySelectorAll('[data-remove]').forEach(button => {
    button.onclick = () => removeBlock(button.dataset.remove);
  });
}

async function removeBlock(id) {
  const b = state.blocks.find(x => x.id === id);
  if (!b) return;

  try {
    await runTransaction(db, async tx => {
      const dayRef = doc(db, 'ocupacao_dias', b.date);
      const snap = await tx.get(dayRef);

      if (snap.exists()) {
        tx.set(dayRef, {
          items: (snap.data().items || []).filter(x => x.id !== 'block_' + id)
        });
      }

      tx.delete(doc(db, 'bloqueios', id));
      tx.delete(doc(db, 'agenda_publica', 'block_' + id));
    });

    await loadData();
  } catch (e) {
    alert(e.message);
  }
}

$('blockForm').onsubmit = async e => {
  e.preventDefault();

  const b = {
    date: $('bDate').value,
    start: $('bStart').value,
    end: $('bEnd').value,
    reason: $('bReason').value.trim()
  };

  if (mins(b.end) <= mins(b.start)) {
    alert('O horário final deve ser posterior ao inicial.');
    return;
  }

  try {
    const id = crypto.randomUUID();
    const dayRef = doc(db, 'ocupacao_dias', b.date);
    const blockRef = doc(db, 'bloqueios', id);

    await runTransaction(db, async tx => {
      const snap = await tx.get(dayRef);
      const items = snap.exists() ? (snap.data().items || []) : [];

      if (items.some(x =>
        ['pending', 'approved', 'blocked'].includes(x.status) &&
        overlaps(
          mins(b.start),
          mins(b.end),
          mins(x.start),
          mins(x.end)
        )
      )) {
        throw new Error('Já existe solicitação, reserva ou bloqueio nesse intervalo.');
      }

      tx.set(dayRef, {
        items: [
          ...items,
          {
            id: 'block_' + id,
            start: b.start,
            end: b.end,
            status: 'blocked'
          }
        ]
      });

      tx.set(blockRef, b);

      tx.set(doc(db, 'agenda_publica', 'block_' + id), {
        date: b.date,
        start: b.start,
        end: b.end,
        status: 'blocked'
      });
    });

    e.target.reset();
    await loadData();

  } catch (err) {
    alert(err.message);
  }
};

document.querySelectorAll('[data-tab]').forEach(button => {
  button.onclick = () => {
    document.querySelectorAll('[data-tab]').forEach(item => {
      item.classList.toggle('active', item === button);
    });

    ['requests', 'availability', 'blocks'].forEach(tab => {
      $(tab + 'Panel').classList.toggle('hidden', tab !== button.dataset.tab);
    });
  };
});

$('statusFilter').onchange = renderRequests;
