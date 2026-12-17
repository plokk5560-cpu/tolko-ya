'use strict';

const STATUS_LABELS={new:'Новая',confirmed:'Подтверждена',done:'Завершена',cancelled:'Отменена'};
const TEST_LABELS={personality:'Тип личности',anxiety:'Уровень тревожности',match:'Подбор специалиста'};
const ROLE_LABELS={user:'Пользователь',admin:'Администратор'};

const loginView=document.querySelector('#loginView');
const loginForm=document.querySelector('#loginForm');
const loginError=document.querySelector('#loginError');
const appView=document.querySelector('#appView');
const view=document.querySelector('#view');
const modal=document.querySelector('#modal');
const modalBox=modal.querySelector('.modal-box');
const modalBody=document.querySelector('#modalBody');
const toast=document.querySelector('#toast');
const newBadge=document.querySelector('#newBadge');

let currentUser=null;
let currentView='';
let routeToken=0;
// Данные открытого раздела: по ним работают поиск и фильтры без повторных запросов.
const state={appointments:[],specialists:[],users:[],tests:[],filters:{status:'',specialist_id:'',q:'',test:''}};

// ---------- Помощники ----------

async function api(url,{method='GET',body}={}){
  const options={method};
  if(body instanceof FormData)options.body=body;
  else if(body){options.headers={'Content-Type':'application/json'};options.body=JSON.stringify(body)}
  let response;
  try{response=await fetch(url,options)}catch{throw new Error('Сервер недоступен')}
  const data=await response.json().catch(()=>({}));
  if(response.status===401){currentUser=null;showLogin()}
  if(!response.ok)throw new Error(data.error||'Ошибка запроса');
  return data;
}
function esc(value){return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))}
function formatDate(date){return date?date.split('-').reverse().join('.'):''}
// created_at из SQLite хранится в UTC: «2026-10-20 14:05:00».
function formatDateTime(value){return new Date(value.replace(' ','T')+'Z').toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})}
function options(labels,selected){return Object.entries(labels).map(([value,label])=>`<option value="${value}"${value===selected?' selected':''}>${label}</option>`).join('')}
function notify(text){toast.textContent=text;toast.classList.add('show');window.clearTimeout(notify.timer);notify.timer=window.setTimeout(()=>toast.classList.remove('show'),3200)}
function openModal(html,{wide=false}={}){modalBody.innerHTML=html;modalBox.classList.toggle('wide',wide);modal.classList.remove('hidden');document.body.classList.add('modal-open')}
function closeModal(){modal.classList.add('hidden');document.body.classList.remove('modal-open')}
function pageHead(kicker,title,extra=''){return `<div class="page-head"><div><span class="kicker">${kicker}</span><h1>${title}</h1></div>${extra}</div>`}
function updateBadge(count){newBadge.textContent=count;newBadge.classList.toggle('hidden',!count)}
function refreshBadge(){api('/api/admin/stats').then(stats=>updateBadge(stats.appointments.new)).catch(()=>{})}

// ---------- Вход и навигация ----------

function showLogin(message=''){appView.classList.add('hidden');loginView.classList.remove('hidden');loginError.textContent=message;closeModal()}
function showApp(){loginView.classList.add('hidden');appView.classList.remove('hidden');document.querySelector('#adminName').textContent=currentUser.name;currentView='';route();refreshBadge()}

loginForm.addEventListener('submit',async event=>{
  event.preventDefault();const button=loginForm.querySelector('button');button.disabled=true;loginError.textContent='';
  try{
    const {user}=await api('/api/auth/login',{method:'POST',body:Object.fromEntries(new FormData(loginForm))});
    currentUser=user;
    if(user.role==='admin'){loginForm.reset();showApp()}
    else loginError.textContent='У этого аккаунта нет прав администратора';
  }catch(error){loginError.textContent=error.message}
  finally{button.disabled=false}
});
document.querySelector('#logoutBtn').addEventListener('click',async()=>{try{await api('/api/auth/logout',{method:'POST'})}catch{}currentUser=null;showLogin()});

const views={overview:renderOverview,appointments:renderAppointments,specialists:renderSpecialists,users:renderUsers,tests:renderTests};

