// Перетаскивание карточек. Куда можно бросать: элементы с data-drop, внутри у каждого есть .list
export const drag = { on: false };

/** Щелчок, который браузер пришлёт сразу после перетаскивания, не должен открыть карточку. */
export function swallowClick() {
  const stop = e => { e.stopPropagation(); e.preventDefault(); };
  addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', stop, { capture: true }), 50);
}

const idOf = el => (el ? Number(el.dataset.id) : null);

export function dragCards(drop) {
  document.addEventListener('pointerdown', e => {
    const card = e.target.closest?.('.card');
    if (!card || e.button !== 0 || drag.on || e.pointerType === 'touch') return;
    const box = card.getBoundingClientRect();
    const [ox, oy] = [e.clientX - box.left, e.clientY - box.top];
    const [sx, sy] = [e.clientX, e.clientY];
    let [x, y] = [sx, sy];
    let ghost = null;
    let slot = null;
    let zone = null;

    const begin = () => {
      drag.on = true;
      ghost = card.cloneNode(true);
      ghost.classList.add('ghost');
      ghost.style.width = `${box.width}px`;
      document.body.append(ghost);
      slot = document.createElement('div');
      slot.className = 'slot';
      slot.style.height = `${box.height}px`;
      card.after(slot);
      card.classList.add('lifted');
      document.body.classList.add('dragging');
      requestAnimationFrame(tick);
    };

    const place = () => {
      ghost.style.transform = `translate(${x - ox}px, ${y - oy}px) rotate(1.5deg)`;
      const under = document.elementFromPoint(x, y)?.closest('[data-drop]') ?? null;
      if (under !== zone) {
        zone?.classList.remove('over');
        under?.classList.add('over');
        zone = under;
      }
      if (!zone) return;
      const list = zone.querySelector('.list');
      const next = [...list.querySelectorAll('.card:not(.lifted)')].find(c => {
        const r = c.getBoundingClientRect();
        return y < r.top + r.height / 2;
      });
      if (next) {
        if (slot.nextElementSibling !== next) next.before(slot);
      } else if (list.lastElementChild !== slot) list.append(slot);
    };

    // У края список едет сам.
    const tick = () => {
      if (!drag.on) return;
      const pull = (el, side) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const [at, from, to] = side ? [x, r.left, r.right] : [y, r.top, r.bottom];
        const speed = at < from + 45 ? -9 : at > to - 45 ? 9 : 0;
        if (speed) el[side ? 'scrollLeft' : 'scrollTop'] += speed;
      };
      if (zone) {
        pull(zone.querySelector('.list'), false);
        pull(zone.closest('.cols, #m-cols'), true);
      }
      requestAnimationFrame(tick);
    };

    const move = ev => {
      [x, y] = [ev.clientX, ev.clientY];
      if (!ghost && Math.hypot(x - sx, y - sy) > 5) begin();
      if (ghost) place();
    };

    const finish = ok => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', cancel);
      removeEventListener('blur', cancel);
      removeEventListener('keydown', key, true);
      if (!ghost) return;
      const beside = way => {
        let el = slot[way];
        while (el && !el.matches('.card:not(.lifted)')) el = el[way];
        return idOf(el);
      };
      const [before, after] = [beside('nextElementSibling'), beside('previousElementSibling')];
      ghost.remove();
      zone?.classList.remove('over');
      if (ok && zone) slot.replaceWith(card);
      else slot.remove();
      card.classList.remove('lifted');
      document.body.classList.remove('dragging');
      drag.on = false;
      if (ok) swallowClick();
      if (ok && zone) drop(idOf(card), zone.dataset.drop, { before, after });
    };
    const up = ev => { move(ev); finish(true); };
    const cancel = () => finish(false);
    const key = ev => { if (ev.key === 'Escape' && ghost) { ev.stopPropagation(); finish(false); } };

    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
    addEventListener('blur', cancel);
    addEventListener('keydown', key, true);
  });
}
