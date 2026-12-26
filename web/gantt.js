// Gantt: what comes after what, in hours from now. The server works out the order (chain in store.ts), here is the picture and the mouse.
import { drag, swallowClick } from './drag.js';
import T from '/lang.js';

const { web: W, hours: inHours } = T;

const ROW = 32;
const HEAD = 30;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const live = t => ['doing', 'review', 'demo'].includes(t.col);

function link(x1, y1, x2, y2) {
  if (x2 - x1 >= 24) return `M${x1} ${y1}H${x1 + 12}V${y2}H${x2 - 3}`;
  const mid = y2 > y1 ? y2 - ROW / 2 : y2 + ROW / 2;
  return `M${x1} ${y1}H${x1 + 10}V${mid}H${x2 - 10}V${y2}H${x2 - 3}`;
}

export function drawGantt(el, S, { px, all }) {
  const linked = new Set(S.deps.flatMap(d => [d.blocker, d.blocked]));
  const shown = S.tasks.filter(t => t.from !== null
    && (all || t.sprint_id === S.sprint.id || t.milestone_id || linked.has(t.id)));
  if (!shown.length) {
    el.innerHTML = `<p class="empty">${esc(W.ganttEmpty)}</p>`;
    return;
  }
  const groups = [...S.milestones.filter(m => !m.done_at), { id: null, name: W.noMilestone }]
    .map(m => ({ m, tasks: shown.filter(t => (groupOf(t, S) ?? null) === m.id).sort((a, b) => a.from - b.from || a.rank - b.rank) }))
    .filter(g => g.tasks.length);

  const room = (el.clientWidth - 316) / px; // the grid reaches the edge of the window even with few tasks
  const span = Math.max(room, Math.max(...shown.map(t => t.to)) + 4);
  const step = [1, 2, 4, 8, 24].find(s => s * px >= 52) ?? 24;
  const at = new Map();
  let y = 0;
  let names = '';
  let bars = '';
  for (const { m, tasks } of groups) {
    const about = m.id === null ? '' : [
      m.hours && W.left(m.hours), m.unknown && W.noEstimate(m.unknown), m.longest && W.longest(m.longest, m.unknown),
    ].filter(Boolean).join(', ');
    names += `<div class="group">${esc(m.name)}</div>`;
    bars += `<div class="group" style="top:${y}px">${about}</div>`;
    y += ROW;
    for (const t of tasks) {
      at.set(t.id, { x1: t.from * px, x2: t.to * px, y: y + ROW / 2 });
      names += `<div class="row" data-open="${t.id}" data-kin="${t.id}" title="${esc(t.title)}"><small>#${t.id}</small> ${esc(t.title)}</div>`;
      const word = t.est.from === 'none' ? '?' : `${t.est.from === 'similar' ? '≈' : ''}${inHours(t.est.hours)}`;
      const why = t.est.from === 'none' ? W.whyNone : t.est.from === 'similar' ? W.whySimilar : W.whyHand;
      bars += `<div class="job ${t.kind} ${t.est.from === 'none' ? 'none' : ''} ${live(t) ? 'live' : ''}" data-open="${t.id}" data-kin="${t.id}"
        style="left:${t.from * px}px;top:${y + 5}px;width:${Math.max(10, (t.to - t.from) * px)}px"
        title="${esc(t.title)}, ${word}: ${why}">${(t.to - t.from) * px > 44 ? word : ''}<i class="edge"></i><i class="dot"></i></div>`;
      y += ROW;
    }
  }
  let arrows = '';
  for (const d of S.deps) {
    const [a, b] = [at.get(d.blocker), at.get(d.blocked)];
    if (!a || !b) continue;
    const path = link(a.x2, a.y, b.x1, b.y);
    arrows += `<path class="hit" data-cut="${d.blocker},${d.blocked}" d="${path}"><title>${esc(W.cut(d.blocker, d.blocked))}</title></path>
      <path class="link" data-link="${d.blocker},${d.blocked}" d="${path}" marker-end="url(#tip)"/>`;
  }
  let marks = '';
  for (let h = 0; (span - h) * px > 50; h += step) marks += `<span style="left:${h * px}px">${h ? `+${inHours(h)}` : esc(W.now)}</span>`;
  const width = span * px;
  el.innerHTML = `<div class="g">
    <div class="g-corner"></div><div class="g-hours" style="width:${width}px">${marks}</div>
    <div class="g-names">${names}</div>
    <div class="g-area" style="width:${width}px;height:${y}px;background-size:${step * px}px 100%">
      <svg><defs><marker id="tip" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z"/></marker></defs>${arrows}</svg>${bars}
    </div></div>`;
}