async function route(){
  const name=location.hash.slice(1);const viewName=views[name]?name:'overview';
  document.querySelectorAll('.admin-nav a').forEach(link=>link.classList.toggle('active',link.dataset.view===viewName));
  if(viewName!==currentView){view.innerHTML='<p class="empty">Загрузка…</p>';currentView=viewName;window.scrollTo(0,0)}
  const token=++routeToken;
  try{const html=await views[viewName]();if(token===routeToken)view.innerHTML=html}
  catch(error){if(token===routeToken)view.innerHTML=`<p class="empty">${esc(error.message)}</p>`}
}
window.addEventListener('hashchange',()=>{if(currentUser?.role==='admin')route()});

// ---------- Обзор ----------

function statTile(value,label,href,accent=false,status=''){return `<a class="stat${accent?' accent':''}" href="${href}"${status?` data-status="${status}"`:''}><b>${value}</b><span>${label}</span></a>`}

async function renderOverview(){
  const stats=await api('/api/admin/stats');
  state.appointments=stats.latest;updateBadge(stats.appointments.new);
  return `${pageHead('ПАНЕЛЬ УПРАВЛЕНИЯ',`Здравствуйте,<br><em>${esc(currentUser.name)}</em>`)}
    <div class="stats">
      ${statTile(stats.appointments.new,'новых заявок','#appointments',true,'new')}
      ${statTile(stats.appointments.today,'приёмов сегодня','#appointments')}
      ${statTile(stats.appointments.upcoming,'подтверждено впереди','#appointments',false,'confirmed')}
      ${statTile(stats.appointments.total,'заявок всего','#appointments',false,'all')}
      ${statTile(stats.users,'пользователей','#users')}
      ${statTile(stats.specialists,'специалистов на сайте','#specialists')}
      ${statTile(stats.testResults,'пройдено тестов','#tests')}
    </div>
    <div class="section-title"><h2>Новые заявки</h2><a href="#appointments" data-status="new">Все новые →</a></div>
    <div class="panel">${stats.latest.length?appointmentsTable(stats.latest):'<p class="empty">Новых заявок нет — всё обработано ✦</p>'}</div>`;
}

// ---------- Заявки ----------

function filteredAppointments(){
  const query=state.filters.q.trim().toLowerCase();
  return query?state.appointments.filter(item=>`${item.name} ${item.contact} ${item.user_email||''}`.toLowerCase().includes(query)):state.appointments;
}

function appointmentsTable(list){
  if(!list.length)return '<p class="empty">Заявок не найдено</p>';
  return `<div class="table-wrap"><table class="table"><thead><tr><th>Приём</th><th>Клиент</th><th>Специалист</th><th>Статус</th><th>Комментарий</th><th>Создана</th><th></th></tr></thead><tbody>${list.map(item=>`
    <tr>
      <td data-label="Приём" class="nowrap"><div><b>${formatDate(item.date)}</b><small>${esc(item.time)}</small></div></td>
      <td data-label="Клиент"><div>${esc(item.name)}<small>${esc(item.contact)}</small>${item.user_email?`<small>аккаунт: ${esc(item.user_email)}</small>`:''}</div></td>
      <td data-label="Специалист"><div>${esc(item.specialist_name)}<small>${esc(item.format)}</small></div></td>
      <td data-label="Статус"><select class="status-select status-${item.status}" data-action="set-status" data-id="${item.id}" aria-label="Статус заявки">${options(STATUS_LABELS,item.status)}</select></td>
      <td data-label="Комментарий"><div class="note">${item.admin_note?esc(item.admin_note):'<span class="muted">—</span>'}</div></td>
      <td data-label="Создана" class="nowrap"><span>${formatDateTime(item.created_at)}</span></td>
      <td class="cell-actions"><div class="row-actions"><button class="icon-btn" data-action="edit-note" data-id="${item.id}">Комментарий</button><button class="icon-btn danger" data-action="delete-appointment" data-id="${item.id}">Удалить</button></div></td>
    </tr>`).join('')}</tbody></table></div>`;
}

