// Dragging songs up and down with mouse, pen or finger.

const EDGE = 72; // distance from the edge, in pixels, where the page starts to scroll

/**
 * Starts dragging `row` inside `list`. The dragged row never leaves the page: its
 * neighbors are moved around it, which keeps touch dragging alive.
 * Rows only trade places with rows that have the same data-group.
 */
export function startDrag(event, { row, list, scroller, onDrop, onCancel }) {
  event.preventDefault();
  const { pointerId } = event;
  let y = event.clientY;
  let frame = 0;
  const from = [...list.children].indexOf(row);
  row.classList.add('dragging');

  const settle = () => {
    for (;;) {
      const { previousElementSibling: above, nextElementSibling: below } = row;
      const fits = (other) => other && other.dataset.group === row.dataset.group;
      if (fits(above)) {
        const box = above.getBoundingClientRect();
        if (y < box.top + box.height / 2) {
          row.after(above);
          continue;
        }
      }
      if (fits(below)) {
        const box = below.getBoundingClientRect();
        if (y > box.top + box.height / 2) {
          row.before(below);
          continue;
        }
      }
      return;
    }
  };

  const tick = () => {
    const page = scroller === document.scrollingElement;
    const box = page ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect();
    const up = Math.max(0, box.top + EDGE - y);
    const down = Math.max(0, y - (box.bottom - EDGE));
    if (up || down) {
      scroller.scrollTop += Math.min(EDGE, down) / 3 - Math.min(EDGE, up) / 3;
      settle();
    }
    frame = requestAnimationFrame(tick);
  };

  const move = (next) => {
    if (next.pointerId !== pointerId) return;
    y = next.clientY;
    settle();
  };
  const finish = (drop) => {
    cancelAnimationFrame(frame);
    row.classList.remove('dragging');
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', cancel);
    removeEventListener('keydown', escape, true);
    const to = [...list.children].indexOf(row);
    if (drop && to !== from) onDrop(from, to);
    else onCancel();
  };
  const up = (next) => { if (next.pointerId === pointerId) finish(true); };
  const cancel = (next) => { if (next.pointerId === pointerId) finish(false); };
  const escape = (key) => { if (key.key === 'Escape') finish(false); };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', cancel);
  addEventListener('keydown', escape, true);
  frame = requestAnimationFrame(tick);
}
