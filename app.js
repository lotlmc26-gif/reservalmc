import { db, collection, doc, getDoc, getDocs, query, where, runTransaction, onSnapshot } from './firebase.js';

const weekdays=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
const shortDays=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const defaultHours={1:[['07:00','12:00'],['13:00','22:00']],2:[['07:00','12:00'],['13:00','22:00']],3:[['07:00','12:00'],['13:00','22:00']],4:[['07:00','12:00'],['13:00','22:00']],5:[['07:00','12:00'],['13:00','22:00']],6:[['07:00','12:00'],['13:00','22:00']]};
let state={requests:[],hours:defaultHours,blocks:[]},cursor=new Date(),view='month',selectedDate=iso(new Date());
const $=id=>document.getElementById(id);
function iso(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
function parseDate(s){const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)}
function minutes(t){const [h,m]=t.split(':').map(Number);return h*60+m}
function overlaps(a,b,c,d){return a<d&&c<b}
function intervalsFor(date){return state.hours[parseDate(date).getDay()]||[]}
function eventsFor(date){return [...state.requests.filter(r=>r.date===date&&['pending','approved'].includes(r.status)),...state.blocks.filter(b=>b.date===date).map(b=>({...b,status:'blocked'}))].sort((a,b)=>a.start.localeCompare(b.start))}
function render(){
  $('periodTitle').textContent=view==='month'?cursor.toLocaleDateString('pt-BR',{month:'long',year:'numeric'}):`Semana de ${iso(startWeek(cursor))}`;
  $('viewHint').textContent=view==='month'?'Visualização mensal':'Visualização semanal';
  view==='month'?renderMonth():renderWeek();
}
function startWeek(d){const x=new Date(d);x.setDate(x.getDate()-(x.getDay()||7)+1);return x}
function renderMonth(){
 const y=cursor.getFullYear(),m=cursor.getMonth(),first=new Date(y,m,1),offset=first.getDay(),days=new Date(y,m+1,0).getDate();
 let html='<div class="month-grid">'+shortDays.map(d=>`<div class="weekday">${d}</div>`).join('');
 for(let i=0;i<42;i++){const n=i-offset+1,d=new Date(y,m,n),date=iso(d),inside=n>0&&n<=days,ev=inside?eventsFor(date):[];
 html+=`<div class="day ${inside?'':'other'} ${date===selectedDate?'selected':''}" data-date="${date}"><div class="day-num">${d.getDate()}</div><div class="day-events">${ev.slice(0,3).map(e=>`<div class="event ${e.status==='blocked'?'pending':e.status}">${e.start} ${e.status==='blocked'?'Bloqueado':e.status==='pending'?'Pendente':'Reservado'}</div>`).join('')}${ev.length>3?`<small>+${ev.length-3} mais</small>`:''}</div></div>`;
 if(i>=offset+days-1&&i>=34)break;
 }
 html+='</div>'; $('calendar').innerHTML=html;
 document.querySelectorAll('.day[data-date]').forEach(el=>el.onclick=()=>{selectedDate=el.dataset.date;openRequest(selectedDate)});
}
function renderWeek(){
 const start=startWeek(cursor),dates=Array.from({length:6},(_,i)=>{const d=new Date(start);d.setDate(d.getDate()+i);return d});
 let html='<div class="week-grid"><div class="week-head">Hora</div>'+dates.map(d=>`<div class="week-head">${shortDays[d.getDay()]}<br>${d.getDate()}/${d.getMonth()+1}</div>`).join('');
 for(let h=7;h<22;h++){html+=`<div class="time-label">${String(h).padStart(2,'0')}:00</div>`+dates.map(d=>{const date=iso(d),ev=eventsFor(date).filter(e=>minutes(e.start)<(h+1)*60&&minutes(e.end)>h*60);return `<div class="week-cell ${ev.some(e=>e.status==='approved')?'busy-approved':ev.length?'busy-pending':''}" title="${ev.map(e=>e.status==='approved'?'Reservado':'Indisponível').join(', ')}" data-date="${date}"></div>`}).join('')}
 html+='</div>'; $('calendar').innerHTML=html;document.querySelectorAll('.week-cell').forEach(el=>el.onclick=()=>openRequest(el.dataset.date));
}
function openRequest(date){$('rDate').value=date;$('formMessage').textContent='';$('requestDialog').showModal()}
$('newRequest').onclick=()=>openRequest(selectedDate);
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$('requestDialog').close());
function validate(r){
 if(!r.date||!r.start||!r.end)return'Preencha a data e os horários.';
 if(r.date<iso(new Date()))return'Escolha uma data a partir de hoje.';
 if(minutes(r.end)<=minutes(r.start))return'O horário final deve ser posterior ao inicial.';
 if(!intervalsFor(r.date).some(([a,b])=>minutes(r.start)>=minutes(a)&&minutes(r.end)<=minutes(b)))return'Esse horário não está dentro dos períodos disponibilizados pelo gestor.';
 const conflicts=[...state.requests.filter(x=>x.date===r.date&&['pending','approved'].includes(x.status)),...state.blocks.filter(x=>x.date===r.date)];
 if(conflicts.some(x=>overlaps(minutes(r.start),minutes(r.end),minutes(x.start),minutes(x.end))))return'Esse horário conflita com outra solicitação ou bloqueio. Escolha outro período.';
 return'';
}
$('requestForm').onsubmit=async e=>{
 e.preventDefault();
 const r={date:$('rDate').value,start:$('rStart').value,end:$('rEnd').value,name:$('rName').value.trim(),email:$('rEmail').value.trim(),role:$('rRole').value.trim(),purpose:$('rPurpose').value.trim(),status:'pending',createdAt:new Date().toISOString()};
 const err=validate(r);if(err){$('formMessage').textContent=err;return}
 const btn=$('requestForm').querySelector('[type=submit]');btn.disabled=true;btn.textContent='Enviando...';
 try{
   const reqRef=doc(collection(db,'solicitacoes')), dayRef=doc(db,'ocupacao_dias',r.date);
   await runTransaction(db,async tx=>{
     const snap=await tx.get(dayRef),items=snap.exists()?(snap.data().items||[]):[];
     if(items.some(x=>['pending','approved','blocked'].includes(x.status)&&overlaps(minutes(r.start),minutes(r.end),minutes(x.start),minutes(x.end))))throw new Error('Esse horário acabou de ser ocupado. Atualize a agenda e escolha outro.');
     tx.set(dayRef,{items:[{id:reqRef.id,start:r.start,end:r.end,status:'pending'},...items]});
     tx.set(reqRef,r);
     tx.set(doc(db,'agenda_publica',reqRef.id),{date:r.date,start:r.start,end:r.end,status:'pending'});
   });
   $('requestDialog').close();$('requestForm').reset();alert('Solicitação enviada! Aguarde a aprovação do gestor.');
 }catch(error){$('formMessage').textContent=error.message||'Não foi possível enviar a solicitação.'}
 finally{btn.disabled=false;btn.textContent='Enviar solicitação'}
};
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('active',x===b));render()});
$('prev').onclick=()=>{cursor.setDate(1);cursor.setMonth(cursor.getMonth()-(view==='month'?1:1));render()};
$('next').onclick=()=>{cursor.setDate(1);cursor.setMonth(cursor.getMonth()+1);render()};
$('today').onclick=()=>{cursor=new Date();selectedDate=iso(cursor);render()};

async function loadInitial(){
 try{
  const [hoursSnap,agendaSnap]=await Promise.all([
   getDoc(doc(db,'disponibilidade','semana')),getDocs(collection(db,'agenda_publica'))
  ]);
  state.hours=hoursSnap.exists()?hoursSnap.data().hours:defaultHours;
  const publicItems=agendaSnap.docs.map(d=>({id:d.id,...d.data()}));
  state.requests=publicItems.filter(x=>x.status!=='blocked');
  state.blocks=publicItems.filter(x=>x.status==='blocked');
  render();
 }catch(e){$('viewHint').textContent='Não foi possível carregar a agenda. Verifique a configuração do Firebase.';console.error(e)}
}
onSnapshot(collection(db,'agenda_publica'),snap=>{
 const publicItems=snap.docs.map(d=>({id:d.id,...d.data()}));
 state.requests=publicItems.filter(x=>x.status!=='blocked');
 state.blocks=publicItems.filter(x=>x.status==='blocked');
 render();
});
onSnapshot(doc(db,'disponibilidade','semana'),snap=>{if(snap.exists())state.hours=snap.data().hours;render()});
loadInitial();
