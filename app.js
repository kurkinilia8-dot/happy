/* Happy — твоё личное пространство. */

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const wishCats = ['Путешествия','Дом','Отношения','Финансы','Карьера','Здоровье','Впечатления','Развитие','Другое'];
const wishStatuses = ['Мечтаю','Планирую','В процессе','Исполнено'];
const goalCats = ['Личное','Профессиональное','Здоровье','Финансы','Развитие','Отношения','Путешествия','Другое'];
const goalStatuses = ['План','В процессе','Пауза','Готово'];

const emotionGuide = [
  {key:'joy',label:'Радость',tone:'joy',main:true},
  {key:'inspiration',label:'Вдохновение',tone:'joy',asset:'joy',main:true},
  {key:'gratitude',label:'Благодарность',tone:'calm',asset:'calm',main:true},
  {key:'calm',label:'Спокойствие',tone:'calm',main:true},
  {key:'neutral',label:'Нейтральность',tone:'neutral',main:true},
  {key:'anxiety',label:'Тревога',tone:'anxiety',main:true},
  {key:'sad',label:'Грусть',tone:'sad',main:true},
  {key:'anger',label:'Злость',tone:'anger',main:true},
  {key:'tired',label:'Усталость',tone:'tired',main:true}
];
const legacyMoodMap = {'😄':'joy','🤩':'joy','🙂':'calm','😌':'calm','😐':'neutral','😕':'anxiety','😔':'sad','😣':'anger','Тяжело':'sad','Хорошо':'calm','Радостно':'joy','Спокойно':'calm'};
const moodInfo = m => {
  const key = m?.moodKey || legacyMoodMap[m?.mood] || 'neutral';
  return emotionGuide.find(x => x.key === key) || emotionGuide.find(x => x.key === 'neutral');
};

const reasonLabels = { 'шаг':'Шаг', 'цель':'Цель', 'желание':'Желание', 'эмоция':'Эмоция' };

/* ---------- State ---------- */
const defaults = {
  suns: 0,
  moods: [],
  wishes: [{id:1,title:'Увидеть северное сияние',description:'Путешествие, которое хочется сохранить.',category:'Путешествия',status:'Мечтаю',created:Date.now()}],
  goals: [{id:1,title:'Запустить свой проект',description:'Сделать первый живой прототип.',category:'Профессиональное',status:'В процессе',start:'',deadline:'',tasks:[{id:1,title:'Описать идею',done:true,due:''},{id:2,title:'Собрать первый прототип',done:false,due:''}],created:Date.now(),rewarded:false}],
  history: [],
  reflections: {},
  collection: {opened:{}, pending:[]},
  metaDraws: []
};

let saved = {};
try { saved = JSON.parse(localStorage.getItem('happy-data') || '{}') || {}; }
catch (_) { localStorage.setItem('happy-data-broken', localStorage.getItem('happy-data') || ''); }
let state = {...defaults, ...saved};
state.wishes = Array.isArray(state.wishes) ? state.wishes : [];
state.goals = Array.isArray(state.goals) ? state.goals : [];
state.moods = Array.isArray(state.moods) ? state.moods : [];
state.history = Array.isArray(state.history) ? state.history : [];
state.reflections = state.reflections || {};
state.collection = state.collection || {opened:{}, pending:[]};
state.collection.opened = state.collection.opened || {};
if (state.collection.pending == null) state.collection.pending = [];
else if (!Array.isArray(state.collection.pending)) state.collection.pending = [state.collection.pending];
state.suns = Number(state.suns) || 0;
state.metaDraws = Array.isArray(state.metaDraws) ? state.metaDraws : [];

/* Нормализация */
let migrated = false;
state.wishes = state.wishes.map((w, i) => ({...w, image: (w.image || '').replace(/^https?:\/\/[^/]+(?:\/.*)?\/(assets\/[^/]+\.png)$/, '$1') || undefined, id: w.id || Date.now() + i, category: w.category || w.type || 'Другое', status: w.status || 'Мечтаю', description: w.description || '', rewarded: !!w.rewarded}));
state.goals = state.goals.map((g, i) => {
  const oldStatus = g.status;
  let status = oldStatus;
  if (status === 'Запланировано') status = 'План';
  else if (status === 'Выполнено') status = 'Готово';
  else if (status === 'На паузе') status = 'Пауза';
  else if (status === 'Отменено') status = 'Пауза';
  else if (!status) status = 'В процессе';
  if (status !== oldStatus) migrated = true;
  return {
    ...g, id: g.id || Date.now() + i, status, category: g.category || 'Личное',
    tasks: (g.tasks || []).map((t, j) => ({...t, id: t.id || Date.now() + j, title: t.title || t.t || 'Новый шаг', done: !!t.done, due: t.due || '', rewarded: !!t.rewarded}))
  };
});

/* ---------- Утилиты ---------- */
function toast(t) {
  const n = $('#toast');
  if (!n) return;
  n.textContent = t;
  n.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => n.classList.remove('show'), 2300);
}

function save() {
  try { localStorage.setItem('happy-data', JSON.stringify(state)); }
  catch (err) {
    console.error(err);
    if (err.name === 'QuotaExceededError' || err.code === 22 || err.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      toast('Мало места для сохранения. Удали старые фото или скачай копию.');
    } else {
      toast('Ошибка сохранения');
    }
  }
  happyCloudSave();
}

function reward(n, why) {
  state.suns += n;
  state.history.push({n, why, date: new Date().toLocaleDateString('ru-RU')});
  save();
  toast('+' + n + ' ☀');
  unlockCards();
}

function unreward(n, why) {
  state.suns -= n;
  state.history.push({n: -n, why, date: new Date().toLocaleDateString('ru-RU')});
  save();
  toast('−' + n + ' ☀');
}