async function renderAppointments(){
  const params=new URLSearchParams();
  if(state.filters.status)params.set('status',state.filters.status);
  if(state.filters.specialist_id)params.set('specialist_id',state.filters.specialist_id);
  const [{appointments},{specialists}]=await Promise.all([api(`/api/admin/appointments?${params}`),api('/api/admin/specialists')]);
  state.appointments=appointments;state.specialists=specialists;
  return `${pageHead('ЗАЯВКИ','Записи на<br><em>консультации</em>')}
    <div class="toolbar">
      <select data-filter="status" aria-label="Статус"><option value="">Все статусы</option>${options(STATUS_LABELS,state.filters.status)}</select>
      <select data-filter="specialist_id" aria-label="Специалист"><option value="">Все специалисты</option>${specialists.map(person=>`<option value="${person.id}"${String(person.id)===state.filters.specialist_id?' selected':''}>${esc(person.name)}</option>`).join('')}</select>
      <input type="search" data-filter="q" placeholder="Поиск по имени или контакту" value="${esc(state.filters.q)}">
    </div>
    <div class="panel" id="appointmentsPanel">${appointmentsTable(filteredAppointments())}</div>`;
}

async function setStatus(select){
  try{await api(`/api/admin/appointments/${select.dataset.id}`,{method:'PATCH',body:{status:select.value}});notify(`Статус: ${STATUS_LABELS[select.value]}`);refreshBadge()}
  catch(error){notify(error.message)}
  route();
}

function editNote(id){
  const item=state.appointments.find(entry=>entry.id===id);if(!item)return;
  openModal(`<span class="kicker">ЗАЯВКА № ${item.id}</span><h2>Комментарий</h2><p>${esc(item.name)} · ${formatDate(item.date)}, ${esc(item.time)} · ${esc(item.specialist_name)}</p>
    <form id="noteForm" data-id="${item.id}"><label>Заметка для команды (клиент её не видит)<textarea name="admin_note" rows="5" maxlength="1000">${esc(item.admin_note)}</textarea></label><button class="dark-btn" type="submit">Сохранить <span>→</span></button><p class="form-error"></p></form>`);
  modalBody.querySelector('textarea').focus();
}

async function deleteAppointment(id){
  const item=state.appointments.find(entry=>entry.id===id);
  if(!confirm(`Удалить заявку${item?` «${item.name}»`:''} безвозвратно?`))return;
  try{await api(`/api/admin/appointments/${id}`,{method:'DELETE'});notify('Заявка удалена');refreshBadge();route()}catch(error){notify(error.message)}
}

// ---------- Специалисты ----------

function specialistCard(person){
  return `<article class="spec-card${person.is_active?'':' inactive'}">
    ${person.photo?`<img src="${esc(person.photo)}" alt="" loading="lazy">`:'<div class="photo-empty">✦</div>'}
    <div class="spec-meta"><span>${person.age?`${person.age} лет · `:''}стаж ${esc(person.experience)||'—'}</span><span class="chip">${person.is_active?'На сайте':'Скрыт'}</span></div>
    <h3>${esc(person.name)}</h3>
    <p><strong>${esc(person.focus)}</strong></p>
    <div class="tags">${person.tags.map(tag=>`<span>${esc(tag)}</span>`).join('')}</div>
    <div class="spec-actions"><button class="icon-btn" data-action="edit-specialist" data-id="${person.id}">Изменить</button><button class="icon-btn" data-action="toggle-specialist" data-id="${person.id}">${person.is_active?'Скрыть с сайта':'Показать на сайте'}</button><button class="icon-btn danger" data-action="delete-specialist" data-id="${person.id}">Удалить</button></div>
  </article>`;
}

async function renderSpecialists(){
  const {specialists}=await api('/api/admin/specialists');state.specialists=specialists;
  return `${pageHead('КОМАНДА','Специалисты<br><em>на сайте</em>','<button class="dark-btn" data-action="new-specialist">Добавить специалиста <span>+</span></button>')}
    ${specialists.length?`<div class="spec-grid">${specialists.map(specialistCard).join('')}</div>`:'<div class="panel"><p class="empty">Специалистов пока нет</p></div>'}`;
}

