'use strict';

// Специалисты, пользователи, заявки и результаты тестов хранятся на сервере в SQLite (папка server/).
let specialists=[];
let currentUser=null;

const grid=document.querySelector('#specialistsGrid');
const specialistSelect=document.querySelector('#specialistSelect');
const modal=document.querySelector('#modal');
const modalBody=document.querySelector('#modalBody');
const testModal=document.querySelector('#testModal');
const testBody=document.querySelector('#testBody');
const toast=document.querySelector('#toast');
const appointmentForm=document.querySelector('#appointmentForm');
const formMessage=document.querySelector('#formMessage');
const loginButton=document.querySelector('.nav-actions [data-modal="login"]');
const registerButton=document.querySelector('.nav-actions [data-modal="register"]');
const userName=document.querySelector('#userName');
const adminLink=document.querySelector('#adminLink');
const logoutButton=document.querySelector('#logoutBtn');

const dateField=document.querySelector('#appointmentForm input[type="date"]');
if(dateField) dateField.min=new Date().toISOString().split('T')[0];

async function api(url,{method='GET',body}={}){
  let response;
  try{response=await fetch(url,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined})}
  catch{throw new Error('Сервер недоступен. Запустите сайт командой npm start')}
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||'Что-то пошло не так, попробуйте ещё раз');
  return data;
}
function escapeHtml(value){return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))}
function findSpecialist(id){return specialists.find(person=>person.id===Number(id))}

function notify(text){toast.textContent=text;toast.classList.add('show');window.setTimeout(()=>toast.classList.remove('show'),3200)}
function closeModal(element){
  element.classList.add('hidden');
  document.body.classList.remove('modal-open');
  if(element===modal)modalBody.replaceChildren();
}
function showModal(element){element.classList.remove('hidden');document.body.classList.add('modal-open')}

function renderSpecialists(filter='all'){
  const list=specialists.filter(person=>filter==='all'||person.tags.includes(filter));
  if(!list.length){grid.innerHTML='<p class="empty-note">По этому направлению специалисты скоро появятся.</p>';return}
  grid.innerHTML=list.map(person=>`
    <article class="specialist reveal visible">
      ${person.photo?`<img src="${escapeHtml(person.photo)}" alt="${escapeHtml(person.name)}" loading="lazy">`:'<div class="specialist-photo-empty">✦</div>'}
      <div class="specialist-info">
        <span class="role">${person.age?`${person.age} лет · `:''}в психологии ${escapeHtml(person.experience)}</span>
        <h3>${escapeHtml(person.name)}</h3>
        <p><strong>${escapeHtml(person.focus)}</strong></p><p>${escapeHtml(person.about)}</p>
        <div class="tags">${person.tags.map(tag=>`<span>${escapeHtml(tag)}</span>`).join('')}</div>
        <div class="card-actions"><button class="small-btn details" data-id="${person.id}">Подробнее</button><button class="small-btn primary book" data-id="${person.id}">Записаться</button></div>
      </div>
    </article>`).join('');
}
async function loadSpecialists(){
  try{({specialists}=await api('/api/specialists'))}
  catch(error){grid.innerHTML=`<p class="empty-note">${escapeHtml(error.message)}</p>`;specialistSelect.innerHTML='<option value="">Список недоступен</option>';return}
  renderSpecialists(document.querySelector('.filter.active')?.dataset.filter);
  specialistSelect.innerHTML='<option value="">Выберите специалиста</option>'+specialists.map(person=>`<option value="${person.id}">${escapeHtml(person.name)}</option>`).join('');
}
loadSpecialists();

document.querySelectorAll('.filter').forEach(button=>button.addEventListener('click',()=>{document.querySelector('.filter.active')?.classList.remove('active');button.classList.add('active');renderSpecialists(button.dataset.filter)}));