function resizeImage(file, max = 512, quality = 0.72) {
  return new Promise(resolve => {
    if (!file) return resolve(null);
    if (file.size > 8 * 1024 * 1024) { toast('Файл слишком большой'); return resolve(null); }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(max / img.width, max / img.height, 1);
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * scale));
        c.height = Math.max(1, Math.round(img.height * scale));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        try { resolve(c.toDataURL('image/jpeg', quality)); } catch (_) { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = reader.result;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

let page = localStorage.getItem('happy-page') || 'life';
const validPages = ['life', 'wishes', 'goals', 'summaries', 'collection', 'profile', 'metacards', 'metadiary'];
if (!validPages.includes(page)) { page = 'life'; localStorage.setItem('happy-page', page); }
let happyEmotionDraft = null;
let happyWishDraft = null;
let happyTargetDate = null;
let happyUser = null;
let happyAuthMode = 'signin';
let happyCloudHydrated = false;

function happyAccountCard() {
  if (happyUser) return `<section class="card account-card"><span class="eyebrow">Личный кабинет</span><h3>Happy синхронизирован</h3><p class="muted">${esc(happyUser.email || '')}</p><p class="account-note">Итоги, эмоции, желания и расклады доступны после входа с любого устройства.</p><button class="ghost" id="happy-signout">Выйти</button></section>`;
  return `<section class="card account-card"><span class="eyebrow">Личный кабинет</span><h3>${happyAuthMode === 'signin' ? 'Войти в Happy' : 'Создать аккаунт'}</h3><p class="muted">Сохрани личную историю и открывай её с любого устройства.</p><input class="input" id="happy-auth-email" type="email" autocomplete="email" placeholder="Почта"><input class="input" id="happy-auth-password" type="password" autocomplete="${happyAuthMode === 'signin' ? 'current-password' : 'new-password'}" placeholder="Пароль"><button class="primary" id="happy-auth-submit">${happyAuthMode === 'signin' ? 'Войти' : 'Создать аккаунт'}</button><button class="link" id="happy-auth-toggle">${happyAuthMode === 'signin' ? 'Создать новый аккаунт' : 'Уже есть аккаунт? Войти'}</button></section>`;
}

async function happyCloudSave() {
  if (!happyUser || !window.happySupabase || !happyCloudHydrated) return;
  const {error} = await window.happySupabase.from('happy_data').upsert({user_id: happyUser.id, data: state, updated_at: new Date().toISOString()});
  if (error) console.warn('Happy cloud save:', error.message);
}

async function happyCloudLoad(user) {
  if (!window.happySupabase || !user) return;
  const {data, error} = await window.happySupabase.from('happy_data').select('data').eq('user_id', user.id).maybeSingle();
  if (error) { console.warn('Happy cloud load:', error.message); return; }
  if (data?.data) Object.assign(state, data.data);
  happyCloudHydrated = true;
  save();
  render();
}

async function happyCloudInit() {
  if (!window.happySupabase) return;
  const {data} = await window.happySupabase.auth.getSession();
  happyUser = data.session?.user || null;
  if (happyUser) await happyCloudLoad(happyUser);
  window.happySupabase.auth.onAuthStateChange(async (_event, session) => {
    happyUser = session?.user || null;
    if (happyUser) await happyCloudLoad(happyUser);
    else { happyCloudHydrated = false; render(); }
  });
  render();
}

/* ---------- Навигация ---------- */
function navRefined() {
  const ic = p => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const hasPending = Array.isArray(state.collection.pending) && state.collection.pending.length > 0;
  const items = [
    ['life', ic('<rect x="3" y="5" width="18" height="16" rx="4"/><path d="M8 3v4M16 3v4M3 10h18"/>'), 'Календарь'],
    ['wishes', ic('<path d="M12 3l2.2 5.6L20 9.3l-4.4 3.9 1.4 5.8L12 15.8 7 19l1.4-5.8L4 9.3l5.8-.7z"/>'), 'Желания'],
    ['goals', ic('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>'), 'Цели'],
    ['profile', ic('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'), 'Коллекции']];
  return `<nav class="nav">${items.map(x => {
    const active = page === x[0];
    const isProfile = x[0] === 'profile';
    const showDot = isProfile && hasPending;
    return `<button data-page="${x[0]}" class="${active ? 'active' : ''}" aria-current="${active ? 'page' : 'false'}"${showDot ? ' style="position:relative"' : ''}><span>${x[1]}</span>${x[2]}${showDot ? '<span aria-label="Есть новый подарок" style="position:absolute;top:4px;right:14px;width:8px;height:8px;border-radius:50%;background:#e8a99a"></span>' : ''}</button>`;
  }).join('')}</nav>`;
}

/* ---------- Календарь ---------- */
function happyPortrait(key, size = '') {
  const info = emotionGuide.find(x => x.key === key) || emotionGuide.find(x => x.key === 'neutral');
  return `<span class="happy-portrait ${size} portrait-${info.tone}" role="img" aria-label="${info.label}"><img src="assets/${info.asset || info.key}.png" alt=""></span>`;
}

function emotionCalendar() {
  const now = new Date(), year = now.getFullYear(), month = now.getMonth();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const byDate = {};
  (state.moods || []).forEach(m => { byDate[m.date] = m; });
  let cells = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(n => `<span class="calendar-weekday">${n}</span>`).join('');
  for (let i = 0; i < offset; i++) cells += '<span class="emotion-day empty"></span>';
  for (let d = 1; d <= days; d++) {
    const date = new Date(year, month, d).toLocaleDateString('ru-RU');
    const m = byDate[date];
    const info = m ? moodInfo(m) : null;
    cells += `<button class="emotion-day ${m ? 'has-emotion tone-' + info.tone : ''} ${d === now.getDate() ? 'today' : ''}" data-day-date="${date}" ${d > now.getDate() ? 'disabled' : ''}><b>${d}</b>${m ? happyPortrait(info.key, 'tiny') : '<span class="day-dot"></span>'}<small>${info ? info.label : 'отметить'}</small></button>`;
  }
  return `<section class="card emotion-calendar-card"><div class="calendar-heading"><div><span class="eyebrow">${now.toLocaleDateString('ru-RU',{month:'long',year:'numeric'})}</span><h3>Как меняется твой день</h3></div><span class="calendar-count">${Object.keys(byDate).length} отмечено</span></div><div class="emotion-calendar">${cells}</div></section>`;
}

function life() {
  return `<div class="screen-title"><div><div class="eyebrow">Ежедневная практика</div><h1>Календарь эмоций</h1></div></div>${emotionCalendar()}<section class="card emotion-intro"><h2>Замечать — уже забота о себе</h2><p>Здесь остаются только дни календаря. Подробности можно открыть через разговор с Happy.</p></section>`;
}

/* ---------- Желания ---------- */
function wishCard(w) {
  const image = w.image || 'assets/happy-mascot.png';
  return `<article class="card wish-card"><div class="detail-art wish-art"><img src="${esc(image)}" alt=""></div><div class="actions"><button class="icon-btn" data-edit-wish="${w.id}" aria-label="Редактировать желание">✎</button><button class="icon-btn" data-delete-wish="${w.id}" aria-label="Удалить желание">×</button></div><span class="status" data-s="${esc(w.status)}">${esc(w.status)}</span><h3>${esc(w.title)}</h3><p class="muted">${esc(w.category)}</p><p class="desc">${esc(w.description || 'Без описания')}</p><div class="modal-actions"><button class="ghost" data-view-wish="${w.id}">Открыть</button>${w.status !== 'Исполнено' ? `<button class="primary" style="margin:0" data-to-goal="${w.id}">В цель</button>` : ''}</div></article>`;
}

function wishes() {
  return `<div class="screen-title"><div><div class="eyebrow">Личная доска</div><h1>Карта желаний</h1></div></div><section class="wish-cover"><div class="wish-cover-stars">✦　✧　✦</div><span class="eyebrow">Твоя карта желаний</span><h2>То, к чему хочется возвращаться</h2><p>Живые образы будущего, которые можно сохранить и дополнять.</p><button class="primary wish-cover-action" data-buddy-start="wish">＋ Заполнить карточку с Happy</button></section><section class="wish-board" id="wish-list">${state.wishes.map(wishCard).join('') || '<section class="card"><p class="muted">Доска пока пуста. Happy поможет собрать первую карточку.</p></section>'}</section>`;
}

/* ---------- Цели ---------- */
function goalCard(g) {
  const done = g.tasks.filter(t => t.done).length;
  const total = g.tasks.length;
  const pct = total ? Math.round(done / total * 100) : 0;
  return `<article class="card goal-card"><div class="actions"><button class="icon-btn" data-edit-goal="${g.id}" aria-label="Редактировать цель">✎</button><button class="icon-btn" data-delete-goal="${g.id}" aria-label="Удалить цель">×</button></div><span class="status" data-s="${esc(g.status)}">${esc(g.status)}</span><h3>${esc(g.title)}</h3><p class="muted">${esc(g.category)} ${g.deadline ? '· до ' + esc(g.deadline) : ''}</p><div class="progress"><i style="width:${pct}%"></i></div><p class="muted" style="font-size:11px;margin:6px 0">${pct}% · ${done} выполнено, ${Math.max(total - done, 0)} осталось</p><button class="link" data-open-goal="${g.id}">Открыть цель →</button></article>`;
}

function goals() {
  return `<div class="screen-title"><div><div class="eyebrow">Маленькие шаги</div><h1>Цели</h1></div><button class="add" id="new-goal">+ Новая цель</button></div><p class="muted" style="line-height:1.5;margin:0 3px 15px">Одна цель — один понятный следующий шаг.</p><div id="goal-list" class="goal-list-simple">${state.goals.map(goalCard).join('') || '<section class="card"><p class="muted">Здесь появятся планы, выбранные самостоятельно.</p></section>'}</div>`;
}

/* ---------- Коллекции (бывший Профиль) ---------- */
function profile() {
  const history = state.history.slice(-15).reverse();
  const historyHtml = history.length
    ? `<section class="card"><h3 style="font-size:15px;margin-bottom:6px">История солнышек</h3><ul style="list-style:none;padding:0;margin:0">${history.map(h => `<li style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid var(--line);font-size:13px"><span class="muted">${esc(h.date)} · ${esc(reasonLabels[h.why] || h.why || '')}</span><b>${h.n > 0 ? '+' : ''}${h.n}</b></li>`).join('')}</ul></section>`
    : '';
  return `<div class="screen-title"><h1>Коллекции</h1></div>
  <section class="card hero" style="min-height:184px"><span class="pill">Твой путь</span><h2>Тёплый старт</h2><p>Солнышек: <b>${state.suns}</b> · карточек: ${Object.keys(state.collection.opened).length} из ${cardCatalog.length}</p><img class="mascot" src="assets/happy-mascot.png" alt="Happy"/></section>
  <div class="profile-actions">
    <button class="card" data-page="collection"><b>✧ Коллекционные карточки</b><span>Подарки, которые уже получены</span></button>
    <button class="card" data-page="summaries"><b>▤ Итоги</b><span>Личный альбом периодов</span></button>
    <button class="card" data-page="metacards"><b>✧ Метафорические карточки</b><span>Расклады и размышления</span></button>
  </div>
  ${historyHtml}
  ${happyAccountCard()}
  <section class="card export"><button class="link" id="export" style="font-size:13px">Скачать личную историю для ИИ →</button></section>
  <section class="card" style="text-align:center"><button class="ghost" id="reset-progress" style="width:100%">Сбросить прогресс…</button></section>`;
}

/* ---------- Итоги ---------- */
function summaryRange(kind, offset = 0) {
  const d = new Date(), y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
  if (kind === 'week') {
    const start = new Date(d);
    start.setDate(day - ((d.getDay() + 6) % 7) + offset * 7);
    start.setHours(0,0,0,0);
    const end = new Date(start);
    end.setDate(start.getDate() + 7);
    return [start, end, `Неделя · ${start.toLocaleDateString('ru-RU',{day:'numeric',month:'short'})}`];
  }
  if (kind === 'month') {
    const start = new Date(y, m + offset, 1), end = new Date(y, m + offset + 1, 1);
    return [start, end, start.toLocaleDateString('ru-RU',{month:'long',year:'numeric'})];
  }
  if (kind === 'season') {
    const sm = Math.floor(m / 3) * 3 + offset * 3;
    const start = new Date(y, sm, 1), end = new Date(y, sm + 3, 1);
    return [start, end, `Сезон · ${['зима','весна','лето','осень'][((Math.floor(((sm % 12) + 12) % 12) / 3) + 4) % 4]}`];
  }
  const start = new Date(y + offset, 0, 1), end = new Date(y + offset + 1, 0, 1);
  return [start, end, `Мой год · ${y + offset}`];
}

function inRange(value, start, end) {
  if (!value) return false;
  const ru = typeof value === 'string' && value.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  const d = ru ? new Date(+ru[3], +ru[2] - 1, +ru[1]) : (value instanceof Date ? value : new Date(value));
  if (Number.isNaN(d.getTime())) return false;
  return d >= start && d < end;
}

function summaryData(kind, offset = 0) {
  const [start, end, label] = summaryRange(kind, offset);
  const tasks = state.goals.flatMap(g => (g.tasks || []).filter(t => t.done && inRange(t.completedAt || g.updatedAt || g.created, start, end)));
  const goals = state.goals.filter(g => g.status === 'Готово' && inRange(g.completedAt || g.updatedAt || g.created, start, end));
  const wishes = state.wishes.filter(w => w.status === 'Исполнено' && inRange(w.completedAt || w.updatedAt || w.created, start, end));
  const moodByDate = new Map();
  state.moods.forEach(m => { if (inRange(m.date, start, end)) moodByDate.set(m.date, m); });
  const moods = [...moodByDate.values()];
  const suns = state.history.filter(h => inRange(h.date, start, end)).reduce((a, h) => a + (h.n || 0), 0);
  return {start, end, label, tasks, goals, wishes, moods, suns, key: `${kind}-${start.getFullYear()}-${start.getMonth()}-${offset}`};
}

function summaries() {
  const kind = sessionStorage.getItem('happy-summary-kind') || 'week';
  const offset = +(sessionStorage.getItem('happy-summary-offset') || 0);
  const d = summaryData(kind, offset);
  const r = state.reflections?.[d.key] || {};
  const counts = d.moods.reduce((a, m) => { const i = moodInfo(m); a[i.key] = (a[i.key] || 0) + 1; return a; }, {});
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
  const topInfo = emotionGuide.find(x => x.key === top);

  return `<div class="screen-title"><h1>Итоги</h1><button class="add" id="export-summary">Скачать</button></div>
  <section class="summary-cover card"><span class="pill">Эмоциональный альбом</span><h2>${d.label}</h2><p>${d.moods.length ? 'Соберём то, что происходило внутри.' : 'В этом периоде пока нет отмеченных дней.'}</p><div class="summary-switch">${[['week','Неделя'],['month','Месяц'],['season','Сезон'],['year','Год']].map(x => `<button class="${kind === x[0] ? 'selected' : ''}" data-summary-kind="${x[0]}">${x[1]}</button>`).join('')}</div></section>
  <div class="summary-nav"><button class="ghost" id="summary-prev">← Раньше</button><button class="ghost" id="summary-next">Позже →</button></div>

  ${d.moods.length ? `
    <section class="card summary-emotion-lead">
      <span class="eyebrow">Главный оттенок периода</span>
      <div class="summary-lead-row">${happyPortrait(topInfo?.key || 'neutral')}<div><h3>${esc(topInfo?.label || 'Пока не определён')}</h3><p class="muted">Встречался чаще других.</p></div></div>
    </section>
  ` : `
    <section class="card summary-empty">
      <img src="assets/happy-mascot.png" alt="Happy"><p>Здесь будет бережная ретроспектива.</p>
    </section>
  `}

  <section class="card reflection-card">
    <span class="eyebrow">Разговор с Happy</span>
    <h3 style="font-size:20px;font-weight:800;margin:8px 0">Что хочется сохранить?</h3>
    ${['Что особенно запомнилось?','Что помогало справляться?','Что хочется взять с собой дальше?'].map((q, i) => `<label class="reflection-q">${q}<textarea data-reflection="${i}" placeholder="Можно пропустить">${esc(r[i] || '')}</textarea></label>`).join('')}
    <button class="primary" id="save-reflections">Сохранить в альбом</button>
    ${Object.values(r).some(Boolean) ? `<div class="saved-reflection"><span class="eyebrow">Сохранено в альбоме</span>${Object.entries(r).filter(([,v]) => v).map(([i,v]) => `<p><b>${['Что особенно запомнилось?','Что помогало справляться?','Что хочется взять с собой дальше?'][+i] || 'Ответ'}</b><br>${esc(v)}</p>`).join('')}</div>` : ''}
  </section>`;
}

/* ---------- Коллекция карточек ---------- */
const cardCatalog = [
  ['first','Первый луч','Первое действие','Достижения','Обычная','Открой приложение'],
  ['step','Маленький шаг','Первая задача','Достижения','Обычная','Выполни задачу'],
  ['intent','Большое намерение','Первая цель','Развитие','Обычная','Создай цель'],
  ['shape','Мечта обретает форму','Желание в цель','Достижения','Редкая','Преобразуй желание'],
  ['dreams','Коллекционер мечтаний','Несколько желаний','Путешествия','Обычная','Сохрани 3 желания'],
  ['forward','Движение вперёд','Серия задач','Достижения','Редкая','Выполни 5 задач'],
  ['victory','Маленькая победа','Первая цель завершена','Достижения','Редкая','Заверши цель'],
  ['chapter','Новая глава','Новая цель','Воспоминания','Особенная','Создай 2 цели'],
  ['self','Время для себя','Серия записей','Маленькие радости','Обычная','Сделай 3 записи'],
  ['goodday','Хороший день','Позитивная запись','Маленькие радости','Обычная','Выбери радость'],
  ['impressions','Искатель впечатлений','Много воспоминаний','Впечатления','Редкая','Сделай 5 записей'],
  ['keeper','Хранитель моментов','Итоги месяца','Воспоминания','Особенная','Сохрани рефлексию'],
  ['season','Время года','Сезонные итоги','Воспоминания','Особенная','Сохрани сезон'],
  ['year','Целый год','Годовые итоги','Воспоминания','Легендарная','Сохрани год'],
  ['sunny','Солнечная коллекция','10 солнышек','Достижения','Редкая','Получи 10'],
  ['begin','Не боюсь начинать','Новые цели','Развитие','Обычная','Создай 3 цели'],
  ['steady','Шаг за шагом','Движение к цели','Развитие','Особенная','3 шага одной цели'],
  ['dreamscome','Мечты сбываются','Исполненные желания','Путешествия','Легендарная','Исполни 2'],
  ['pride','Момент гордости','Серия достижений','Достижения','Особенная','Заверши 2 цели'],
  ['story','История продолжается','Много карточек','Особенные моменты','Легендарная','Открой 10']
].map((x, i) => ({id:x[0], title:x[1], description:x[2], category:x[3], rarity:x[4], condition:x[5], index:i}));

const cardMessages = {
  first:'Первый шаг уже случился. Начало не обязано быть большим — важно, что путь начался.',
  step:'Большие изменения складываются из маленьких действий. Один шаг уже есть.',
  intent:'Намерение становится опорой, когда получает место в жизни.',
  shape:'Мечта обрела форму. Теперь к ней можно возвращаться и выбирать свой темп.',
  dreams:'У желаний есть свой голос. Ты оставляешь для них пространство.',
  forward:'Движение продолжается. Даже небольшой прогресс заслуживает быть замеченным.',
  victory:'Цель завершена. Можно остановиться на мгновение и признать этот результат.',
  chapter:'Новая глава начинается с любопытства к следующему шагу.',
  self:'Внимание к себе — не пауза на пути, а часть пути.',
  goodday:'Хорошее состояние можно не удерживать, а просто бережно заметить.',
  impressions:'Впечатления становятся частью личной истории, когда им дают место.',
  keeper:'Некоторые моменты хочется хранить. Эта карточка — маленькое место для памяти.',
  season:'У каждого сезона есть настроение. Оно осталось в твоей истории.',
  year:'Год складывается из живых дней. В этой карточке осталось место для главного.',
  sunny:'Тепло возвращается через действия, которые поддерживают тебя.',
  begin:'Начинать можно столько раз, сколько нужно. Важен сам жест движения.',
  steady:'Шаг за шагом появляется устойчивость. Не спешить — тоже стратегия.',
  dreamscome:'Когда желание получает действие, оно становится ближе.',
  pride:'Есть чем гордиться: результат вырос из твоих собственных шагов.',
  story:'История продолжается. Следующая карточка появится из нового живого действия.'
};
cardCatalog.forEach(c => { if (cardMessages[c.id]) c.description = cardMessages[c.id]; });

function gameStats() {
  const tasks = state.goals.flatMap(g => g.tasks || []);
  return {
    done: tasks.filter(t => t.done).length,
    goalsDone: state.goals.filter(g => g.status === 'Готово').length,
    wishesDone: state.wishes.filter(w => w.status === 'Исполнено').length,
    moods: state.moods.length, wishes: state.wishes.length, goals: state.goals.length, suns: state.suns,
    opened: Object.keys(state.collection.opened).length
  };
}

function cardCondition(id) {
  const s = gameStats();
  if (id === 'first') return true;
  if (id === 'step') return s.done >= 1;
  if (id === 'intent') return s.goals >= 1;
  if (id === 'shape') return state.goals.some(g => g.wishId);
  if (id === 'dreams') return s.wishes >= 3;
  if (id === 'forward') return s.done >= 5;
  if (id === 'victory') return s.goalsDone >= 1;
  if (id === 'chapter') return s.goals >= 2;
  if (id === 'self') return s.moods >= 3;
  if (id === 'goodday') return state.moods.some(m => { const i = moodInfo(m); return i.key === 'joy' || i.key === 'calm'; });
  if (id === 'impressions') return s.moods >= 5;
  if (id === 'keeper') return Object.keys(state.reflections || {}).some(k => k.startsWith('month-'));
  if (id === 'season') return Object.keys(state.reflections || {}).some(k => k.startsWith('season-'));
  if (id === 'year') return Object.keys(state.reflections || {}).some(k => k.startsWith('year-'));
  if (id === 'sunny') return s.suns >= 10;
  if (id === 'begin') return s.goals >= 3;
  if (id === 'steady') return state.goals.some(g => (g.tasks || []).filter(t => t.done).length >= 3);
  if (id === 'dreamscome') return s.wishesDone >= 2;
  if (id === 'pride') return s.goalsDone >= 2;
  if (id === 'story') return s.opened >= 10;
  return false;
}

function unlockCards() {
  const newlyOpened = [];
  for (const c of cardCatalog) {
    if (cardCondition(c.id) && !state.collection.opened[c.id]) {
      state.collection.opened[c.id] = {date: new Date().toLocaleDateString('ru-RU')};
      newlyOpened.push(c.id);
    }
  }
  if (!newlyOpened.length) return;
  if (!Array.isArray(state.collection.pending)) state.collection.pending = [];
  newlyOpened.forEach(id => state.collection.pending.push(id));
  save();
  setTimeout(() => toast('Новая карточка: ' + cardCatalog.find(c => c.id === newlyOpened[0]).title), 300);
}

function collectionCard(c) {
  const open = state.collection.opened[c.id];
  return `<article class="collect-card is-open rarity-${c.rarity.toLowerCase()}" data-card="${c.id}"><div class="collect-art art-${c.index % 6}"><img src="assets/cards/${c.id}.jpeg" alt="${esc(c.title)}" onerror="this.style.display='none'; this.parentElement.innerHTML='<div style=\\'display:grid;place-items:center;height:100%;font-size:38px;color:#fff;\\'>✦</div>';"><div style="position:absolute;inset:0;display:grid;place-items:center;font-size:38px;color:#fff;z-index:-1">✦</div></div><div class="collect-body"><h3>${esc(c.title)}</h3><p>${esc(cardMessages[c.id] || c.description)}</p><small>${open?.date || ''}</small></div></article>`;
}

function collection() {
  const cards = cardCatalog.filter(c => state.collection.opened[c.id]);
  const pendingList = (Array.isArray(state.collection.pending) ? state.collection.pending : []).filter(id => cardCatalog.some(c => c.id === id));
  const pendingId = pendingList[0];
  const pending = pendingId ? cardCatalog.find(c => c.id === pendingId) : null;
  return `<div class="screen-title"><h1>Коллекционные карточки</h1></div><section class="card collection-hero"><span class="pill">Твои карточки</span><h2>Моменты, которые остаются</h2><p>Подарки за реальные действия.</p></section><div class="collection-grid" id="collection-grid">${cards.map(collectionCard).join('') || '<section class="card collection-empty"><img src="assets/happy-mascot.png" alt="Happy"><h3>Карточка уже близко</h3><p class="muted">Сделай действие — и Happy сохранит подарок здесь.</p></section>'}</div>${pending ? `<div class="modal-backdrop" id="card-reveal"><section class="modal reveal-modal"><img src="assets/happy-mascot.png" alt="Happy"><span class="eyebrow">Получена карточка</span><h2>${esc(pending.title)}</h2><p>${esc(cardMessages[pending.id] || 'Новая карточка ждёт в коллекции.')}</p><button class="primary" id="close-reveal">Открыть</button></section></div>` : ''}`;
}

/* ============================================================
   МЕТАФОРИЧЕСКИЕ КАРТЫ
   ============================================================ */
const metaphoricCatalog = [
  {id:'key', title:'Ключ в траве'}, {id:'boat', title:'Лодка без берегов'},
  {id:'bridge', title:'Мост через туман'}, {id:'edge', title:'На краю'},
  {id:'cage', title:'Открытая клетка'}, {id:'hand', title:'Раскрытая ладонь'},
  {id:'tree', title:'Одинокое дерево'}, {id:'thread', title:'Клубок ниток'},
  {id:'candle', title:'Свеча в темноте'}, {id:'shell', title:'Раковина на берегу'},
  {id:'stairs', title:'Лестница без конца'}, {id:'reflection', title:'Отражение в воде'},
  {id:'scales', title:'Чаши весов'}, {id:'ship', title:'Корабль в бутылке'},
  {id:'lighthouse', title:'Маяк в тумане'}, {id:'seed', title:'Семя в земле'},
  {id:'door', title:'Дверь в саду'}, {id:'water', title:'Вода в ладонях'},
  {id:'window', title:'Силуэт у окна'}, {id:'moon', title:'Луна и отражение'},
  {id:'chair', title:'Пустой стул'}, {id:'stone', title:'Камень и перо'},
  {id:'maze', title:'Лабиринт из изгородей'}, {id:'nest', title:'Гнездо на ветке'},
  {id:'planks', title:'Мост из досок'}, {id:'rain', title:'Человек под дождём'},
  {id:'traces', title:'Следы на песке'}, {id:'lantern', title:'Фонарь в руке'},
  {id:'cloud', title:'Замок в облаках'}, {id:'distance', title:'Две фигуры на расстоянии'},
  {id:'roots', title:'Корни под землёй'}, {id:'paperboat', title:'Бумажный кораблик'},
  {id:'seaview', title:'Окно с видом на море'}, {id:'clock', title:'Часы без стрелок'},
  {id:'horizon', title:'Птица над горизонтом'}, {id:'night', title:'Мост через ночную реку'},
  {id:'wind', title:'Свеча и ветер'}, {id:'swing', title:'Дерево с качелями'},
  {id:'letter', title:'Письмо без адреса'}, {id:'page', title:'Пустая страница'}
];

const metaQuestions = ['Что уже есть?', 'Что мешает?', 'Что сделать?'];
const metaHints = ['Что может быть опорой?', 'Что тормозит, отвлекает?', 'Какой маленький шаг подсказывает карта?'];

let metaDraft = { step: 1, userQuestion: '', deck: [], selected: [], reflections: ['', '', ''] };

function metaImgCandidates(id) {
  return [`assets/meta/${id}.jpeg`, `assets/meta/${id}.jpg`, `assets/meta/${id}.png`];
}

/* Универсальный помощник: пытается несколько расширений, затем ставит заглушку ✦ */
function metaImg(paths, alt) {
  const [first, ...rest] = paths;
  return `<img class="meta-img" src="${esc(first)}" alt="${esc(alt || '')}" data-fallback='${esc(JSON.stringify(rest))}' onerror="metaImgFallback(this)">`;
}

function metaImgFallback(img) {
  let list = [];
  try { list = JSON.parse(img.dataset.fallback || '[]'); } catch (_) {}
  if (list.length) {
    img.src = list.shift();
    img.dataset.fallback = JSON.stringify(list);
    return;
  }
  const parent = img.parentElement;
  if (!parent) return;
  const alt = img.alt || '';
  img.remove();
  parent.classList.add('meta-card-placeholder');
  if (!parent.querySelector('.meta-placeholder-mark')) {
    const mark = document.createElement('span');
    mark.className = 'meta-placeholder-mark';
    mark.textContent = '✦';
    if (alt) mark.setAttribute('aria-label', alt);
    parent.appendChild(mark);
  }
}

function shuffleArr(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function resetMetaDraft() {
  metaDraft = { step: 1, userQuestion: '', deck: [], selected: [], reflections: ['', '', ''] };
}

const emotionChatPrompts = {
  joy: { context: 'Что сегодня принесло тебе радость?', next: 'Как хочется продлить или сохранить это состояние?', placeholder: 'Например: хочу запомнить этот момент', options: ['Поделиться радостью','Записать момент','Сделать ещё один шаг','Просто побыть в этом'] },
  inspiration: { context: 'Что тебя вдохновило?', next: 'Как дать этой идее место в твоём дне?', placeholder: 'Например: сделать первый набросок или шаг', options: ['Сделать набросок','Записать идею','Рассказать кому-то','Вернуться к ней позже'] },
  gratitude: { context: 'Что хочется особенно отметить или поблагодарить?', next: 'Как сохранить это тёплое чувство?', placeholder: 'Например: записать это или поделиться', options: ['Поблагодарить человека','Записать это','Поделиться теплом','Сохранить момент'] },
  calm: { context: 'Что помогло тебе почувствовать спокойствие?', next: 'Что поддержит это спокойствие дальше?', placeholder: 'Например: оставить немного времени для себя', options: ['Оставить паузу','Повторить ритуал','Сделать всё медленнее','Просто побыть'] },
  neutral: { context: 'Что сейчас происходит вокруг тебя?', next: 'Что сделает это состояние чуть яснее или легче?', placeholder: 'Можно описать любую деталь' },
  anxiety: { context: 'Что сейчас вызывает тревогу?', next: 'Что может дать тебе немного опоры?', placeholder: 'Например: пауза, разговор или маленький шаг' },
  sad: { context: 'Что сейчас особенно отзывается грустью?', next: 'Какая поддержка была бы сейчас бережной?', placeholder: 'Например: побыть не одному или дать себе время' },
  anger: { context: 'Что тебя задело или разозлило?', next: 'Что поможет безопасно прожить эту злость?', placeholder: 'Например: дистанция, движение или разговор' },
  tired: { context: 'Что больше всего забирает силы?', next: 'Что может немного тебя восстановить?', placeholder: 'Например: отдых, помощь или отмена лишнего' }
};

function metaHeader() {
  return `<div class="screen-title"><div><div class="eyebrow">Пространство образов</div><h1>Метафорические карты</h1></div><button class="add" data-page="metadiary">Мои расклады</button></div>`;
}

function metacards() {
  const step = metaDraft.step || 1;
  if (step === 2) return metaHeader() + metaDeck();
  if (step === 3 && metaDraft.selected.length >= 3) return metaHeader() + metaSpread();
  metaDraft.step = 1;
  return metaHeader() + metaIntro();
}

function metaIntro() {
  return `
    <section class="card meta-intro-card">
      <img class="meta-mascot" src="assets/happy-mascot.png" alt="Happy">
      <div class="chat-bubble happy-bubble">Привет! Здесь можно ненадолго остановиться и услышать себя через образы. Загадай вопрос — или просто позволь картам заговорить.</div>
    </section>
    <section class="card">
      <label class="meta-question-label">Твой вопрос (можно пропустить)
        <input class="input" id="meta-user-question" placeholder="Например: что меня сейчас держит?" value="${esc(metaDraft.userQuestion || '')}">
      </label>
      <button class="primary" id="meta-start">Начать</button>
    </section>`;
}

function metaDeck() {
  const selected = metaDraft.selected || [];
  const deck = (metaDraft.deck && metaDraft.deck.length) ? metaDraft.deck : metaphoricCatalog;
  const cards = deck.map(c => {
    const isSel = selected.includes(c.id);
    return `<button class="meta-card-back ${isSel ? 'is-selected' : ''}" data-meta-pick="${esc(c.id)}" aria-label="Карта" aria-pressed="${isSel ? 'true' : 'false'}">${metaImg(['assets/meta/MAC.jpeg','assets/meta/MAC.jpg','assets/meta/MAC.png'], '')}</button>`;
  }).join('');
  return `<div class="meta-deck-head"><span>Выбрано: ${selected.length} из 3</span>${selected.length ? '<button class="link" id="meta-reset">Сбросить выбор</button>' : ''}</div>
    <div class="meta-deck-grid" aria-label="Лента метафорических карт"><div class="meta-deck-track">${cards}${cards}</div></div>`;
}

function metaSpread() {
  const ids = metaDraft.selected.slice(0, 3);
  const cards = ids.map(id => metaphoricCatalog.find(c => c.id === id)).filter(Boolean);
  const items = cards.map((c, i) => `
    <div class="meta-draw-item">
      <div class="meta-card-result">${metaImg(metaImgCandidates(c.id), c.title)}</div>
      <div class="meta-draw-info">
        <h3>${esc(c.title)}</h3>
        <label class="meta-question-label">${metaQuestions[i]} <small>${metaHints[i]}</small>
          <textarea data-meta-reflection="${i}" placeholder="Можно пропустить">${esc(metaDraft.reflections[i] || '')}</textarea>
        </label>
      </div>
    </div>`).join('');
  return `<div class="meta-draw-result">${items}</div>
    <div class="meta-actions">
      <button class="primary" id="meta-save">Сохранить размышление</button>
      <button class="ghost" id="meta-talk">Поговорить об этом</button>
      <button class="ghost" id="meta-restart">Начать заново</button>
    </div>`;
}

function metadiary() {
  const draws = (state.metaDraws || []).slice().reverse();
  const head = `<div class="screen-title">
    <div><div class="eyebrow">Твои расклады</div><h1>Дневник раскладов</h1></div>
    <div style="display:flex;gap:6px">
      ${draws.length > 1 ? '<button class="ghost" id="meta-clear-all" style="padding:8px 12px;font-size:12px">Очистить</button>' : ''}
      <button class="add" data-page="metacards">← К картам</button>
    </div>
  </div>`;
  if (!draws.length) {
    return head + `<section class="card meta-empty">
      <img src="assets/happy-mascot.png" alt="Happy" style="width:100px;margin:0 auto 8px">
      <p class="muted">Пока нет сохранённых раскладов. Сделай первый — и он появится здесь.</p>
      <button class="primary" data-page="metacards" style="margin-top:10px">Сделать расклад</button>
    </section>`;
  }
  const items = draws.map(d => {
    const cards = (d.cardIds || []).map(id => metaphoricCatalog.find(c => c.id === id)).filter(Boolean);
    const thumbs = cards.map(c => `<div class="meta-diary-thumb">${metaImg(metaImgCandidates(c.id), c.title)}</div>`).join('');
    const reflections = (d.reflections || []).map((r, i) => r ? `<div class="meta-diary-reflect"><b>${metaQuestions[i] || ('Вопрос ' + (i+1))}</b><p>${esc(r)}</p></div>` : '').join('');
    return `<article class="card meta-diary-card">
      <div class="meta-diary-head">
        <small class="muted">${esc(d.date || '')}</small>
        <button class="icon-btn meta-diary-del" data-delete-draw="${esc(d.id)}" aria-label="Удалить расклад" title="Удалить">×</button>
      </div>
      ${d.userQuestion ? `<p class="meta-diary-q"><b>Вопрос:</b> ${esc(d.userQuestion)}</p>` : ''}
      <div class="meta-diary-thumbs">${thumbs}</div>
      ${reflections ? `<div class="meta-diary-reflections">${reflections}</div>` : '<p class="muted" style="font-size:12px;margin:0">Без заметок</p>'}
    </article>`;
  }).join('');
  return head + `<div class="meta-diary-list">${items}</div>`;
}

/* ---------- Модальные окна ---------- */
function modalShell(title, body) {
  return `<div class="modal-backdrop" id="modal-backdrop"><section class="modal" role="dialog" aria-modal="true"><div class="screen-title" style="padding-right:0"><h2>${title}</h2><button class="icon-btn" id="close-modal" aria-label="Закрыть">×</button></div>${body}</section></div>`;
}

function openModal(html) {
  document.querySelectorAll('.modal-backdrop').forEach(x => x.remove());
  $('#app').insertAdjacentHTML('beforeend', html);
  bindModal();
}

function closeModal() { document.querySelectorAll('.modal-backdrop').forEach(x => x.remove()); happyTargetDate = null; happyEmotionDraft = null; happyWishDraft = null; }

/* ---------- Формы ---------- */
function wishForm(w = {}) {
  const emotionsHtml = emotionGuide.map(i => { const asset = i.asset || i.key; return `<button type="button" class="emotion-choice ${w.image === 'assets/'+asset+'.png' ? 'selected' : ''}" data-form-emotion-image="assets/${asset}.png"><img src="assets/${asset}.png" alt="${i.label}"></button>`; }).join('');
  return modalShell(w.id ? 'Редактировать' : 'Новое желание', `
    <input class="input" id="f-title" placeholder="Название" value="${esc(w.title || '')}">
    <textarea id="f-description" placeholder="Почему это важно?">${esc(w.description || '')}</textarea>
    <select id="f-category">${wishCats.map(x => `<option ${x === w.category ? 'selected' : ''}>${x}</option>`).join('')}</select>
    <select id="f-status">${wishStatuses.map(x => `<option ${x === (w.status || 'Мечтаю') ? 'selected' : ''}>${x}</option>`).join('')}</select>
    <div class="wish-image-picker">
      <div class="picker-info"><span>Обложка</span><small>Фото или эмоция Happy</small><input id="f-image" type="file" accept="image/*"></div>
      <div style="position:relative;flex:none">
        <img id="f-image-preview" src="${esc(w.image || 'assets/happy-mascot.png')}" alt="Предпросмотр" style="width:72px;height:72px;border-radius:16px;object-fit:cover;margin:0;display:block">
        <button type="button" id="reset-wish-image" aria-label="Сбросить обложку" style="position:absolute;top:-6px;right:-6px;width:22px;height:22px;border-radius:50%;border:1px solid var(--line);background:#fff;box-shadow:0 2px 6px #0002;cursor:pointer;font-size:14px;line-height:1;padding:0;display:grid;place-items:center;color:var(--ink)">×</button>
      </div>
    </div>
    <div class="emotion-picker">${emotionsHtml}</div>
    <div class="modal-actions"><button class="ghost" id="cancel-modal">Отмена</button><button class="primary" style="margin:0" id="save-wish" data-id="${w.id || ''}">Сохранить</button></div>
  `);
}

function goalForm(g = {}) {
  const wishSource = g.wishId ? state.wishes.find(w => w.id === g.wishId) : null;
  const wishHtml = wishSource ? `<div class="notice"><b>Из желания:</b> ${esc(wishSource.title || '—')}</div>` : '';
  return modalShell(g.id ? 'Редактировать' : 'Новая цель', `
    <input class="input" id="g-title" placeholder="Название" value="${esc(g.title || '')}">
    <textarea id="g-description" placeholder="Описание">${esc(g.description || '')}</textarea>
    ${wishHtml}
    <select id="g-category">${goalCats.map(x => `<option ${x === g.category ? 'selected' : ''}>${x}</option>`).join('')}</select>
    <input class="input" id="g-start" type="date" value="${g.start || ''}">
    <input class="input" id="g-deadline" type="date" value="${g.deadline || ''}">
    <select id="g-status">${goalStatuses.map(x => `<option ${x === (g.status || 'План') ? 'selected' : ''}>${x}</option>`).join('')}</select>
    <div class="modal-actions"><button class="ghost" id="cancel-modal">Отмена</button><button class="primary" style="margin:0" id="save-goal" data-id="${g.id || ''}">Сохранить</button></div>
  `);
}

function goalDetail(g) {
  const rows = g.tasks.map(t => `
    <div class="item task-row ${t.done ? 'done' : ''}">
      <input class="check" type="checkbox" data-detail-task="${g.id}:${t.id}" ${t.done ? 'checked' : ''}>
      <div class="task-name">
        <h4>${esc(t.title)}</h4>
        <input class="task-due-input" type="date" data-task-due="${g.id}:${t.id}" value="${t.due || ''}" title="Срок">
      </div>
      <button class="icon-btn" data-delete-task="${g.id}:${t.id}" aria-label="Удалить шаг">×</button>
    </div>
  `).join('');
  return modalShell(esc(g.title), `
    <p class="muted">${esc(g.description || 'Без описания')}</p>
    <div class="notice"><b>${esc(g.category)}</b> · ${esc(g.status)} ${g.deadline ? '· до ' + esc(g.deadline) : ''}</div>
    <div class="section-head"><h3>Шаги</h3><button class="link" id="add-task" data-goal="${g.id}">+ Добавить</button></div>
    <div id="task-entry" class="task-entry" hidden>
      <input class="input" id="new-task-title" placeholder="Шаг" autocomplete="off">
      <input class="input task-date-input" id="new-task-due" type="date">
      <button class="primary" id="save-task" data-goal="${g.id}" style="margin:0">ОК</button>
    </div>
    ${rows || '<p class="muted">Добавь первый шаг.</p>'}
    <button class="ghost" style="width:100%;margin-top:12px" id="close-goal-detail">Закрыть</button>
  `);
}

/* ---------- Чаты ---------- */
function emotionChat(step = 1) {
  const d = happyEmotionDraft || {};
  const prompts = emotionChatPrompts[d.moodKey] || emotionChatPrompts.neutral;
  const head = `<div class="chat-head"><img src="assets/happy-mascot.png" alt="Happy"><div><span class="eyebrow">Happy</span><h2>Бережный разговор</h2></div></div>`;
  if (step === 1) return modalShell('Эмоции', `${head}<div class="chat-bubble happy-bubble">Что с тобой происходит?</div><p class="muted">${happyTargetDate ? 'Дата: ' + esc(happyTargetDate) : ''}</p><div class="chat-options">${emotionGuide.map(i => `<button class="chat-option ${d.moodKey === i.key ? 'selected' : ''}" data-chat-mood="${i.key}">${happyPortrait(i.key,'tiny')}<span>${i.label}</span></button>`).join('')}</div>`);
  if (step === 2) return modalShell('Эмоции', `${head}<div class="chat-bubble happy-bubble">${prompts.context}</div><textarea id="chat-context" placeholder="${prompts.placeholder}">${esc(d.context || '')}</textarea><button class="link" data-chat-back="1" style="display:block;margin-top:10px">← Назад</button><div class="modal-actions"><button class="ghost" data-chat-skip="3">Пропустить</button><button class="primary" data-chat-next="3" style="margin:0">Дальше</button></div>`);
  if (step === 3) return modalShell('Эмоции', `${head}<div class="chat-bubble happy-bubble">Как это ощущается?</div><div class="chat-options text-options">${['В теле','В мыслях','В отношениях','Нигде'].map(x => `<button class="chat-option ${d.body === x ? 'selected' : ''}" data-chat-body="${x}">${x}</button>`).join('')}</div><textarea id="chat-body-note" placeholder="Можно добавить оттенок или заметку">${esc(d.bodyNote || '')}</textarea><button class="link" data-chat-back="2" style="display:block;margin-top:10px">← Назад</button><div class="modal-actions"><button class="ghost" data-chat-skip="4">Пропустить</button><button class="primary" data-chat-next="4" style="margin:0">Дальше</button></div>`);
  const nextOptions = prompts.options || ['Побыть с этим','Пауза','Маленький шаг','Поддержка'];
  return modalShell('Эмоции', `${head}<div class="chat-bubble happy-bubble">${prompts.next}</div><div class="chat-options text-options">${nextOptions.map(x => `<button class="chat-option ${d.nextStep === x ? 'selected' : ''}" data-chat-nextstep="${x}">${x}</button>`).join('')}</div><textarea id="chat-note" placeholder="Опиши оттенок или важную деталь">${esc(d.note || '')}</textarea><button class="link" data-chat-back="3" style="display:block;margin-top:10px">← Назад</button><button class="primary" id="save-chat-emotion">Сохранить · +1</button>`);
}

function wishChat(step = 1) {
  const d = happyWishDraft || {};
  const head = `<div class="chat-head"><img src="assets/happy-mascot.png" alt="Happy"><div><span class="eyebrow">Happy</span><h2>Живая карточка</h2></div></div>`;
  if (step === 1) {
    const emotionsHtml = emotionGuide.map(i => { const asset = i.asset || i.key; return `<button type="button" class="emotion-choice ${d.image === 'assets/'+asset+'.png' ? 'selected' : ''}" data-chat-emotion-image="assets/${asset}.png"><img src="assets/${asset}.png" alt="${i.label}"></button>`; }).join('');
    return modalShell('Желание', `${head}<div class="chat-bubble happy-bubble">Что хочется добавить?</div><textarea id="wish-chat-title" placeholder="Название">${esc(d.title || '')}</textarea><div class="wish-image-picker"><div class="picker-info"><span>Обложка</span><small>Фото или эмоция</small><input id="wish-image" type="file" accept="image/*"></div><div style="position:relative;flex:none"><img id="wish-image-preview" src="${esc(d.image || 'assets/happy-mascot.png')}" alt="" style="width:72px;height:72px;border-radius:16px;object-fit:cover;margin:0;display:block"><button type="button" id="reset-wish-chat-image" aria-label="Сбросить обложку" style="position:absolute;top:-6px;right:-6px;width:22px;height:22px;border-radius:50%;border:1px solid var(--line);background:#fff;box-shadow:0 2px 6px #0002;cursor:pointer;font-size:14px;line-height:1;padding:0;display:grid;place-items:center;color:var(--ink)">×</button></div></div><div class="emotion-picker">${emotionsHtml}</div><button class="primary" data-wish-next="2">Дальше</button>`);
  }
  if (step === 2) return modalShell('Желание', `${head}<div class="chat-bubble happy-bubble">Почему это важно?</div><textarea id="wish-chat-description" placeholder="Образ">${esc(d.description || '')}</textarea><button class="link" data-wish-back="1" style="display:block;margin-top:10px">← Назад</button><button class="primary" data-wish-next="3">Дальше</button>`);
  return modalShell('Желание', `${head}<div class="chat-bubble happy-bubble">Куда на доске?</div><div class="chat-options text-options">${wishCats.map(x => `<button class="chat-option ${d.category === x ? 'selected' : ''}" data-wish-category="${x}">${x}</button>`).join('')}</div><button class="link" data-wish-back="2" style="display:block;margin-top:10px">← Назад</button><button class="primary" id="save-chat-wish">Зафиксировать</button>`);
}

function goalChat() {
  const g = state.goals.find(x => x.status !== 'Готово' && x.status !== 'Пауза');
  return modalShell('Цель', `<div class="chat-head"><img src="assets/happy-mascot.png" alt="Happy"><div><span class="eyebrow">Happy</span><h2>Движение</h2></div></div><div class="chat-bubble happy-bubble">Какой шаг приблизить?</div>${g ? `<p class="muted">Цель «${esc(g.title)}»</p><button class="primary" id="happy-open-goal" data-goal="${g.id}">Открыть цель</button>` : `<p class="muted">Нет целей.</p><button class="primary" id="new-goal-from-chat">Создать</button>`}`);
}

/* ---------- Бадди ---------- */
function sectionHappyDialog() {
  let quote = 'Привет!';
  let content = '';

  if (page === 'life') {
    quote = 'Как ты?';
    content = `<span class="eyebrow">Happy · календарь</span><p>Выбери одно главное состояние — оттенок можно описать словами.</p><div class="buddy-options">${emotionGuide.map(i => `<button class="buddy-choice" data-chat-mood="${i.key}">${happyPortrait(i.key,'tiny')}<span>${i.label}</span></button>`).join('')}</div><button class="buddy-link" data-buddy-start="emotion">Хочу описать это подробнее →</button>`;
  } else if (page === 'wishes') {
    quote = 'Есть мечта?';
    content = `<span class="eyebrow">Happy · желания</span><p>Какой образ хочется пригласить в свою жизнь?</p><button class="buddy-primary" data-buddy-start="wish">Заполнить карточку</button>`;
  } else if (page === 'goals') {
    quote = 'Какой шаг?';
    content = `<span class="eyebrow">Happy · цели</span><p>Какой маленький шаг хочется приблизить сегодня?</p><button class="buddy-primary" data-buddy-start="goal">Выбрать шаг</button>`;
  } else if (page === 'profile' || page === 'collection' || page === 'summaries') {
    quote = 'Твой путь';
    content = `<span class="eyebrow">Happy · коллекции</span><p>В «Коллекционных карточках» — твои достижения, в «Итогах» — эмоциональные альбомы, а в «Метафорических карточках» — расклады для размышлений.</p>`;
  } else if (page === 'metacards') {
    quote = 'Загляни внутрь';
    content = `<span class="eyebrow">Happy · метафорические карты</span><p>Выбери три карты — и позволь образам подсказать ответ. Здесь не нужно торопиться.</p>`;
  } else if (page === 'metadiary') {
    quote = 'Твои расклады';
    content = `<span class="eyebrow">Happy · дневник</span><p>Здесь собраны твои размышления над картами. Возвращайся, когда захочется перечитать.</p>`;
  } else {
    quote = 'Привет!';
    content = `<span class="eyebrow">Happy</span><p>Я всегда рядом. Можешь вернуться к своим целям или заглянуть в календарь эмоций.</p>`;
  }

  return `
    <button class="buddy-trigger" id="toggle-happy-buddy" aria-label="Твой Happy — подсказки" title="Твой Happy — подсказки">
      <img src="assets/happy-mascot.png" alt="">
      <span class="buddy-label" aria-hidden="true">Твой Happy</span>
    </button>
    <aside class="section-buddy" id="happy-buddy-panel">
      <button class="buddy-close" id="close-happy-buddy" aria-label="Закрыть">×</button>
      <div class="buddy-thought"><div class="buddy-copy">${content}<!-- Открывает Happy Assistant; движок WebLLM подключается отдельно в assistant.js. -->
      <button type="button" class="assistant-entry" data-open-assistant="webllm" aria-label="Позвать Happy для разговора"><svg class="bell-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span>Позвать Happy</span></button></div></div>
    </aside>
  `;
}

/* ---------- Рендер ---------- */
function render() {
  localStorage.setItem('happy-page', page);
  const pages = {wishes, life, goals, summaries, collection, profile, metacards, metadiary};
  const fn = pages[page] || life;
  $('#app').innerHTML = fn();
  $('#nav-root').innerHTML = navRefined();
  $('#buddy-root').innerHTML = sectionHappyDialog();
  bind();
}

/* ---------- Привязка ---------- */
function bind() {
  $$('[data-page]').forEach(b => b.onclick = () => { page = b.dataset.page; render(); });
  $('#new-goal')?.addEventListener('click', () => openModal(goalForm()));

  $$('[data-edit-wish]').forEach(b => b.onclick = () => { const w = state.wishes.find(x => x.id == b.dataset.editWish); if (w) openModal(wishForm(w)); });
  $$('[data-delete-wish]').forEach(b => b.onclick = () => { if(confirm('Удалить?')){ state.wishes = state.wishes.filter(w => w.id != b.dataset.deleteWish); save(); render(); toast('Удалено'); } });
  $$('[data-view-wish]').forEach(b => b.onclick = () => { const w = state.wishes.find(x => x.id == b.dataset.viewWish); if(w) openModal(modalShell(esc(w.title), `<div class="detail-art wish-art"><img src="${esc(w.image || 'assets/happy-mascot.png')}"></div><p>${esc(w.description || 'Без описания')}</p><p class="muted">${esc(w.category)} · ${esc(w.status)}</p><button class="primary" id="close-goal-detail">Закрыть</button>`)); });

  $$('[data-to-goal]').forEach(b => b.onclick = () => {
    const w = state.wishes.find(x => x.id == b.dataset.toGoal);
    if (!w) return;
    if (state.goals.some(g => g.wishId === w.id)) return toast('Уже создана');
    state.goals.push({id: Date.now(), title: w.title, description: w.description, category: w.category, status: 'План', start: '', deadline: '', wishId: w.id, tasks: [], created: Date.now(), rewarded: false});
    w.status = 'В процессе'; save(); unlockCards(); toast('План создан'); page = 'goals'; render();
  });

  $$('[data-edit-goal]').forEach(b => b.onclick = () => { const g = state.goals.find(x => x.id == b.dataset.editGoal); if(g) openModal(goalForm(g)); });
  $$('[data-delete-goal]').forEach(b => b.onclick = () => { if(confirm('Удалить?')){ state.goals = state.goals.filter(g => g.id != b.dataset.deleteGoal); save(); render(); toast('Удалено'); } });
  $$('[data-open-goal]').forEach(b => b.onclick = () => { const g = state.goals.find(x => x.id == b.dataset.openGoal); if(g) openModal(goalDetail(g)); });

  $('#export')?.addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], {type: 'application/json'}));
    a.download = 'happy-history.json'; a.click(); toast('Файл готов');
  });

  $('#reset-progress')?.addEventListener('click', () => {
    if (!confirm('Сбросить весь прогресс? Это необратимо.\n\nРезервная копия будет скачана на устройство.')) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], {type: 'application/json'}));
    a.download = 'happy-backup-' + Date.now() + '.json';
    a.click();
    setTimeout(() => {
      localStorage.removeItem('happy-data');
      localStorage.removeItem('happy-page');
      sessionStorage.removeItem('happy-summary-kind');
      sessionStorage.removeItem('happy-summary-offset');
      location.reload();
    }, 500);
  });

  $$('[data-day-date]').forEach(b => b.onclick = () => {
    happyTargetDate = b.dataset.dayDate;
    let existing = null;
    for (let i = state.moods.length - 1; i >= 0; i--) {
      if (state.moods[i].date === happyTargetDate) { existing = state.moods[i]; break; }
    }
    if (existing) {
      const info = moodInfo(existing);
      happyEmotionDraft = {
        moodKey: info.key,
        context: existing.text || '',
        body: existing.bodyZone || '',
        bodyNote: existing.body || '',
        nextStep: existing.nextStep || '',
        note: existing.note || ''
      };
    } else {
      happyEmotionDraft = {};
    }
    openModal(emotionChat(1));
  });
}

