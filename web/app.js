// Доска: берёт состояние целиком, рисует открытую вкладку, любую правку шлёт командой и рисует ответ.
import { drag, dragCards } from './drag.js';
import { drawGantt, wireGantt } from './gantt.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = n => String(Math.round(n * 10) / 10).replace('.', ',');
const COLS = { backlog: 'Бэклог', todo: 'Взяли', doing: 'Делаем', review: 'Проверяем', demo: 'Демо', done: 'Готово', dropped: 'Не делаем' };
const KINDS = { idea: 'идея', task: 'дело', bug: 'проблема' };
const MARKS = { milestone: 'веха', release: 'релиз' };
const TABS = ['sprint', 'gantt', 'marks'];

let S = null; // состояние проекта с сервера
let project = '';
let tab = 'sprint';
let opened = null; // номер задачи в открытом окне
let zoom = Number(localStorage.zoom) || 34;

const task = id => S.tasks.find(t => t.id === id);
const count = (n, one, few, many) =>
  `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 > 20) ? few : many}`;
const tasksWord = n => count(n, 'задача', 'задачи', 'задач');
const day = iso => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
const moment = iso => new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Связь с сервером

function online(yes) { $('#offline').hidden = yes; }

async function get(path) {
  const r = await fetch(`${path}${path.includes('?') ? '&' : '?'}p=${encodeURIComponent(project)}`);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}