// Если пользователь вошёл, подставляем его имя и e-mail в пустые поля формы записи.
function fillContacts(){
  if(!currentUser)return;
  if(!appointmentForm.elements.name.value)appointmentForm.elements.name.value=currentUser.name;
  if(!appointmentForm.elements.contact.value)appointmentForm.elements.contact.value=currentUser.email;
}
function renderUser(){
  const loggedIn=Boolean(currentUser);
  loginButton.classList.toggle('hidden',loggedIn);registerButton.classList.toggle('hidden',loggedIn);
  userName.classList.toggle('hidden',!loggedIn);logoutButton.classList.toggle('hidden',!loggedIn);
  adminLink.classList.toggle('hidden',currentUser?.role!=='admin');
  userName.textContent=loggedIn?currentUser.name:'';
  fillContacts();
}
api('/api/auth/me').then(({user})=>{currentUser=user;renderUser()}).catch(()=>{});

function finishAuth(form,user,message){
  currentUser=user;
  renderUser();
  if(form.isConnected)closeModal(modal);
  notify(message);
}

function requestRegistrationCode(email){
  return api('/api/auth/register/code',{method:'POST',body:{email}});
}

function showRegistrationForm(email,verificationId){
  modalBody.innerHTML=`
    <span class="kicker">ЛИЧНЫЙ КАБИНЕТ</span>
    <h2>Проверьте почту</h2>
    <p>Код отправлен на <strong>${escapeHtml(email)}</strong>.</p>
    <form id="authForm">
      <label>Код из письма<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
      <label>Ваше имя<input name="name" required maxlength="80" autocomplete="name"></label>
      <label>Пароль<input name="password" type="password" minlength="6" maxlength="200" required autocomplete="new-password"></label>
      <button class="dark-btn" type="submit">Зарегистрироваться <span>→</span></button>
      <p class="form-error auth-error" role="alert"></p>
      <div class="auth-actions">
        <button class="outline-btn" type="button" id="resendCode">Отправить код ещё раз</button>
        <button class="outline-btn" type="button" id="changeEmail">Изменить e-mail</button>
      </div>
    </form>`;
  const form=modalBody.querySelector('form');
  const codeField=form.elements.code;
  const submitButton=form.querySelector('button[type="submit"]');
  const resendButton=form.querySelector('#resendCode');
  const changeEmailButton=form.querySelector('#changeEmail');
  const feedback=form.querySelector('.auth-error');

  function setBusy(busy){
    submitButton.disabled=busy;
    resendButton.disabled=busy;
    changeEmailButton.disabled=busy;
  }

  codeField.focus();
  changeEmailButton.addEventListener('click',()=>openAuth('register',email));
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const body={...Object.fromEntries(new FormData(form)),email,verificationId};
    setBusy(true);
    feedback.textContent='';
    try{
      const {user}=await api('/api/auth/register',{method:'POST',body});
      finishAuth(form,user,'Аккаунт успешно создан');
    }catch(error){
      feedback.textContent=error.message;
    }finally{
      setBusy(false);
    }
  });
  resendButton.addEventListener('click',async ()=>{
    setBusy(true);
    feedback.textContent='';
    try{
      ({verificationId}=await requestRegistrationCode(email));
      if(form.isConnected){
        codeField.value='';
        codeField.focus();
        notify('Новый код отправлен');
      }
    }catch(error){
      feedback.textContent=error.message;
    }finally{
      setBusy(false);
    }
  });
}