function bindModal() {
  const closeAndRefresh = () => { closeModal(); render(); };
  $('#close-modal')?.addEventListener('click', closeAndRefresh);
  $('#cancel-modal')?.addEventListener('click', closeAndRefresh);
  $('#close-goal-detail')?.addEventListener('click', closeAndRefresh);

  $('#reset-wish-image')?.addEventListener('click', () => {
    const img = $('#f-image-preview');
    if (img) { img.src = 'assets/happy-mascot.png'; img.dataset.image = ''; }
    $$('[data-form-emotion-image]').forEach(b => b.classList.remove('selected'));
  });

  $('#reset-wish-chat-image')?.addEventListener('click', () => {
    if (!happyWishDraft) happyWishDraft = {};
    happyWishDraft.image = '';
    const img = $('#wish-image-preview');
    if (img) img.src = 'assets/happy-mascot.png';
    $$('[data-chat-emotion-image]').forEach(b => b.classList.remove('selected'));
  });

  $('#f-image')?.addEventListener('change', async e => { if(!e.target.files?.[0]) return; const dataUrl = await resizeImage(e.target.files[0]); if(dataUrl){ $('#f-image-preview').src = dataUrl; $('#f-image-preview').dataset.image = dataUrl; } });
  $$('[data-form-emotion-image]').forEach(btn => {
    btn.onclick = () => {
      $('#f-image-preview').src = btn.dataset.formEmotionImage;
      $('#f-image-preview').dataset.image = btn.dataset.formEmotionImage;
      $$('.emotion-choice').forEach(b => b.classList.remove('selected')); btn.classList.add('selected');
    };
  });

  $('#save-wish')?.addEventListener('click', () => {
    const id = Number($('#save-wish').dataset.id) || Date.now(), title = $('#f-title').value.trim();
    if (!title) return toast('Нужно название');
    const patch = { id, title, description: $('#f-description').value, category: $('#f-category').value, status: $('#f-status').value, image: $('#f-image-preview')?.dataset.image || $('#f-image-preview')?.getAttribute('src') };
    const old = state.wishes.find(x => x.id === id);
    let earnedReward = false;
    if (old) {
      const wasDone = old.status === 'Исполнено';
      if (patch.status === 'Исполнено' && !wasDone) {
        patch.completedAt = new Date().toISOString();
        if (!old.rewarded) { old.rewarded = true; earnedReward = true; }
      }
      Object.assign(old, patch);
    } else {
      const newWish = {...patch, created: Date.now(), rewarded: false};
      if (patch.status === 'Исполнено') {
        newWish.completedAt = new Date().toISOString();
        newWish.rewarded = true;
        earnedReward = true;
      }
      state.wishes.push(newWish);
    }
    if (earnedReward) reward(3, 'желание');
    else { save(); unlockCards(); }
    closeModal(); render();
  });

  $('#save-goal')?.addEventListener('click', () => {
    const id = Number($('#save-goal').dataset.id) || Date.now(), title = $('#g-title').value.trim();
    if (!title) return toast('Нужно название');
    const patch = { id, title, description: $('#g-description').value, category: $('#g-category').value, start: $('#g-start').value, deadline: $('#g-deadline').value, status: $('#g-status').value };
    const old = state.goals.find(x => x.id === id);
    let earnedReward = false;
    let blockedByOpenTasks = false;
    if (old) {
      const wasDone = old.status === 'Готово';
      Object.assign(old, {...patch, tasks: old.tasks, rewarded: old.rewarded, created: old.created, wishId: old.wishId});
      if (patch.status === 'Готово' && !wasDone) {
        old.completedAt = new Date().toISOString();
        const allClosed = !old.tasks.length || old.tasks.every(t => t.done);
        if (!allClosed) blockedByOpenTasks = true;
        else if (!old.rewarded) { old.rewarded = true; earnedReward = true; }
      }
    } else {
      const newGoal = {...patch, tasks: [], created: Date.now(), rewarded: false};
      if (patch.status === 'Готово') {
        newGoal.completedAt = new Date().toISOString();
        newGoal.rewarded = true;
        earnedReward = true;
      }
      state.goals.push(newGoal);
    }
    if (earnedReward) reward(5, 'цель');
    else {
      save(); unlockCards();
      if (blockedByOpenTasks) toast('Есть незакрытые шаги');
    }
    closeModal(); render();
  });

  $('#add-task')?.addEventListener('click', () => { $('#task-entry').hidden = false; $('#new-task-title')?.focus(); });
  $('#save-task')?.addEventListener('click', () => {
    const gid = Number($('#save-task').dataset.goal), g = state.goals.find(x => x.id === gid);
    const title = $('#new-task-title')?.value.trim(), due = $('#new-task-due')?.value || '';
    if (!g || !title) return toast('Напиши шаг');
    g.tasks.push({id: Date.now(), title, done: false, due}); save(); unlockCards(); closeModal(); render(); setTimeout(() => openModal(goalDetail(g)), 0);
  });
  $('#new-task-title')?.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); $('#save-task')?.click(); }});

  $$('[data-detail-task]').forEach(c => c.onchange = () => {
    const [gid, tid] = c.dataset.detailTask.split(':'), g = state.goals.find(x => x.id == gid), t = g.tasks.find(x => x.id == tid);
    const was = t.done; t.done = c.checked;
    if (t.done && !was) {
      t.completedAt = new Date().toISOString();
      if (!t.rewarded) { t.rewarded = true; reward(1, 'шаг'); } else save();
      if (g.tasks.length && g.tasks.every(x => x.done) && g.status !== 'Готово') {
        g.status = 'Готово'; g.completedAt = new Date().toISOString();
        if (!g.rewarded) { g.rewarded = true; reward(5, 'цель'); }
      }
    } else if (!t.done && was) {
      delete t.completedAt;
      if (t.rewarded) { t.rewarded = false; unreward(1, 'шаг'); }
      else save();
      if (g.status === 'Готово' && g.tasks.some(x => !x.done)) {
        g.status = 'В процессе';
        delete g.completedAt;
        if (g.rewarded) { g.rewarded = false; unreward(5, 'цель'); }
      }
    }
    c.closest('.task-row')?.classList.toggle('done', t.done);
  });

  $$('[data-delete-task]').forEach(b => b.onclick = () => { if(confirm('Удалить?')){ const [gid, tid] = b.dataset.deleteTask.split(':'), g = state.goals.find(x => x.id == gid); g.tasks = g.tasks.filter(x => x.id != tid); save(); b.closest('.task-row')?.remove(); } });
  $$('[data-task-due]').forEach(inp => inp.onchange = () => { const [gid, tid] = inp.dataset.taskDue.split(':'), g = state.goals.find(x => x.id == gid), t = g.tasks.find(x => x.id == tid); t.due = inp.value; save(); toast('Срок обновлён'); });
}

