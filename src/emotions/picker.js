import {families} from './wheel.js';
import {createWheelRenderer} from './renderer.js';

const titles = families.map(family => family.title);
const branches = family => families[family].branches.map(row => row[0]);
const nuances = (family, branch) => branch === null ? [] : families[family].branches[branch].slice(1);
const wrap = (index, length) => ((index % length) + length) % length;

// Each ring has a committed destination and a separate, continuous paint position.
// This keeps partial choices and interrupted gestures out of saved records.
export function createEmotionPicker(svg, {canEdit, onChange, onDrag, signal}) {
  const win = svg.ownerDocument.defaultView;
  const {render, gesture, groups} = createWheelRenderer(svg);
  const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  let levels, drag = null, frame = 0, generation = 0, disabled = true;

  function restore({mood, branch = 1, nuance = null, positions = []} = {}) {
    if (levels) stop();
    const family = Math.max(0, families.findIndex(item => item.id === mood));
    const ring = (labels, selected, index) => {
      const position = positions[index] ?? selected ?? 1;
      return {labels, selected, position, destination: position, motion: null};
    };
    levels = [
      ring(titles, family, 0),
      ring(branches(family), branch, 1),
      ring(nuances(family, branch), nuance, 2),
    ];
    render(levels);
    updateAccessibility();
  }

  function selection() {
    return {
      mood: families[levels[0].selected].id,
      branch: levels[1].selected,
      nuance: levels[2].selected,
    };
  }

  function snapshot() {
    return {...selection(), positions: levels.map(level => level.destination)};
  }

  function updateAccessibility() {
    const [family, branch] = levels.map(({labels, selected}) => labels[selected]);
    const names = ['Familia de emociones', `Emoción de ${family}`, branch ? `Matiz de ${branch}` : 'Matiz'];
    groups.forEach((group, i) => {
      const {labels, selected, destination} = levels[i];
      const active = !disabled && labels.length > 0;
      const index = selected ?? (labels.length ? wrap(destination, labels.length) : 0);
      let text = labels[index] ?? 'Elige primero una emoción';
      if (labels.length && selected === null) text += ', sin elegir. Pulsa Intro para elegir.';
      group.setAttribute('role', 'slider');
      group.setAttribute('aria-label', names[i]);
      group.setAttribute('tabindex', active ? '0' : '-1');
      group.setAttribute('aria-disabled', String(!active));
      group.setAttribute('aria-valuemin', '1');
      group.setAttribute('aria-valuemax', String(labels.length || 3));
      group.setAttribute('aria-valuenow', String(index + 1));
      group.setAttribute('aria-valuetext', text);
    });
  }

  function setDisabled(value) {
    if (disabled === value) return;
    disabled = value;
    if (disabled) stop();
    updateAccessibility();
  }

  function scheduleFrame() {
    if (frame) return;
    const token = generation;
    frame = win.requestAnimationFrame(now => {
      if (token !== generation) return;
      frame = 0;
      for (const ring of levels) {
        if (!ring.motion) continue;
        const {from, start} = ring.motion;
        const progress = Math.max(0, (now - start) / 240);
        if (progress >= 1 || reduced?.matches) {
          ring.position = ring.destination;
          ring.motion = null;
        } else {
          ring.position = ring.destination + (from - ring.destination) * (1 - progress) ** 3;
          scheduleFrame();
        }
      }
      render(levels);
    });
  }

  function stop() {
    generation++;
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    for (const ring of levels) {
      ring.position = ring.destination;
      ring.motion = null;
    }
    if (drag) {
      const {level, id} = drag;
      drag = null;
      if (groups[level].hasPointerCapture?.(id)) groups[level].releasePointerCapture(id);
      onDrag(false);
    }
    render(levels);
  }

  function nearest(level, index) {
    const {position, labels} = levels[level];
    return index + Math.round((position - index) / labels.length) * labels.length;
  }

  function available(level) {
    return !disabled && !drag && levels[level].labels.length > 0 && canEdit();
  }

  function choose(level, to) {
    if (!available(level)) return;
    const ring = levels[level];
    const index = wrap(to, ring.labels.length);
    if (ring.selected !== index) {
      ring.selected = index;
      // Changing labels must never turn another ring or implicitly select it.
      if (level === 0) {
        levels[1].labels = branches(index);
        levels[1].selected = null;
        levels[2].labels = [];
        levels[2].selected = null;
      } else if (level === 1) {
        levels[2].labels = nuances(levels[0].selected, index);
        levels[2].selected = null;
      }
    }
    ring.destination = to;
    if (!win.requestAnimationFrame || reduced?.matches || Math.abs(to - ring.position) < .001) {
      ring.position = to;
      ring.motion = null;
    } else {
      ring.motion = {from: ring.position, start: win.performance.now()};
      scheduleFrame();
    }
    render(levels);
    updateAccessibility();
    onChange();
  }

  function select(level, index) {
    if (levels[level].labels[index] !== undefined) choose(level, nearest(level, index));
  }

  function step(level, delta) {
    choose(level, levels[level].destination + delta);
  }

  function keydown(event, level) {
    if (event.ctrlKey || event.altKey || event.metaKey || !available(level)) return;
    svg.classList.remove('using-pointer');
    let to = levels[level].destination;
    switch (event.key) {
      case 'ArrowRight': case 'ArrowDown': to++; break;
      case 'ArrowLeft': case 'ArrowUp': to--; break;
      case 'Home': to = nearest(level, 0); break;
      case 'End': to = nearest(level, levels[level].labels.length - 1); break;
      case ' ': case 'Enter': break;
      default: return;
    }
    event.preventDefault();
    choose(level, to);
  }

  function startDrag(event, level) {
    const item = event.target.closest('[data-index]');
    if (!item || event.isPrimary === false || event.button !== 0 || !available(level)) return;
    const {pointerId: id, clientX: x, clientY: y} = event;
    event.preventDefault();
    svg.classList.add('using-pointer');
    const group = groups[level];
    group.focus({preventScroll: true});
    group.setPointerCapture?.(id);
    drag = {
      id, level, x, y, index: Number(item.dataset.index), moved: false,
      origin: gesture(level, x, y), position: levels[level].position,
    };
    levels[level].motion = null;
    onDrag(true);
  }

  function moveDrag(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const {clientX: x, clientY: y} = event;
    if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 6) return;
    drag.moved = true;
    const {level, position, origin} = drag;
    levels[level].position = position + gesture(level, x, y) - origin;
    render(levels);
  }

  function endDrag(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const cancelled = event.type !== 'pointerup';
    if (!cancelled) moveDrag(event);
    const {level, index, moved} = drag;
    drag = null;
    onDrag(false);
    const ring = levels[level];
    if (cancelled) {
      ring.position = ring.destination;
      render(levels);
    } else {
      choose(level, moved ? Math.round(ring.position) : nearest(level, index));
    }
  }

  groups.forEach((group, level) => {
    group.addEventListener('keydown', event => keydown(event, level), {signal});
    group.addEventListener('pointerdown', event => startDrag(event, level), {signal});
    group.addEventListener('pointermove', moveDrag, {signal});
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      group.addEventListener(type, endDrag, {signal});
    }
    group.addEventListener('click', event => {
      // Pointer taps already committed on release. Handle assistive activation.
      if (event.detail !== 0) return;
      const item = event.target.closest('[data-index]');
      if (item) select(level, Number(item.dataset.index));
      else if (event.target === group) step(level, 0);
    }, {signal});

    let delta = 0, lastWheel = 0;
    group.addEventListener('wheel', event => {
      if (svg.ownerDocument.activeElement !== group || event.ctrlKey || event.metaKey ||
          !event.deltaY || !available(level)) return;
      event.preventDefault();
      if (event.timeStamp - lastWheel > 140 || delta * event.deltaY < 0) delta = 0;
      lastWheel = event.timeStamp;
      delta += event.deltaY * (event.deltaMode ? 30 : 1);
      if (Math.abs(delta) >= 30) {
        step(level, Math.sign(delta));
        delta = 0;
      }
    }, {passive: false, signal});
  });
  signal.addEventListener('abort', stop, {once: true});
  restore();
  return {restore, selection, snapshot, setDisabled, select, step, stop};
}