function openAuth(type,initialEmail=''){
  showModal(modal);
  const isLogin=type==='login';
  modalBody.innerHTML=`
    <span class="kicker">ЛИЧНЫЙ КАБИНЕТ</span>
    <h2>${isLogin?'С возвращением':'Будем знакомы'}</h2>
    <p>${isLogin?'Войдите, чтобы записываться без повторного ввода контактов.':'Введите e-mail, чтобы получить код для регистрации.'}</p>
    <form id="authForm">
      <label>E-mail<input name="email" type="email" maxlength="120" required autocomplete="email"></label>
      ${isLogin?'<label>Пароль<input name="password" type="password" minlength="6" required autocomplete="current-password"></label>':''}
      <button class="dark-btn" type="submit">${isLogin?'Войти':'Получить код'} <span>→</span></button>
      <p class="form-error auth-error" role="alert"></p>
    </form>`;
  const form=modalBody.querySelector('form');
  const button=form.querySelector('button[type="submit"]');
  const feedback=form.querySelector('.auth-error');
  form.elements.email.value=initialEmail;
  form.elements.email.focus();

  form.addEventListener('submit',async event=>{
    event.preventDefault();
    button.disabled=true;
    feedback.textContent='';
    try{
      const body=Object.fromEntries(new FormData(form));
      if(isLogin){
        const {user}=await api('/api/auth/login',{method:'POST',body});
        finishAuth(form,user,`Здравствуйте, ${user.name}!`);
      }else{
        const {verificationId}=await requestRegistrationCode(body.email);
        if(form.isConnected)showRegistrationForm(body.email,verificationId);
      }
    }catch(error){
      feedback.textContent=error.message;
    }finally{
      button.disabled=false;
    }
  });
}

document.querySelectorAll('[data-modal]').forEach(button=>button.addEventListener('click',()=>openAuth(button.dataset.modal)));
logoutButton.addEventListener('click',async()=>{try{await api('/api/auth/logout',{method:'POST'});currentUser=null;renderUser();notify('Вы вышли из аккаунта')}catch(error){notify(error.message)}});
document.querySelector('#closeModal').addEventListener('click',()=>closeModal(modal));
modal.querySelector('.modal-backdrop').addEventListener('click',()=>closeModal(modal));
document.querySelector('#closeTest').addEventListener('click',()=>closeModal(testModal));
testModal.querySelector('.modal-backdrop').addEventListener('click',()=>closeModal(testModal));

document.addEventListener('click',event=>{
  const book=event.target.closest('.book');const details=event.target.closest('.details');
  if(book){const person=findSpecialist(book.dataset.id);if(!person)return;specialistSelect.value=person.id;document.querySelector('#appointment').scrollIntoView({behavior:'smooth'});notify(`${person.name} выбран(а)`) }
  if(details){const person=findSpecialist(details.dataset.id);if(!person)return;showModal(modal);modalBody.innerHTML=`<span class="kicker">СПЕЦИАЛИСТ</span><h2>${escapeHtml(person.name)}</h2><p class="role">${person.age?`${person.age} лет · `:''}стаж ${escapeHtml(person.experience)}</p><p><strong>Работает с:</strong> ${escapeHtml(person.focus)}.</p><p>${escapeHtml(person.about)}</p>${person.methods?`<p><strong>Методы:</strong> ${escapeHtml(person.methods)}.</p>`:''}<button class="dark-btn" id="detailBook">Записаться <span>→</span></button>`;document.querySelector('#detailBook').onclick=()=>{specialistSelect.value=person.id;closeModal(modal);document.querySelector('#appointment').scrollIntoView({behavior:'smooth'})}}
});

appointmentForm.addEventListener('submit',async event=>{
  event.preventDefault();const button=appointmentForm.querySelector('button[type="submit"]');
  button.disabled=true;formMessage.innerHTML='';
  try{
    await api('/api/appointments',{method:'POST',body:Object.fromEntries(new FormData(appointmentForm))});
    appointmentForm.reset();fillContacts();formMessage.innerHTML='<p class="success">✓ Заявка сохранена. Мы свяжемся с вами для подтверждения.</p>';notify('Запись успешно создана');
  }catch(error){formMessage.innerHTML=`<p class="form-error">${escapeHtml(error.message)}</p>`}
  finally{button.disabled=false}
});