/** Отправить команду. Вернёт null, если сервер отказал (почему, увидит автор). */
async function send(cmd, args = {}) {
  try {
    const r = await fetch(`/api/do?p=${encodeURIComponent(project)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd, args }),
    });
    const data = await r.json();
    online(true);
    if (!r.ok) {
      toast(data.error);
      await load();
      return null;
    }
    S = data.state;
    render();
    return { result: data.result };
  } catch {
    online(false);
    render();
    return null;
  }
}

async function load(fresh = false) {
  const old = fresh && S?.project === project ? new Map(S.tasks.map(t => [t.id, t.updated_at])) : null;
  S = await get('/api/state');
  render();
  if (!old) return;
  // Подсветить то, что поменял кто-то другой.
  for (const t of S.tasks)
    if (old.get(t.id) !== t.updated_at)
      document.querySelectorAll(`.view:not([hidden]) .card[data-id="${t.id}"]`).forEach(c => c.classList.add('fresh'));
}

async function poll() {
  try {
    if (project && !drag.on && !document.hidden) {
      const { rev } = await get('/api/rev');
      online(true);
      if (rev !== S?.rev && !drag.on) await load(true);
    }
  } catch (e) {
    if (e instanceof TypeError) online(false);
  }
  setTimeout(poll, 1500);
}

let toastTimer = 0;
function toast(text, label, act) {
  const el = $('#toast');
  el.textContent = text;
  if (label) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => { el.hidden = true; act(); };
    el.append(b);
  }
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 6000);
}

// Карточка

function guess(t) {
  if (t.col === 'done') return t.spent ? `ушло ${num(t.spent)} ч` : '';
  if (t.est.from === 'none') return '';
  return t.est.from === 'hand' ? `${num(t.est.hours)} ч` : `похожие ${num(t.est.low)}-${num(t.est.high)} ч`;
}

function card(t) {
  const marks = [
    ['', `#${t.id}`], ['', guess(t)], ['', t.tags],
    ['asks', t.question && (t.col === 'demo' ? 'посмотри' : 'ждёт автора')],
    ['wait', t.waits.length && t.col !== 'done' && `ждёт ${t.waits.map(i => `#${i}`).join(', ')}`],
    ['sudden', t.surprise && 'внезапно'],
    ['back', t.bounced && `возвращалась${t.bounced > 1 ? ` ×${t.bounced}` : ''}`],
    ['who', t.assignee],
  ].filter(m => m[1]).map(([c, text]) => `<span class="${c}">${esc(text)}</span>`).join('');
  return `<article class="card ${t.kind} ${t.col === 'done' ? 'closed' : ''}" data-id="${t.id}" tabindex="0">${esc(t.title)}<div class="meta">${marks}</div></article>`;
}

function total(tasks) {
  const known = tasks.filter(t => t.est.from !== 'none');
  const blank = tasks.length - known.length;
  return [
    tasksWord(tasks.length),
    known.length && `примерно ${num(known.reduce((s, t) => s + t.est.hours, 0))} ч`,
    blank && `без оценки ${blank}`,
  ].filter(Boolean).join(', ');
}

// Вкладки

function fill(input, value) { if (document.activeElement !== input) input.value = value; }

function drawSprint() {
  const words = $('#search').value.trim().toLowerCase();
  const kind = $('#kind').value;
  const backlog = S.tasks.filter(t => t.col === 'backlog');
  const seen = backlog.filter(t => (!kind || t.kind === kind) && `#${t.id} ${t.title} ${t.tags} ${t.body}`.toLowerCase().includes(words));
  $('#backlog-count').textContent = seen.length === backlog.length ? backlog.length : `${seen.length} из ${backlog.length}`;
  $('#backlog-list').dataset.empty = backlog.length ? 'Ничего не нашлось' : 'Идей пока нет';
  $('#backlog-list').innerHTML = seen.map(card).join('');

  const planning = S.sprint.state === 'plan';
  $('#plan').hidden = !planning;
  $('#kanban').hidden = planning;
  const mine = S.tasks.filter(t => t.sprint_id === S.sprint.id);
  for (const list of document.querySelectorAll(`${planning ? '#plan' : '#kanban'} [data-list]`))
    list.innerHTML = mine.filter(t => t.col === list.dataset.list).map(card).join('');
  for (const b of document.querySelectorAll('[data-count]'))
    b.textContent = mine.filter(t => t.col === b.dataset.count).length || '';

  $('#kanban .cols').classList.toggle('no-demo', !mine.some(t => t.col === 'demo'));

  if (planning) {
    const last = S.past[0];
    $('#last').innerHTML = last ? `<b>${esc(last.name)}</b> закончен ${day(last.finished_at)}: ${results(last.report)}.` : '';
    fill($('#sprint-name'), S.sprint.name);
    fill($('#sprint-goal'), S.sprint.goal);
    $('#plan-sum').textContent = mine.length ? total(mine) : 'Пока ни одной задачи.';
    $('#start').disabled = !mine.length;
  } else {
    const done = mine.filter(t => t.col === 'done').length;
    $('#live-name').textContent = S.sprint.name;
    $('#live-goal').textContent = S.sprint.goal;
    $('#live-bar i').style.width = `${mine.length ? (done / mine.length) * 100 : 0}%`;
    $('#live-sum').textContent = `готово ${done} из ${mine.length}`;
  }
}

const results = r => [
  `готово ${r.done}`, r.left && `не успели ${r.left}`, r.surprise && `внезапных ${r.surprise}`, r.spent && `ушло примерно ${num(r.spent)} ч`,
].filter(Boolean).join(', ');

function drawMarks() {
  const box = $('#m-cols');
  const rolled = new Map([...box.querySelectorAll('[data-drop]')].map(c => [c.dataset.drop, c.querySelector('.list').scrollTop]));
  const side = box.scrollLeft;
  const draft = box.querySelector('.m-new');
  const list = (id, empty) => {
    const mine = S.tasks.filter(t => t.milestone_id === id && t.col !== 'dropped' && (id !== null || t.col !== 'done'));
    mine.sort((a, b) => (a.col === 'done') - (b.col === 'done'));
    return `<div class="list" data-empty="${empty}">${mine.map(card).join('')}</div>`;
  };
  box.innerHTML = `<section class="col" data-drop="ms:"><h2>Без вехи</h2>${list(null, 'Всё разложено')}</section>`
    + S.milestones.map(m => `<section class="col ${m.done_at ? 'reached' : ''}" data-drop="ms:${m.id}">
      <div class="m-head"><small>${MARKS[m.kind]}${m.done_at ? `, ${m.kind === 'release' ? 'выпущен' : 'достигнута'} ${day(m.done_at)}` : ''}</small>
        <h2>${esc(m.name)}</h2>${m.goal ? `<p>${esc(m.goal)}</p>` : ''}
        <div class="bar"><i style="width:${m.total ? (m.done / m.total) * 100 : 0}%"></i></div>
        <small>${[
          `готово ${m.done} из ${m.total}`, m.hours && `осталось примерно ${num(m.hours)} ч`, m.unknown && `без оценки ${m.unknown}`,
          m.longest && `самая длинная цепочка ${m.unknown ? 'от ' : ''}${num(m.longest)} ч`,
        ].filter(Boolean).join(', ')}</small>
        <div class="m-tools"><button class="quiet" data-ms-shift="${m.id},-1" aria-label="Раньше">←</button><button class="quiet" data-ms-shift="${m.id},1" aria-label="Позже">→</button>
          <button class="quiet" data-ms-edit="${m.id}">Изменить</button>
          <button class="quiet" data-ms-done="${m.id}">${m.done_at ? 'Вернуть в работу' : m.kind === 'release' ? 'Выпустить' : 'Достигнута'}</button></div>
      </div>${list(m.id, 'Перетащи сюда задачи')}</section>`).join('');
  if (draft) box.append(draft);
  else {
    box.insertAdjacentHTML('beforeend', `<form class="m-new"><h2>Новая веха или релиз</h2>
      <label>Название<input name="name" required autocomplete="off"></label>
      <label>Что будет, когда дойдём<input name="goal" autocomplete="off"></label>
      <select name="kind" aria-label="Вид"><option value="milestone">веха</option><option value="release">релиз</option></select>
      <button class="main">Добавить</button></form>`);
  }
  box.scrollLeft = side;
  for (const c of box.querySelectorAll('[data-drop]')) c.querySelector('.list').scrollTop = rolled.get(c.dataset.drop) ?? 0;
}

function render() {
  if (!S) return;
  const focus = document.activeElement?.closest?.('.card')?.dataset.id;
  document.title = `${$('#project').selectedOptions[0]?.textContent ?? ''} · LightVPM`;
  for (const t of TABS) $(`#${t}`).hidden = t !== tab;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  const asks = S.tasks.filter(t => t.question).length;
  $('#inbox').hidden = !asks;
  $('#inbox').textContent = `Ждут тебя: ${asks}`;
  if (tab === 'sprint') drawSprint();
  if (tab === 'marks') drawMarks();
  if (tab === 'gantt') {
    document.querySelectorAll('[data-zoom]').forEach(b => b.classList.toggle('on', Number(b.dataset.zoom) === zoom));
    drawGantt($('#g-scroll'), S, { px: zoom, all: $('#g-all').checked });
  }
  if (focus) $(`.view:not([hidden]) .card[data-id="${focus}"]`)?.focus({ preventScroll: true });
  if (opened && $('#task').open) drawTask();
}

// Окно задачи. Каждое поле сохраняется само, когда из него вышли.

const options = (all, now) => Object.entries(all)
  .map(([v, label]) => `<option value="${v}" ${v === String(now ?? '') ? 'selected' : ''}>${esc(label)}</option>`).join('');

function openTask(id) {
  opened = id;
  $('#box').close();
  $('#task').innerHTML = `
    <div class="d-top"><span>#${id}</span><textarea data-field="title" rows="1" aria-label="Название"></textarea><button class="quiet" data-close>Закрыть</button></div>
    <div class="d-grid"><div class="d-main">
      <div data-part="question"></div>
      <label>Описание<textarea data-field="body" rows="6"></textarea></label>
      <div><b>Ждёт</b><div class="chips" data-part="waits"></div>
        <form class="line" data-tie="waits"><input list="all-tasks" placeholder="Номер или название" aria-label="Какую задачу ждёт"><button>Добавить</button></form></div>
      <div><b>Держит</b><div class="chips" data-part="holds"></div>
        <form class="line" data-tie="holds"><input list="all-tasks" placeholder="Номер или название" aria-label="Какую задачу держит"><button>Добавить</button></form></div>
      <form class="line" data-note><input placeholder="Заметка в историю" aria-label="Заметка"><button>Записать</button></form>
      <ul class="past" data-part="past"></ul>
    </div><div class="d-side">
      <label>Где<select data-col></select></label>
      <label>Вид<select data-field="kind">${options(KINDS)}</select></label>
      <label>Кто делает<input data-field="assignee" list="people" autocomplete="off"></label>
      <label>Метки, через запятую<input data-field="tags" autocomplete="off"></label>
      <label>Прикидка, часов<input data-field="hours" inputmode="decimal" autocomplete="off"></label>
      <label>Ушло, часов<input data-field="spent" inputmode="decimal" autocomplete="off"></label>
      <label>Веха<select data-field="milestone_id"></select></label>
      <label>Чья идея<input data-field="author" list="people" autocomplete="off"></label>
    </div></div>
    <datalist id="all-tasks"></datalist><datalist id="people"></datalist>
    <div class="d-foot"><button class="quiet" data-drop-task>Не делаем</button></div>`;
  drawTask();
  if (!$('#task').open) $('#task').showModal();
}

async function drawTask() {
  const box = $('#task');
  const t = task(opened);
  if (!t) return box.close();
  const part = name => box.querySelector(`[data-part="${name}"]`);
  box.querySelector('[data-field="milestone_id"]').innerHTML =
    options({ '': 'нет', ...Object.fromEntries(S.milestones.map(m => [m.id, m.name])) }, t.milestone_id);
  const plan = S.sprint.state === 'plan';
  const where = Object.fromEntries(Object.entries(COLS).filter(([c]) => c === t.col || !(plan && ['doing', 'review', 'demo'].includes(c))));
  box.querySelector('[data-col]').innerHTML = options(where, t.col);
  for (const f of box.querySelectorAll('[data-field]')) fill(f, t[f.dataset.field] || '');
  box.querySelector('[data-field="hours"]').placeholder =
    t.est.from === 'similar' ? `похожие ${num(t.est.low)}-${num(t.est.high)}` : 'не знаю';
  if (!part('question').contains(document.activeElement))
    part('question').innerHTML = t.question ? `<form class="question" data-answer><b>${t.col === 'demo' ? 'Посмотри и скажи' : 'Вопрос автору'}</b><span>${esc(t.question)}</span>
      <div class="line"><input placeholder="Ответ" aria-label="Ответ"><button class="main">Ответить</button>${
        t.col === 'demo' ? '<button value="accept">Принимаю</button>' : ''}</div></form>` : '';
  const chip = (id, cut) => {
    const x = task(id);
    return `<span class="chip"><button data-open="${id}" class="${['done', 'dropped'].includes(x.col) ? 'off' : ''}">#${id} ${esc(x.title)}</button><button data-cut="${cut}" aria-label="Убрать связь с #${id}">×</button></span>`;
  };
  part('waits').innerHTML = S.deps.filter(d => d.blocked === t.id).map(d => chip(d.blocker, `${d.blocker},${t.id}`)).join('');
  part('holds').innerHTML = S.deps.filter(d => d.blocker === t.id).map(d => chip(d.blocked, `${t.id},${d.blocked}`)).join('');
  $('#all-tasks').innerHTML = S.tasks.filter(x => x.id !== t.id && x.col !== 'dropped').map(x => `<option value="#${x.id} ${esc(x.title)}">`).join('');
  $('#people').innerHTML = S.people.map(p => `<option value="${esc(p)}">`).join('');
  box.querySelector('[data-drop-task]').hidden = t.col === 'dropped';
  const id = opened;
  const past = await get(`/api/history?id=${id}`).catch(() => []);
  if (opened !== id || !box.open) return;
  part('past').innerHTML = past.map(h =>
    `<li class="${h.kind === 'question' ? 'question-line' : h.kind}">${moment(h.at)} ${esc(h.who)}: ${esc(h.text)}</li>`).join('');
}

/** «#12 Название», «12» или кусок названия. */
function findTask(text) {
  const n = Number(text.match(/^#?(\d+)/)?.[1]);
  if (task(n)) return n;
  const hits = S.tasks.filter(t => t.col !== 'dropped' && t.title.toLowerCase().includes(text.trim().toLowerCase()));
  if (text.trim() && hits.length === 1) return hits[0].id;
  toast(hits.length > 1 ? 'Подходит несколько, выбери из списка' : 'Такой задачи нет');
  return null;
}

async function dropTask(id) {
  const from = task(id).col;
  $('#task').close();
  if (await send('move', { id, col: 'dropped' }))
    toast(`#${id} отложена в «Не делаем»`, 'Вернуть', () => send('move', { id, col: from === 'done' ? 'done' : 'backlog' }));
}

async function moveTask(id, col, spot = {}) {
  const r = await send('move', { id, col, ...spot });
  if (r?.result.length) toast(`#${id} ещё ждёт ${r.result.map(i => `#${i}`).join(', ')}`);
}

async function cut(blocker, blocked) {
  if (await send('unblock', { blocker, blocked }))
    toast(`#${blocked} больше не ждёт #${blocker}`, 'Вернуть связь', () => send('block', { blocker, blocked }));
}

// Малые окна

function openBox(html) {
  $('#box').innerHTML = html;
  if (!$('#box').open) $('#box').showModal();
}
const closing = '<div class="d-foot"><span class="grow"></span><button class="quiet" data-close>Закрыть</button></div>';

function openInbox() {
  openBox(`<h1>Ждут тебя</h1><div class="stack" style="margin-top:14px">${S.tasks.filter(t => t.question).map(t =>
    `<div class="item"><button data-open="${t.id}"><b>#${t.id} ${esc(t.title)}</b><br>${esc(t.question)}</button></div>`).join('')}</div>${closing}`);
}

function openArchive() {
  const row = t => `<div class="item"><button data-open="${t.id}">#${t.id} ${esc(t.title)}</button>${
    t.col === 'dropped' ? `<button class="quiet" data-restore="${t.id}">Вернуть</button>` : ''}</div>`;
  const block = (title, about, tasks) => `<div><h2>${esc(title)}</h2><p style="color:var(--soft)">${esc(about)}</p></div>${tasks.map(row).join('')}`;
  const loose = S.tasks.filter(t => t.col === 'done' && !t.sprint_id);
  const dropped = S.tasks.filter(t => t.col === 'dropped');
  const parts = [
    ...S.past.map(s => block(s.name, `${day(s.started_at)}, ${results(s.report)}. ${s.goal}`, S.tasks.filter(t => t.sprint_id === s.id))),
    loose.length && block('Сделано между спринтами', '', loose),
    dropped.length && block('Не делаем', '', dropped),
  ].filter(Boolean);
  openBox(`<h1>Архив</h1><div class="stack" style="margin-top:14px">${parts.join('') || '<p>Пока пусто.</p>'}</div>${closing}`);
}

function openFinish() {
  const mine = S.tasks.filter(t => t.sprint_id === S.sprint.id);
  const left = mine.filter(t => t.col !== 'done');
  openBox(`<h1>Закончить «${esc(S.sprint.name)}»?</h1>
    <p style="margin-top:10px">Готово ${mine.length - left.length} из ${mine.length}.${left.length ? ` Что делать с остальными (${left.length})?` : ''}</p>
    <div class="d-foot">${left.length
      ? '<button class="main" data-finish="backlog">Вернуть в бэклог</button><button data-finish="next">Взять в следующий</button>'
      : '<button class="main" data-finish="backlog">Закончить</button>'}
      <span class="grow"></span><button class="quiet" data-close>Ещё поработаем</button></div>`);
}

function openMilestone(id) {
  const m = S.milestones.find(x => x.id === id);
  openBox(`<form class="stack" data-ms-form="${id}"><label>Название<input name="name" required value="${esc(m.name)}"></label>
    <label>Что будет, когда дойдём<textarea name="goal" rows="3">${esc(m.goal)}</textarea></label>
    <label>Вид<select name="kind">${options(MARKS, m.kind)}</select></label>
    <div class="d-foot"><button class="main">Сохранить</button><button type="button" data-close>Отмена</button><span class="grow"></span>
      <button type="button" class="quiet" data-ms-delete="${id}">Убрать, задачи оставить</button></div></form>`);
}

// События

document.addEventListener('click', e => {
  const on = sel => e.target.closest(sel);
  let el;
  if (e.target.matches('dialog')) return e.target.close();
  if ((el = on('[data-close]'))) return el.closest('dialog').close();
  if ((el = on('[data-tab]'))) return void (location.hash = `${project}/${el.dataset.tab}`);
  if ((el = on('[data-restore]'))) return void send('move', { id: Number(el.dataset.restore), col: 'backlog' }).then(openArchive);
  if ((el = on('dialog [data-cut]'))) return void cut(...el.dataset.cut.split(',').map(Number));
  if ((el = on('[data-drop-task]'))) return void dropTask(opened);
  if ((el = on('[data-finish]'))) return $('#box').close(), void send('sprintFinish', { rest: el.dataset.finish });
  if ((el = on('[data-zoom]'))) { zoom = Number(el.dataset.zoom); localStorage.zoom = zoom; return render(); }
  if ((el = on('[data-ms-shift]'))) { const [id, by] = el.dataset.msShift.split(',').map(Number); return void send('milestoneShift', { id, by }); }
  if ((el = on('[data-ms-edit]'))) return openMilestone(Number(el.dataset.msEdit));
  if ((el = on('[data-ms-delete]'))) return $('#box').close(), void send('milestoneDelete', { id: Number(el.dataset.msDelete) });
  if ((el = on('[data-ms-done]'))) {
    const m = S.milestones.find(x => x.id === Number(el.dataset.msDone));
    const open = m.total - m.done;
    return void send('milestoneDone', { id: m.id, done: !m.done_at }).then(r => {
      if (r && !m.done_at && open) toast(`Закрыто, хотя осталось: ${tasksWord(open)}`, 'Вернуть', () => send('milestoneDone', { id: m.id, done: false }));
    });
  }
  if ((el = on('[data-open]'))) return openTask(Number(el.dataset.open));
  if ((el = on('.card'))) return openTask(Number(el.dataset.id));
});

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('.card')) openTask(Number(e.target.dataset.id));
});

document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.field) {
    const [id, name] = [opened, el.dataset.field];
    send('edit', { id, fields: { [name]: el.value } });
  } else if ('col' in el.dataset) {
    if (el.value === 'dropped') dropTask(opened);
    else moveTask(opened, el.value);
  } else if (el.id === 'sprint-name') send('sprintEdit', { fields: { name: el.value } });
  else if (el.id === 'sprint-goal') send('sprintEdit', { fields: { goal: el.value } });
  else if (el.id === 'project') location.hash = `${el.value}/${tab}`;
  else if (el.id === 'g-all') render();
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  const input = form.querySelector('input');
  const text = input.value.trim();
  if (form.id === 'quick') {
    if (text && await send('add', { title: text, fields: { kind: 'idea' } })) input.value = '';
  } else if ('answer' in form.dataset) {
    const id = opened;
    input.blur();
    if (text) await send('answer', { id, text });
    if (e.submitter?.value === 'accept') await moveTask(id, 'done');
  } else if ('note' in form.dataset) {
    if (text && await send('note', { id: opened, text })) input.value = '';
  } else if (form.dataset.tie) {
    const other = text && findTask(text);
    if (!other) return;
    const args = form.dataset.tie === 'waits' ? { blocker: other, blocked: opened } : { blocker: opened, blocked: other };
    if (await send('block', args)) input.value = '';
  } else if (form.matches('.m-new')) {
    if (await send('milestoneAdd', { fields: Object.fromEntries(new FormData(form)) })) form.reset();
  } else if (form.dataset.msForm) {
    if (await send('milestoneEdit', { id: Number(form.dataset.msForm), fields: Object.fromEntries(new FormData(form)) })) $('#box').close();
  }
});

