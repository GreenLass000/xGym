import {families} from '../emotions/wheel.js';
import {emotionScene} from '../emotions/scene.js';
import {createEmotionPicker} from '../emotions/picker.js';
import {toLocalDate} from '../domain/dates.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

export function mountEmotions(root, {emotions, ownerId, now = () => Date.now(), timeZone = 'UTC', draftState = {}}) {
  const win = root.ownerDocument.defaultView;
  const today = () => toLocalDate(new Date(now()), timeZone);
  let day = today(), loaded = false, busy = false, expired = false, destroyed = false;
  let loadGeneration = 0, historyGeneration = 0, dragging = false;
  let picker;
  const controller = new win.AbortController();
  const buttons = (name, labels) => labels.map((label, index) =>
    `<button type="button" data-${name}="${index}" aria-pressed="false">${escape(label)}</button>`).join('');

  root.innerHTML = `<section class="emotion-page emotion-space">
    <form class="emotion-form" data-emotion-form>
      ${emotionScene()}
      <span data-title class="emotion-current emotion-hidden" aria-live="polite"></span>
      <span data-date class="emotion-date emotion-hidden"></span>
      <div class="emotion-content">
        <details class="emotion-options"><summary>Opciones de la rueda</summary>
          <div class="rotary-controls"><button type="button" data-step="-1" aria-label="Emoción anterior">‹</button><span>Gira la rueda o elige una emoción</span><button type="button" data-step="1" aria-label="Emoción siguiente">›</button></div>
          <fieldset><legend>Familia</legend><div class="rotary-matices">${buttons('family', families.map(item => item.title))}</div></fieldset>
          <fieldset><legend>¿Qué se acerca más?</legend><div class="rotary-matices">${buttons('branch', ['', '', ''])}</div></fieldset>
          <fieldset><legend>Elige un matiz</legend><div class="rotary-matices">${buttons('nuance', ['', '', ''])}</div></fieldset>
        </details>
        <label class="emotion-note">¿Qué necesitas hoy? <span>Opcional</span><textarea name="note" rows="2" maxlength="280" placeholder="Un poco de espacio, movimiento, descanso…"></textarea></label>
        <button class="button button-dark" type="submit">Guardar cómo estoy</button><p role="status" aria-live="polite"></p>
        <button type="button" class="button button-outline" data-reload hidden>Descartar borrador y cargar el registro de hoy</button>
        <aside class="emotion-history"><h2>Mis últimos siete días</h2><div data-history></div></aside>
      </div>
    </form>
  </section>`;

  const form = root.querySelector('[data-emotion-form]');
  const status = root.querySelector('[role=status]');
  const submitButton = form.querySelector('[type=submit]');
  const pickerWheel = root.querySelector('.emotion-scene [data-wheel]');
  const announce = text => { status.textContent = text; };
  const selected = () => picker.selection();
  const familyIndex = () => Math.max(0, families.findIndex(item => item.id === selected().mood));
  const familyNow = () => families[familyIndex()];
  const chosen = () => selected().nuance !== null;

  function remember() {
    form.elements.intensity.setAttribute('aria-valuetext', `${form.elements.intensity.value} de 5`);
    form.elements.intensity.style.setProperty('--mood-progress', `${(Number(form.elements.intensity.value) - 1) * 25}%`);
    if (!loaded) return;
    draftState.version = (draftState.version ?? 0) + 1;
    draftState.dirty = true;
    draftState.draft = {day, picker: picker.snapshot(),
      intensity: form.elements.intensity.value, note: form.elements.note.value};
  }

  function update({announceChoice = true} = {}) {
    if (destroyed) return;
    const choice = selected(), family = familyNow(), branch = choice.branch ?? 0, nuance = choice.nuance ?? 0;
    root.querySelector('[data-date]')?.replaceChildren(`HOY · ${day}`);
    root.querySelector('[data-title]')?.replaceChildren(family.title);
    root.querySelector('[data-result]').textContent = choice.nuance === null
      ? `${family.title} · Elige un matiz`
      : `${family.title} · ${family.branches[branch][0]} · ${family.branches[branch][nuance + 1]}`;
    root.querySelector('.emotion-result').hidden = !chosen();
    picker.setDisabled(!loaded || busy || expired || destroyed);
    form.elements.intensity.setAttribute('aria-valuetext', `${form.elements.intensity.value} de 5`);
    form.elements.intensity.style.setProperty('--mood-progress', `${(Number(form.elements.intensity.value) - 1) * 25}%`);
    root.querySelector('.emotion-space').dataset.moodFamily = family.id;
    root.querySelectorAll('[data-family]').forEach((button, index) => {
      button.setAttribute('aria-pressed', String(index === familyIndex()));
    });
    root.querySelectorAll('[data-branch]').forEach((button, index) => {
      button.textContent = family.branches[index][0];
      button.setAttribute('aria-pressed', String(index === branch && choice.branch !== null));
      button.disabled = !loaded || busy || expired;
    });
    root.querySelectorAll('[data-nuance]').forEach((button, index) => {
      button.textContent = family.branches[branch][index + 1];
      button.setAttribute('aria-pressed', String(choice.nuance === index));
      button.disabled = !loaded || busy || expired || choice.branch === null;
    });
    root.querySelectorAll('[data-family],[data-step]').forEach(button => { button.disabled = !loaded || busy || expired; });
    submitButton.disabled = !loaded || busy || expired || dragging || !chosen();
    submitButton.textContent = busy ? 'Guardando…' : 'Guardar cómo estoy';
    form.elements.intensity.disabled = !loaded;
    form.elements.note.disabled = !loaded;
    root.querySelector('[data-reload]').hidden = !expired;
    if (announceChoice) announce(choice.nuance === null
      ? `${family.title} · Elige un matiz`
      : `${family.title} · ${family.branches[branch][0]} · ${family.branches[branch][nuance + 1]}`);
  }

  function restorePicker({mood = families[0].id, branch = 1, nuance = null} = {}) {
    picker.restore({mood, branch, nuance});
  }

  picker = createEmotionPicker(pickerWheel, {
    canEdit: () => checkDay() && loaded && !busy && !expired && !destroyed,
    signal: controller.signal,
    onDrag: active => { dragging = active; if (loaded) update({announceChoice: false}); },
    onChange: () => { update(); remember(); },
  });
  restorePicker();

  async function loadHistory(historyDay, generation) {
    const history = root.querySelector('[data-history]');
    const request = ++historyGeneration;
    try {
      const records = emotions.recent ? await emotions.recent(ownerId, historyDay) : [];
      if (destroyed || generation !== loadGeneration || request !== historyGeneration) return;
      const byDay = new Map(records.map(record => [record.date, record]));
      const dates = Array.from({length: 7}, (_, index) => {
        const date = new Date(`${historyDay}T00:00:00Z`);
        date.setUTCDate(date.getUTCDate() + index - 6);
        return date.toISOString().slice(0, 10);
      });
      const titleFor = record => {
        const family = families.find(item => item.id === record?.mood);
        return family?.branches[record.branch]?.[record.nuance + 1] ?? family?.title ?? '';
      };
      history.innerHTML = `<ol class="emotion-week">${dates.map(date => {
        const record = byDay.get(date), family = families.find(item => item.id === record?.mood);
        return `<li aria-label="${date} · ${escape(titleFor(record) || 'Sin registro')}"><span class="emotion-mark${family ? '' : ' empty'}" style="--mood-color:${family?.color ?? '#e9e0eb'}"></span><span>${Number(date.slice(-2))}</span></li>`;
      }).join('')}</ol>${records.length ? `<ol class="emotion-log">${[...records].reverse().map(record => {
        const family = families.find(item => item.id === record.mood);
        return `<li><span class="emotion-mark" style="--mood-color:${family?.color ?? '#e9e0eb'}"></span><div><strong>${escape(titleFor(record))}</strong><span> · ${escape(record.date)} · Intensidad ${escape(record.intensity)}/5</span>${record.note ? `<p>${escape(record.note)}</p>` : ''}</div></li>`;
      }).join('')}</ol>` : '<p>Tus registros aparecerán aquí.</p>'}`;
    } catch {
      if (!destroyed && generation === loadGeneration && request === historyGeneration) history.textContent = 'No se pudo cargar el historial.';
    }
  }

  async function loadToday() {
    picker.stop();
    const generation = ++loadGeneration;
    day = draftState.dirty && draftState.draft ? draftState.draft.day : today();
    loaded = false; expired = false;
    restorePicker(); update({announceChoice: false}); announce('Cargando emoción…');
    loadHistory(day, generation);
    try {
      const record = await emotions.today(ownerId, day);
      if (destroyed || generation !== loadGeneration) return;
      form.elements.note.value = record?.note ?? '';
      form.elements.intensity.value = String(record?.intensity ?? 3);
      let mood = families[0].id, branch = 1, nuance = null;
      if (record && families.some(item => item.id === record.mood)) {
        mood = record.mood; branch = record.branch; nuance = record.nuance;
      }
      const draft = draftState.dirty && draftState.draft?.day === day ? draftState.draft : null;
      if (draft) {
        if (draft.picker) picker.restore(draft.picker);
        form.elements.note.value = draft.note;
        form.elements.intensity.value = draft.intensity;
      }
      if (!draft?.picker) restorePicker({mood, branch, nuance});
      loaded = true;
      expired = day !== today();
      update({announceChoice: !expired});
      if (expired) announce('Ha cambiado el día. Tu borrador sigue aquí; carga el registro de hoy para continuar.');
    } catch (error) {
      if (!destroyed && generation === loadGeneration) announce(`No se pudo cargar: ${error.message}`);
    }
  }

  function checkDay() {
    if (destroyed || day === today()) return true;
    if (draftState.dirty && !expired) {
      expired = true; picker.stop(); update({announceChoice: false});
      announce('Ha cambiado el día. Tu borrador sigue aquí; carga el registro de hoy para continuar.');
    } else if (!draftState.dirty && loaded) loadToday();
    return false;
  }

  function click(event) {
    const target = event.target;
    if (target.closest('[data-reload]')) { draftState.dirty = false; draftState.draft = null; loadToday(); return; }
    if (target.closest('[data-reset-wheel]')) {
      if (!checkDay() || busy || !loaded || expired) return;
      restorePicker(); form.elements.intensity.value = '3'; update(); remember(); root.querySelector('[data-ring="0"]')?.focus(); return;
    }
    if (!checkDay() || busy || !loaded || expired) return;
    const control = target.closest('[data-family],[data-branch],[data-nuance],[data-step]');
    if (!control) return;
    if (control.dataset.family !== undefined) picker.select(0, Number(control.dataset.family));
    else if (control.dataset.branch !== undefined) picker.select(1, Number(control.dataset.branch));
    else if (control.dataset.nuance !== undefined) picker.select(2, Number(control.dataset.nuance));
    else picker.step(0, Number(control.dataset.step));
  }

  async function submit(event) {
    if (event.target !== form) return;
    event.preventDefault();
    if (!checkDay() || busy || !loaded || expired || dragging || !chosen()) return;
    picker.stop();
    const choice = selected();
    const payload = {mood: choice.mood, branch: choice.branch, nuance: choice.nuance,
      intensity: Number(form.elements.intensity.value), note: form.elements.note.value};
    const savedDay = day, version = draftState.version;
    const restoreSubmitFocus = root.ownerDocument.activeElement === submitButton;
    const restoreFocus = () => {
      if (restoreSubmitFocus && root.ownerDocument.activeElement === root.ownerDocument.body && !submitButton.disabled) submitButton.focus();
    };
    busy = true; update({announceChoice: false}); announce('Guardando…');
    try {
      await emotions.save(ownerId, savedDay, payload);
      loadHistory(savedDay, loadGeneration);
      if (draftState.version === version) { draftState.dirty = false; draftState.draft = null; }
      if (!destroyed) { busy = false; update({announceChoice: false}); announce('Emoción guardada.'); restoreFocus(); }
    } catch (error) {
      if (destroyed) return;
      busy = false;
      if (error.code === 'EMOTION_DAY_CHANGED') expired = true;
      update({announceChoice: false});
      announce(expired ? 'Ha cambiado el día. Tu borrador sigue aquí; carga el registro de hoy para continuar.' : `No se pudo guardar: ${error.message}`);
      if (expired && restoreSubmitFocus) root.querySelector('[data-reload]').focus(); else restoreFocus();
    }
  }

  function guardInput(event) { if (event.target.closest?.('[data-reload]')) return; if (!checkDay()) { event.preventDefault(); event.stopImmediatePropagation(); } }
  root.addEventListener('beforeinput', guardInput, true);
  root.addEventListener('focusin', guardInput, true);
  const listeners = [['click', click], ['submit', submit], ['input', remember], ['change', remember]];
  listeners.forEach(([type, handler]) => root.addEventListener(type, handler));
  loadToday();
  const scene = root.querySelector('.emotion-scene');
  if (root.isConnected && scene.getBoundingClientRect().top < 0) {
    scene.scrollIntoView?.({block: 'start', behavior: 'instant'});
  }
  return {
    tick: checkDay,
    hasUnsavedChanges: () => Boolean(draftState.dirty),
    prepareDetach() { const interrupted = dragging; picker.stop(); if (interrupted) remember(); },
    destroy() {
      destroyed = true; loadGeneration++; picker.stop(); controller.abort();
      root.removeEventListener('beforeinput', guardInput, true);
      root.removeEventListener('focusin', guardInput, true);
      listeners.forEach(([type, handler]) => root.removeEventListener(type, handler));
    },
  };
}