function openSpecialistForm(person={tags:[],is_active:true,sort_order:(state.specialists.length+1)}){
  openModal(`<span class="kicker">${person.id?'РЕДАКТИРОВАНИЕ':'НОВЫЙ СПЕЦИАЛИСТ'}</span><h2>${person.id?esc(person.name):'Добавить специалиста'}</h2>
    <form id="specialistForm" data-id="${person.id||''}">
      <label>Имя и фамилия<input name="name" required maxlength="80" value="${esc(person.name)}"></label>
      <div class="grid-2"><label>Возраст<input name="age" type="number" min="18" max="100" value="${esc(person.age)}"></label><label>Стаж в психологии<input name="experience" maxlength="40" placeholder="например, 5 лет" value="${esc(person.experience)}"></label></div>
      <label>С чем работает<input name="focus" required maxlength="200" value="${esc(person.focus)}"></label>
      <label>Методы<input name="methods" maxlength="300" value="${esc(person.methods)}"></label>
      <label>О специалисте<textarea name="about" rows="4" maxlength="1000">${esc(person.about)}</textarea></label>
      <label>Теги через запятую<input name="tags" maxlength="250" placeholder="тревога, отношения" value="${esc(person.tags.join(', '))}"></label>
      <small class="hint">Фильтры на сайте: тревога, отношения, самооценка</small>
      <div class="grid-2"><label>Порядок показа<input name="sort_order" type="number" min="0" max="9999" value="${esc(person.sort_order)}"></label><label class="check"><input type="checkbox" name="is_active" value="1"${person.is_active?' checked':''}> Показывать на сайте</label></div>
      <label>Фото — JPG, PNG или WebP до 5 МБ<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label>
      <div class="photo-row"><img class="photo-preview${person.photo?'':' hidden'}" src="${esc(person.photo)}" alt=""></div>
      <button class="dark-btn" type="submit">${person.id?'Сохранить изменения':'Добавить'} <span>→</span></button>
      <p class="form-error"></p>
    </form>`,{wide:true});
}

async function toggleSpecialist(id){
  const person=state.specialists.find(entry=>entry.id===id);if(!person)return;
  try{await api(`/api/admin/specialists/${id}`,{method:'PATCH',body:{is_active:!person.is_active}});notify(person.is_active?`${person.name} скрыт(а) с сайта`:`${person.name} снова на сайте`);route()}catch(error){notify(error.message)}
}

async function deleteSpecialist(id){
  const person=state.specialists.find(entry=>entry.id===id);if(!person)return;
  if(!confirm(`Удалить «${person.name}»? Заявки к специалисту сохранятся. Если нужно временно убрать с сайта — используйте «Скрыть».`))return;
  try{await api(`/api/admin/specialists/${id}`,{method:'DELETE'});notify('Специалист удалён');route()}catch(error){notify(error.message)}
}

// ---------- Пользователи ----------