addEventListener('resize', () => { if (tab === 'gantt' && !drag.on) render(); });
$('#search').addEventListener('input', render);
$('#kind').addEventListener('input', render);
$('#inbox').addEventListener('click', openInbox);
$('#archive').addEventListener('click', openArchive);
$('#finish').addEventListener('click', openFinish);
$('#start').addEventListener('click', () => send('sprintStart'));
$('#task').addEventListener('close', () => { opened = null; });

dragCards((id, where, spot) => {
  const [what, to] = where.split(':');
  if (what === 'col') moveTask(id, to, spot);
  else if ((task(id).milestone_id ?? '') !== (to ? Number(to) : '')) send('edit', { id, fields: { milestone_id: to } });
  else render();
});
wireGantt($('#g-scroll'), () => ({
  state: S, px: zoom, cut, redraw: render,
  resize: (id, hours) => send('edit', { id, fields: { hours } }),
  tie: (blocker, blocked) => send('block', { blocker, blocked }),
}));

async function route() {
  const [p, t] = location.hash.slice(1).split('/');
  const keys = [...$('#project').options].map(o => o.value);
  const next = keys.includes(p) ? p : keys.includes(localStorage.project) ? localStorage.project : keys[0];
  tab = TABS.includes(t) ? t : 'sprint';
  if (next === project && S) return render();
  project = localStorage.project = $('#project').value = next;
  await load();
}
addEventListener('hashchange', () => route().catch(() => online(false)));

const known = await get('/api/projects');
$('#project').innerHTML = known.map(p => `<option value="${esc(p.key)}">${esc(p.name)}</option>`).join('');
if (known.length) await route();
else toast('Проектов пока нет. В папке проекта: node lvpm.ts init --key имя');
poll();