/* ---------- Делегированные события ---------- */
document.addEventListener('click', e => {
  if (e.target.id === 'happy-auth-toggle') {
    happyAuthMode = happyAuthMode === 'signin' ? 'signup' : 'signin';
    render();
    return;
  }
  if (e.target.id === 'happy-signout') {
    window.happySupabase?.auth.signOut();
    return;
  }
  if (e.target.id === 'happy-auth-submit') {
    const email = $('#happy-auth-email')?.value.trim();
    const password = $('#happy-auth-password')?.value;
    if (!email || !password) return toast('Введи почту и пароль');
    if (!window.happySupabase) return toast('Supabase пока недоступен');
    e.target.disabled = true;
    const action = happyAuthMode === 'signin'
      ? window.happySupabase.auth.signInWithPassword({email, password})
      : window.happySupabase.auth.signUp({email, password, options: { emailRedirectTo: /^https?:$/.test(location.protocol) ? location.href : 'http://localhost:8000/' }});
    action.then(({data, error}) => {
      e.target.disabled = false;
      if (error) return toast(error.message);
      if (happyAuthMode === 'signup' && !data.session) toast('Проверь почту для подтверждения');
      else toast('Добро пожаловать в Happy');
    });
    return;
  }
  // Поповер Бадди
  if (e.target.closest('#toggle-happy-buddy')) {
    const trigger = document.getElementById('toggle-happy-buddy');
    document.getElementById('happy-buddy-panel').classList.toggle('is-open');
    trigger.classList.remove('is-awake');
    void trigger.offsetWidth;
    trigger.classList.add('is-awake');
    setTimeout(() => trigger.classList.remove('is-awake'), 900);
    return;
  }
  if (e.target.closest('#close-happy-buddy')) {
    document.getElementById('happy-buddy-panel').classList.remove('is-open');
    return;
  }
  if (!e.target.closest('.section-buddy') && !e.target.closest('#toggle-happy-buddy')) {
    document.getElementById('happy-buddy-panel')?.classList.remove('is-open');
  }

  const startBtn = e.target.closest('[data-buddy-start]');
  if (startBtn) {
    document.getElementById('happy-buddy-panel').classList.remove('is-open');
    const type = startBtn.dataset.buddyStart;
    if (type === 'emotion') { happyEmotionDraft = {}; openModal(emotionChat(1)); }
    if (type === 'wish') { happyWishDraft = {}; openModal(wishChat(1)); }
    if (type === 'goal') openModal(goalChat());
    return;
  }

  // Итоги
  const kindBtn = e.target.closest('[data-summary-kind]');
  if (kindBtn) { sessionStorage.setItem('happy-summary-kind', kindBtn.dataset.summaryKind); sessionStorage.setItem('happy-summary-offset', '0'); render(); return; }
  if (e.target.id === 'summary-prev' || e.target.id === 'summary-next') {
    const o = +(sessionStorage.getItem('happy-summary-offset') || 0);
    const next = o + (e.target.id === 'summary-prev' ? -1 : 1);
    if (next > 0) return;
    sessionStorage.setItem('happy-summary-offset', String(next));
    render();
    return;
  }
  if (e.target.id === 'save-reflections') {
    const kind = sessionStorage.getItem('happy-summary-kind') || 'week', offset = +(sessionStorage.getItem('happy-summary-offset') || 0), d = summaryData(kind, offset);
    state.reflections[d.key] = Object.fromEntries([...$$('[data-reflection]')].map(x => [x.dataset.reflection, x.value]));
    save(); unlockCards(); toast('Сохранено в альбом'); render(); return;
  }
  if (e.target.id === 'export-summary') {
    const kind = sessionStorage.getItem('happy-summary-kind') || 'week', offset = +(sessionStorage.getItem('happy-summary-offset') || 0), d = summaryData(kind, offset), r = state.reflections?.[d.key] || {};
    const questions = ['Что особенно запомнилось?','Что помогало справляться?','Что хочется взять с собой дальше?'];
    const md = `# ${d.label}\n\nЗадач: ${d.tasks.length}\nЦелей: ${d.goals.length}\nЖеланий: ${d.wishes.length}\nСолнышек: ${d.suns}\nЗаписей: ${d.moods.length}\n\n## Рефлексия\n${Object.entries(r).map(([i, v]) => `- ${questions[+i] || 'Вопрос ' + i}: ${v}`).join('\n')}`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([md], {type: 'text/markdown'})); a.download = 'itogi.md'; a.click(); toast('Скачано'); return;
  }

  // Коллекция
  if (e.target.id === 'close-reveal') {
    if (Array.isArray(state.collection.pending)) state.collection.pending.shift();
    else state.collection.pending = [];
    save();
    unlockCards();
    document.querySelector('#card-reveal')?.remove();
    render();
    return;
  }
  const cardEl = e.target.closest('[data-card]');
  if (cardEl && state.collection.opened[cardEl.dataset.card]) {
    const c = cardCatalog.find(x => x.id === cardEl.dataset.card);
$('#app').insertAdjacentHTML('beforeend', `<div class="modal-backdrop" id="card-detail"><section class="modal reveal-modal"><div class="collect-art art-${c.index % 6}"><img src="assets/cards/${c.id}.jpeg" alt="${esc(c.title)}" onerror="this.style.display='none';"><div style="position:absolute;inset:0;display:grid;place-items:center;font-size:48px;color:#fff;z-index:-1">✦</div></div><h2>${esc(c.title)}</h2><p>${esc(cardMessages[c.id])}</p><button class="ghost" style="width:100%;margin-top:12px" data-close-card>Закрыть</button></section></div>`);    return;
  }
  if (e.target.matches('[data-close-card]')) { document.querySelector('#card-detail')?.remove(); return; }

  // Эмоции
  const moodBtn = e.target.closest('[data-chat-mood]');
  if (moodBtn) {
    document.getElementById('happy-buddy-panel')?.classList.remove('is-open');
    happyEmotionDraft = {...(happyEmotionDraft||{}), moodKey: moodBtn.dataset.chatMood};
    openModal(emotionChat(2));
    return;
  }
  const nextBtn = e.target.closest('[data-chat-next]');
  if (nextBtn) { const s = Number(nextBtn.dataset.chatNext); if(s===3) happyEmotionDraft.context = $('#chat-context')?.value.trim() || ''; if(s===4) happyEmotionDraft.bodyNote = $('#chat-body-note')?.value.trim() || ''; openModal(emotionChat(s)); return; }
  const skipBtn = e.target.closest('[data-chat-skip]');
  if (skipBtn) { const s = Number(skipBtn.dataset.chatSkip); if(s===3) happyEmotionDraft.context = $('#chat-context')?.value.trim() || ''; if(s===4) happyEmotionDraft.bodyNote = $('#chat-body-note')?.value.trim() || ''; openModal(emotionChat(s)); return; }
  const backBtn = e.target.closest('[data-chat-back]');
  if (backBtn) {
    const s = Number(backBtn.dataset.chatBack);
    if (s === 1) happyEmotionDraft.context = $('#chat-context')?.value.trim() || '';
    if (s === 2) happyEmotionDraft.bodyNote = $('#chat-body-note')?.value.trim() || '';
    if (s === 3) happyEmotionDraft.note = $('#chat-note')?.value.trim() || '';
    openModal(emotionChat(s));
    return;
  }
  const bodyBtn = e.target.closest('[data-chat-body]');
  if (bodyBtn) { $$('[data-chat-body]').forEach(x => x.classList.remove('selected')); bodyBtn.classList.add('selected'); happyEmotionDraft.body = bodyBtn.dataset.chatBody; return; }
  const stepBtn = e.target.closest('[data-chat-nextstep]');
  if (stepBtn) { $$('[data-chat-nextstep]').forEach(x => x.classList.remove('selected')); stepBtn.classList.add('selected'); happyEmotionDraft.nextStep = stepBtn.dataset.chatNextstep; return; }
  if (e.target.id === 'save-chat-emotion') {
    const d = happyEmotionDraft || {}, note = $('#chat-note')?.value.trim() || '', info = emotionGuide.find(x => x.key === d.moodKey) || emotionGuide[2];
    const date = happyTargetDate || new Date().toLocaleDateString('ru-RU');
    const entry = { mood: info.label, moodKey: info.key, text: d.context || note || '', body: d.bodyNote || '', bodyZone: d.body || '', nextStep: d.nextStep || '', note, date, source: 'Happy' };
    const existingIndex = state.moods.findIndex(m => m.date === date);
    if (existingIndex >= 0) {
      state.moods[existingIndex] = { ...state.moods[existingIndex], ...entry };
      for (let i = state.moods.length - 1; i > existingIndex; i--) {
        if (state.moods[i].date === date) state.moods.splice(i, 1);
      }
      save(); unlockCards(); closeModal(); toast('Обновлено'); render(); return;
    }
    state.moods.push(entry);
    save(); closeModal(); reward(1, 'эмоция'); render(); return;
  }

  const chatEmotionBtn = e.target.closest('[data-chat-emotion-image]');
  if (chatEmotionBtn) { if(!happyWishDraft) happyWishDraft = {}; happyWishDraft.image = chatEmotionBtn.dataset.chatEmotionImage; $('#wish-image-preview').src = happyWishDraft.image; $$('.emotion-choice').forEach(b => b.classList.remove('selected')); chatEmotionBtn.classList.add('selected'); return; }

  // Желания
  const wishNext = e.target.closest('[data-wish-next]');
  if (wishNext) { const s = Number(wishNext.dataset.wishNext); if(!happyWishDraft) happyWishDraft = {}; if(s===2) happyWishDraft.title = $('#wish-chat-title')?.value.trim() || ''; if(s===3) happyWishDraft.description = $('#wish-chat-description')?.value.trim() || ''; openModal(wishChat(s)); return; }
  const wishBackBtn = e.target.closest('[data-wish-back]');
  if (wishBackBtn) {
    const s = Number(wishBackBtn.dataset.wishBack);
    if (s === 1) happyWishDraft.description = $('#wish-chat-description')?.value.trim() || '';
    openModal(wishChat(s));
    return;
  }
  const wishCat = e.target.closest('[data-wish-category]');
  if (wishCat) { if(!happyWishDraft) happyWishDraft = {}; happyWishDraft.category = wishCat.dataset.wishCategory; $$('[data-wish-category]').forEach(x => x.classList.toggle('selected', x === wishCat)); return; }
  if (e.target.id === 'save-chat-wish') {
    const d = happyWishDraft || {}; if(!d.title) return toast('Добавь название');
    state.wishes.push({ id: Date.now(), title: d.title, description: d.description || '', category: d.category || 'Другое', status: 'Мечтаю', image: d.image || 'assets/happy-mascot.png', created: Date.now(), rewarded: false });
    save(); unlockCards(); happyWishDraft = null; closeModal(); toast('Сохранено'); render(); return;
  }

  // Цели из чата
  if (e.target.id === 'happy-open-goal') { const g = state.goals.find(x => x.id == e.target.dataset.goal); if(g) openModal(goalDetail(g)); return; }
  if (e.target.id === 'new-goal-from-chat') { closeModal(); openModal(goalForm()); return; }

  // ==================== Метафорические карты ====================
  if (e.target.id === 'meta-start') {
    metaDraft.userQuestion = $('#meta-user-question')?.value.trim() || '';
    metaDraft.deck = shuffleArr(metaphoricCatalog.slice());
    metaDraft.selected = [];
    metaDraft.reflections = ['', '', ''];
    metaDraft.step = 2;
    render();
    return;
  }
  if (e.target.id === 'meta-reset') {
    metaDraft.selected = [];
    render();
    return;
  }
  const pickEl = e.target.closest('[data-meta-pick]');
  if (pickEl) {
    const id = pickEl.dataset.metaPick;
    if (metaDraft.selected.includes(id) || metaDraft.selected.length >= 3) return;
    metaDraft.selected.push(id);
    render();
    if (metaDraft.selected.length === 3) {
      setTimeout(() => {
        if (page === 'metacards' && metaDraft.selected.length === 3) {
          metaDraft.step = 3;
          render();
        }
      }, 380);
    }
    return;
  }
  if (e.target.id === 'meta-restart') {
    resetMetaDraft();
    render();
    return;
  }

  // Удаление одного расклада
  const delDraw = e.target.closest('[data-delete-draw]');
  if (delDraw) {
    const id = delDraw.dataset.deleteDraw;
    if (!confirm('Удалить этот расклад? Восстановить его будет нельзя.')) return;
    state.metaDraws = (state.metaDraws || []).filter(d => String(d.id) !== String(id));
    save();
    render();
    toast('Расклад удалён');
    return;
  }

  // Очистить все расклады
  if (e.target.id === 'meta-clear-all') {
    if (!confirm('Удалить все сохранённые расклады? Это необратимо.')) return;
    state.metaDraws = [];
    save();
    render();
    toast('Дневник очищен');
    return;
  }

  if (e.target.id === 'meta-save') {
    const refs = ['', '', ''];
    $$('[data-meta-reflection]').forEach(t => {
      const i = +t.dataset.metaReflection;
      if (i >= 0 && i < 3) refs[i] = t.value.trim();
    });
    const draw = {
      id: Date.now(),
      date: new Date().toLocaleDateString('ru-RU'),
      userQuestion: metaDraft.userQuestion || '',
      cardIds: metaDraft.selected.slice(0, 3),
      reflections: refs
    };
    if (!Array.isArray(state.metaDraws)) state.metaDraws = [];
    state.metaDraws.push(draw);
    save();
    resetMetaDraft();
    page = 'metadiary';
    render();
    toast('Расклад сохранён');
    return;
  }
  if (e.target.id === 'meta-talk') {
    resetMetaDraft();
    render();
    happyEmotionDraft = {};
    openModal(emotionChat(1));
    return;
  }
});

document.addEventListener('change', async e => {
  if (e.target.id !== 'wish-image' || !e.target.files?.[0]) return;
  const dataUrl = await resizeImage(e.target.files[0]); if(!dataUrl) return;
  if(!happyWishDraft) happyWishDraft = {}; happyWishDraft.image = dataUrl; $('#wish-image-preview').src = dataUrl;
});

/* Живое сохранение размышлений по метафорическим картам */
document.addEventListener('input', e => {
  if (e.target.matches('[data-meta-reflection]')) {
    const i = +e.target.dataset.metaReflection;
    if (!Array.isArray(metaDraft.reflections)) metaDraft.reflections = ['', '', ''];
    if (i >= 0 && i < 3) metaDraft.reflections[i] = e.target.value;
  }
});

document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModal(); document.getElementById('happy-buddy-panel')?.classList.remove('is-open'); } });
document.addEventListener('mousedown', e => { if (e.target.id === 'modal-backdrop') closeModal(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
if (migrated) save();
render();
happyCloudInit();