async function renderUsers(){
  const {users}=await api('/api/admin/users');state.users=users;
  return `${pageHead('АККАУНТЫ','Пользователи<br><em>сайта</em>')}
    <div class="panel">${users.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Имя</th><th>E-mail</th><th>Роль</th><th>Заявок</th><th>Регистрация</th></tr></thead><tbody>${users.map(user=>`
      <tr>
        <td data-label="Имя"><span>${esc(user.name)}${user.id===currentUser.id?' <span class="muted">(вы)</span>':''}</span></td>
        <td data-label="E-mail"><span>${esc(user.email)}</span></td>
        <td data-label="Роль"><select class="role-select role-${user.role}" data-action="set-role" data-id="${user.id}" data-current="${user.role}" aria-label="Роль"${user.id===currentUser.id?' disabled title="Свою роль изменить нельзя"':''}>${options(ROLE_LABELS,user.role)}</select></td>
        <td data-label="Заявок"><span>${user.appointments}</span></td>
        <td data-label="Регистрация" class="nowrap"><span>${formatDateTime(user.created_at)}</span></td>
      </tr>`).join('')}</tbody></table></div>`:'<p class="empty">Пока никто не зарегистрировался</p>'}</div>`;
}

async function setRole(select){
  const user=state.users.find(entry=>entry.id===Number(select.dataset.id));
  if(select.value==='admin'&&!confirm(`Выдать права администратора пользователю ${user?user.email:''}? Он получит доступ ко всем заявкам и данным.`)){select.value=select.dataset.current;return}
  try{await api(`/api/admin/users/${select.dataset.id}`,{method:'PATCH',body:{role:select.value}});notify('Роль обновлена')}catch(error){notify(error.message)}
  route();
}

// ---------- Результаты тестов ----------

function testsTable(){
  const list=state.filters.test?state.tests.filter(item=>item.test_key===state.filters.test):state.tests;
  if(!list.length)return '<p class="empty">Результатов пока нет</p>';
  return `<div class="table-wrap"><table class="table"><thead><tr><th>Дата</th><th>Тест</th><th>Пользователь</th><th>Результат</th></tr></thead><tbody>${list.map(item=>`
    <tr>
      <td data-label="Дата" class="nowrap"><span>${formatDateTime(item.created_at)}</span></td>
      <td data-label="Тест"><span class="chip">${esc(TEST_LABELS[item.test_key]||item.test_key)}</span></td>
      <td data-label="Пользователь"><div>${item.user_email?`${esc(item.user_name)}<small>${esc(item.user_email)}</small>`:'<span class="muted">Гость</span>'}</div></td>
      <td data-label="Результат"><div class="note">${esc(item.result)}</div></td>
    </tr>`).join('')}</tbody></table></div>`;
}

async function renderTests(){
  const {results}=await api('/api/admin/test-results');state.tests=results;
  return `${pageHead('САМОПРОВЕРКА','Результаты<br><em>тестов</em>')}
    <div class="toolbar"><select data-filter="test" aria-label="Тест"><option value="">Все тесты</option>${options(TEST_LABELS,state.filters.test)}</select></div>
    <div class="panel" id="testsPanel">${testsTable()}</div>`;
}

// ---------- События ----------

document.addEventListener('click',event=>{
  const statusLink=event.target.closest('[data-status]');
  if(statusLink){state.filters.status=statusLink.dataset.status==='all'?'':statusLink.dataset.status;state.filters.specialist_id='';state.filters.q='';if(location.hash==='#appointments')route();return}
  const button=event.target.closest('button[data-action]');if(!button)return;
  const id=Number(button.dataset.id);
  switch(button.dataset.action){
    case 'edit-note':editNote(id);break;
    case 'delete-appointment':deleteAppointment(id);break;
    case 'new-specialist':openSpecialistForm();break;
    case 'edit-specialist':openSpecialistForm(state.specialists.find(entry=>entry.id===id));break;
    case 'toggle-specialist':toggleSpecialist(id);break;
    case 'delete-specialist':deleteSpecialist(id);break;
  }
});

document.addEventListener('change',event=>{
  const target=event.target;
  if(target.dataset.action==='set-status')setStatus(target);
  else if(target.dataset.action==='set-role')setRole(target);
  else if(target.dataset.filter==='test'){state.filters.test=target.value;document.querySelector('#testsPanel').innerHTML=testsTable()}
  else if(target.dataset.filter&&target.dataset.filter!=='q'){state.filters[target.dataset.filter]=target.value;route()}
  else if(target.name==='photo'&&target.files[0]){const preview=modalBody.querySelector('.photo-preview');preview.src=URL.createObjectURL(target.files[0]);preview.classList.remove('hidden')}
});

document.addEventListener('input',event=>{
  if(event.target.dataset.filter!=='q')return;
  state.filters.q=event.target.value;document.querySelector('#appointmentsPanel').innerHTML=appointmentsTable(filteredAppointments());
});

modalBody.addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.target;const button=form.querySelector('button[type="submit"]');const error=form.querySelector('.form-error');
  button.disabled=true;error.textContent='';
  try{
    if(form.id==='noteForm'){
      await api(`/api/admin/appointments/${form.dataset.id}`,{method:'PATCH',body:{admin_note:form.elements.admin_note.value}});
      notify('Комментарий сохранён');
    }else if(form.id==='specialistForm'){
      const id=form.dataset.id;
      await api(id?`/api/admin/specialists/${id}`:'/api/admin/specialists',{method:id?'PUT':'POST',body:new FormData(form)});
      notify(id?'Изменения сохранены':'Специалист добавлен');
    }
    closeModal();route();
  }catch(caught){error.textContent=caught.message}
  finally{button.disabled=false}
});

document.querySelector('#closeModal').addEventListener('click',closeModal);
modal.querySelector('.modal-backdrop').addEventListener('click',closeModal);
window.addEventListener('keydown',event=>{if(event.key==='Escape')closeModal()});

api('/api/auth/me').then(({user})=>{
  currentUser=user;
  if(user?.role==='admin')showApp();else showLogin(user?'У этого аккаунта нет прав администратора':'');
}).catch(error=>showLogin(error.message));