const groupOf = (t, S) => S.milestones.find(m => m.id === t.milestone_id && !m.done_at)?.id;

/** Everyone we wait for and everyone who waits for us. */
function kin(id, deps) {
  const found = new Set([id]);
  for (const [from, to] of [['blocked', 'blocker'], ['blocker', 'blocked']]) {
    const queue = [id];
    while (queue.length) {
      const x = queue.pop();
      for (const d of deps) if (d[from] === x && !found.has(d[to])) { found.add(d[to]); queue.push(d[to]); }
    }
  }
  return found;
}

export function wireGantt(el, get) {
  el.addEventListener('pointerover', e => {
    if (drag.on) return;
    const id = Number(e.target.closest('[data-kin]')?.dataset.kin);
    const root = el.querySelector('.g');
    if (!root) return;
    const family = id ? kin(id, get().state.deps) : null;
    root.classList.toggle('focus', !!family && family.size > 1);
    if (!family) return;
    root.querySelectorAll('[data-kin]').forEach(n => n.classList.toggle('kin', family.has(Number(n.dataset.kin))));
    root.querySelectorAll('[data-link]').forEach(n =>
      n.classList.toggle('kin', n.dataset.link.split(',').every(x => family.has(Number(x)))));
  });
  el.addEventListener('pointerleave', () => el.querySelector('.g')?.classList.remove('focus'));

  el.addEventListener('click', e => {
    const cut = e.target.closest('[data-cut]');
    if (cut) {
      const [blocker, blocked] = cut.dataset.cut.split(',').map(Number);
      get().cut(blocker, blocked);
    }
  });

  el.addEventListener('pointerdown', e => {
    const job = e.target.closest('.job');
    if (e.button !== 0 || !job || !e.target.matches('.edge, .dot')) return;
    e.preventDefault();
    const id = Number(job.dataset.open);
    const stretch = e.target.matches('.edge');
    const { px, state, resize, tie } = get();
    const area = job.parentElement;
    const [startX, startWidth] = [e.clientX, job.offsetWidth];
    let hours = null;
    let aim = null;
    let wire = null;
    drag.on = true;
    if (!stretch) {
      wire = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      wire.setAttribute('class', 'draw');
      area.querySelector('svg').append(wire);
    }
    const move = ev => {
      if (stretch) {
        // Short tasks get a finer step, otherwise an hour could not become fifteen minutes.
        const raw = (startWidth + ev.clientX - startX) / px;
        hours = Math.max(0.25, raw < 2 ? Math.round(raw * 4) / 4 : Math.round(raw * 2) / 2);
        job.style.width = `${Math.max(10, hours * px)}px`;
        job.firstChild.nodeType === 3 ? (job.firstChild.data = inHours(hours)) : job.prepend(inHours(hours));
        return;
      }
      const r = area.getBoundingClientRect();
      const [x1, y1] = [job.offsetLeft + job.offsetWidth, job.offsetTop + 11];
      wire.setAttribute('d', `M${x1} ${y1}L${ev.clientX - r.left} ${ev.clientY - r.top}`);
      const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-kin]');
      const next = under && Number(under.dataset.kin) !== id ? under : null;
      if (next !== aim) { aim?.classList.remove('aim'); next?.classList.add('aim'); aim = next; }
    };
    const stop = done => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', cancel);
      removeEventListener('blur', cancel);
      wire?.remove();
      aim?.classList.remove('aim');
      drag.on = false;
      swallowClick();
      if (done && stretch && hours !== null && hours !== state.tasks.find(t => t.id === id).hours) resize(id, hours);
      else if (done && aim) tie(id, Number(aim.dataset.kin));
      else get().redraw();
    };
    const up = () => stop(true);
    const cancel = () => stop(false);
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
    addEventListener('blur', cancel);
  });
}