const tests={
 personality:{title:'Какой у вас тип личности?',questions:[{text:'После насыщенного дня вам хочется…',answers:[['Встретиться с друзьями','social'],['Побыть в тишине','calm']]},{text:'Решения вы чаще принимаете…',answers:[['Опираясь на факты','logic'],['Прислушиваясь к чувствам','feeling']]},{text:'Комфортнее, когда…',answers:[['Всё заранее спланировано','logic'],['Есть место спонтанности','social']]}],results:{social:'Вы открытый исследователь. Вам подойдут активные и практические методы.',calm:'Вы вдумчивый наблюдатель. Важны безопасность и неспешный темп.',logic:'Вы рациональный стратег. Рассмотрите КПТ и структурированный подход.',feeling:'Вы чуткий эмпат. Вам подойдёт эмоционально-фокусированная терапия.'}},
 anxiety:{title:'Уровень тревожности',questions:[{text:'Сложно ли остановить тревожные мысли?',answers:[['Редко',0],['Часто',2]]},{text:'Мешает ли напряжение отдыхать?',answers:[['Почти нет',0],['Да, регулярно',2]]},{text:'Часто ли вы ожидаете худшего?',answers:[['Иногда',1],['Почти каждый день',2]]}],score:true},
 match:{title:'Какой специалист подойдёт?',questions:[{text:'Что беспокоит сильнее?',answers:[['Тревога и стресс','anxiety'],['Отношения и границы','relations']]},{text:'Что вы хотите получить?',answers:[['Понятные инструменты','anxiety'],['Лучше понять чувства','relations']]},{text:'Какой стиль общения ближе?',answers:[['Структурный и прямой','anxiety'],['Мягкий и поддерживающий','relations']]}],results:{anxiety:'Рекомендуем Ивана Лобанова или Бориса Левина: КПТ и работа с тревогой.',relations:'Рекомендуем Анастасию Кисегач или Любу Скрябину: отношения и личные границы.'}}
};
function startTest(key){const test=tests[key];let step=0;let score=0;const counts={};showModal(testModal);function draw(){if(step===test.questions.length){let result;if(test.score)result=score>=4?'Уровень тревожности повышен. Поддержка психолога может помочь вернуть устойчивость.':'Вы не отмечаете выраженной тревожности. Продолжайте заботиться о режиме и отдыхе.';else{const best=Object.keys(counts).sort((a,b)=>(counts[b]||0)-(counts[a]||0))[0];result=test.results[best]}api('/api/test-results',{method:'POST',body:{test_key:key,result}}).catch(()=>{});testBody.innerHTML=`<span class="kicker">РЕЗУЛЬТАТ</span><h2>${test.title}</h2><p>${result}</p><button class="dark-btn" id="resultAction">Посмотреть специалистов <span>→</span></button>`;document.querySelector('#resultAction').onclick=()=>{closeModal(testModal);document.querySelector('#specialists').scrollIntoView({behavior:'smooth'})};return}const current=test.questions[step];testBody.innerHTML=`<span class="kicker">ВОПРОС ${step+1} ИЗ ${test.questions.length}</span><div class="test-progress"><i style="width:${(step/test.questions.length)*100}%"></i></div><div class="question">${current.text}</div><div class="answers">${current.answers.map(([label,value])=>`<button class="answer" data-value="${value}">${label}</button>`).join('')}</div>`;testBody.querySelectorAll('.answer').forEach(answer=>answer.onclick=()=>{answer.classList.add('selected');const value=answer.dataset.value;if(test.score)score+=Number(value);else counts[value]=(counts[value]||0)+1;setTimeout(()=>{step++;draw()},220)})}draw()}
document.querySelectorAll('.test-start').forEach(button=>button.addEventListener('click',()=>startTest(button.dataset.test)));

const menu=document.querySelector('#menu');menu.addEventListener('click',()=>document.querySelector('nav').classList.toggle('open'));document.querySelectorAll('nav a').forEach(link=>link.addEventListener('click',()=>document.querySelector('nav').classList.remove('open')));
const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('visible');observer.unobserve(entry.target)}}),{threshold:.12});document.querySelectorAll('section .section-head, .test-card, .help-points>div, .form-card, .location-grid>div').forEach(element=>{element.classList.add('reveal');observer.observe(element)});
window.addEventListener('keydown',event=>{if(event.key==='Escape'){closeModal(modal);closeModal(testModal)}});
