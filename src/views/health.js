import {toLocalDate} from '../domain/dates.js';
import {ACTIVITY_FIELDS, CYCLE_NOTE_LIMIT, HEALTH_LABELS, SLEEP_FIELDS} from '../health/schema.js';

const sections = {sleep: 'Sueño', activity: 'Actividad', cycle: 'Ciclo menstrual', privacy: 'Privacidad'};
const savers = {sleep: 'saveSleep', activity: 'saveActivity', cycle: 'saveCycle'};
const emptyMessages = {sleep: 'No hay noches registradas.', activity: 'No hay días de actividad registrados.', cycle: 'No hay entradas del ciclo para este mes.'};
const touchTarget = 'style="min-height:44px"';
const units = {totalMinutes: 'min', lightMinutes: 'min', deepMinutes: 'min', remMinutes: 'min', distanceKm: 'km', heartRateBpm: 'lpm'};
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
const dateFormat = new Intl.DateTimeFormat('es-ES', {dateStyle: 'long', timeZone: 'UTC'});
const monthFormat = new Intl.DateTimeFormat('es-ES', {month: 'long', year: 'numeric', timeZone: 'UTC'});
const instantFormat = new Intl.DateTimeFormat('es-ES', {dateStyle: 'medium', timeStyle: 'short'});
const numberFormat = new Intl.NumberFormat('es-ES', {maximumFractionDigits: 3});

function inputFields(section, permissions) {
  if (section === 'sleep') return Object.entries(SLEEP_FIELDS);
  if (section === 'cycle') return [];
  return Object.entries(ACTIVITY_FIELDS).filter(([key]) => permissions[key === 'heartRateBpm' ? 'heartRate' : 'steps']);
}

function localizedDate(date) {
  return dateFormat.format(new Date(`${date}T12:00:00Z`));
}

function updateTime(instant) {
  return `<time datetime="${esc(instant)}" data-health-updated>${instantFormat.format(new Date(instant))}</time>`;
}

function cycleCalendar(month, records) {
  const start = new Date(`${month}-01T12:00:00Z`);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const firstColumn = (start.getUTCDay() + 6) % 7;
  const lastDay = end.getUTCDate();
  const registered = new Set(records.map(record => record.date));
  const weeks = [];
  for (let index = 0; index < firstColumn + lastDay; index += 7) {
    const days = [];
    for (let column = 0; column < 7; column++) {
      const day = index + column - firstColumn + 1;
      if (day < 1 || day > lastDay) {
        days.push('<td></td>');
        continue;
      }
      const date = `${month}-${String(day).padStart(2, '0')}`;
      days.push(registered.has(date)
        ? `<td data-health-day="${date}"><strong aria-label="${localizedDate(date)}, día registrado">${day}</strong></td>`
        : `<td>${day}</td>`);
    }
    weeks.push(`<tr>${days.join('')}</tr>`);
  }
  return `<label class="form-label">Mes del calendario<input type="month" data-health-month value="${month}"></label>
    <p>Los días en negrita tienen entradas.</p>
    <table data-health-cycle-calendar style="width:100%;table-layout:fixed;text-align:center">
      <caption>${monthFormat.format(start)}</caption>
      <thead><tr>
        <th scope="col" aria-label="Lunes">L</th><th scope="col" aria-label="Martes">M</th><th scope="col" aria-label="Miércoles">X</th>
        <th scope="col" aria-label="Jueves">J</th><th scope="col" aria-label="Viernes">V</th><th scope="col" aria-label="Sábado">S</th><th scope="col" aria-label="Domingo">D</th>
      </tr></thead>
      <tbody>${weeks.join('')}</tbody>
    </table>`;
}

function recordCards(records, fields, section) {
  if (!records.length) return `<p>${emptyMessages[section]}</p>`;
  return records.map(record => {
    const entries = fields.map(([key, label]) => {
      const value = record[key];
      const unit = units[key] ? ` ${units[key]}` : '';
      return `<dt>${label}</dt><dd>${value === null ? 'Sin datos' : `${numberFormat.format(value)}${unit}`}</dd>`;
    }).join('');
    const date = localizedDate(record.date);
    return `<article>
      <h3><time datetime="${esc(record.date)}">${date}</time></h3>
      <p>${record.origin === 'manual' ? 'Registro manual' : 'Health Connect'} · Última actualización ${updateTime(record.updatedAt)}</p>
      ${entries ? `<dl>${entries}</dl>` : record.note ? `<p>${esc(record.note)}</p>` : ''}
      <button type="button" ${touchTarget} class="button button-outline" data-health-edit="${esc(record.id)}" aria-label="Editar registro del ${date}">Editar</button>
    </article>`;
  }).join('');
}

function downloadFile(win, payload, filename, trackUrl) {
  const url = win.URL.createObjectURL(new win.Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'}));
  const link = win.document.createElement('a');
  link.href = url;
  link.download = filename;
  win.document.body.append(link);
  link.click();
  link.remove();
  trackUrl(url);
}

export function mountHealth(root, {
  health, ownerId, onSaved = () => {}, now = () => Date.now(),
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  download, draftState = {},
} = {}) {
  const win = root.ownerDocument.defaultView;
  const today = toLocalDate(new Date(now()), timeZone);
  const drafts = draftState.drafts ??= new Map();
  const dirtyDrafts = draftState.dirtyDrafts ??= new Set();
  const editing = draftState.editing ??= new Map();
  const activeUrls = new Map();
  let section = 'sleep';
  let month = today.slice(0, 7);
  let data;
  let destroyed = false;
  let busy = false;

  function revoke(url) {
    const timer = activeUrls.get(url);
    if (timer === undefined) return;
    activeUrls.delete(url);
    win.clearTimeout(timer);
    win.URL.revokeObjectURL(url);
  }

  const prepareDownload = download ?? ((payload, filename) => downloadFile(win, payload, filename, url => {
    activeUrls.set(url, win.setTimeout(() => revoke(url), 1000));
  }));

  function status(message) {
    if (!destroyed) root.querySelector('[data-health-status]').textContent = message;
  }

  function rememberDraft() {
    const form = root.querySelector('[data-health-form]');
    if (form) drafts.set(section, Object.fromEntries(new win.FormData(form)));
  }

  function privacyPanel() {
    const entries = Object.entries(HEALTH_LABELS);
    return `<section class="settings-panel" aria-labelledby="health-privacy-heading">
      <h2 id="health-privacy-heading">Permisos locales</h2>
      <p>Al desactivar un tipo de dato, se ocultan sus registros y se bloquean nuevas entradas y descargas de Salud. Puedes volver a activarlo.</p>
      <fieldset><legend>Qué puedes registrar y consultar</legend>${entries.map(([key, label]) =>
        `<label class="settings-choice"><input type="checkbox" data-health-permission="${key}" ${data.permissions[key] ? 'checked' : ''}>${label}</label>`).join('')}</fieldset>
    </section>
    <section class="settings-panel" aria-labelledby="health-export-heading">
      <h2 id="health-export-heading">Descargar datos de Salud</h2>
      <form data-health-export>
        <fieldset><legend>Elige qué datos quieres incluir en el archivo JSON</legend>${entries.map(([key, label]) =>
          `<label class="settings-choice"><input type="checkbox" name="category" value="${key}" ${data.permissions[key] ? '' : 'disabled'}>${label}${data.permissions[key] ? '' : ' (desactivado)'}</label>`).join('')}</fieldset>
        <button type="submit" ${touchTarget} class="button button-dark" ${Object.values(data.permissions).some(Boolean) ? '' : 'disabled'}>Descargar selección</button>
      </form>
    </section>`;
  }

  function recordsPanel() {
    const enabled = section === 'activity' ? data.permissions.steps || data.permissions.heartRate : data.permissions[section];
    if (!enabled) {
      const message = {sleep: 'El registro de sueño está desactivado.', activity: 'El registro de actividad está desactivado.', cycle: 'El seguimiento del ciclo está desactivado.'}[section];
      return `<section class="settings-panel"><h2>${sections[section]}</h2><p>${message}</p>
        <button type="button" ${touchTarget} class="button button-outline" data-health-section="privacy" data-health-privacy-link>Ir a permisos locales</button></section>`;
    }

    const edited = editing.get(section);
    const current = edited && data.records.find(record => record.id === edited.id);
    const draft = {...edited, ...current, ...drafts.get(section)};
    const fields = inputFields(section, data.permissions);
    const records = data.records.filter(record => record.kind === section && (section !== 'cycle' || record.date.startsWith(month)));
    const caption = {sleep: 'Deja en blanco las mediciones que falten. El registro de sueño es independiente del plan de entrenamiento.', activity: 'Deja en blanco las mediciones que falten.', cycle: 'Anota los días que quieras registrar en tu calendario privado.'}[section];
    return `<section class="settings-panel" aria-labelledby="health-form-heading">
      <h2 id="health-form-heading">${edited ? 'Editar registro' : sections[section]}</h2>
      <p>${caption}</p>
      <form data-health-form="${section}">
        <label class="form-label">Fecha<input type="date" name="date" value="${esc(draft.date ?? today)}" required></label>
        <div class="form-columns">${fields.map(([key, label]) => `<label class="form-label">${label}${units[key] ? ` (${units[key]})` : ''}
          <input type="number" name="${key}" min="0" step="${['steps', 'awakenings'].includes(key) ? '1' : 'any'}" value="${esc(draft[key])}"></label>`).join('')}</div>
        ${section === 'cycle' ? `<label class="form-label">Nota (opcional)<textarea name="note" maxlength="${CYCLE_NOTE_LIMIT}" rows="3">${esc(draft.note)}</textarea></label>` : ''}
        <div class="shell-actions">
          <button type="submit" ${touchTarget} class="button button-dark">${edited ? 'Guardar cambios' : 'Guardar registro'}</button>
          ${edited ? `<button type="button" ${touchTarget} class="button button-outline" data-health-cancel>Cancelar edición</button>` : ''}
        </div>
      </form>
    </section>
    <section class="settings-panel" aria-labelledby="health-history-heading">
      <h2 id="health-history-heading">${section === 'cycle' ? 'Calendario privado' : 'Historial'}</h2>
      ${section === 'cycle' ? cycleCalendar(month, records) : ''}
      ${recordCards(records, fields, section)}
    </section>`;
  }

  function render(message = '', recovery = '') {
    root.innerHTML = `<div class="page-heading"><div><h1>Salud</h1><p>Registro manual privado, guardado en este dispositivo.</p></div></div>
      <div role="status" data-health-status>${esc(message)}</div>
      ${data ? `<nav class="shell-actions" aria-label="Apartados de Salud" style="margin-bottom:18px">
        ${Object.entries(sections).map(([key, title]) =>
          `<button type="button" ${touchTarget} class="button ${section === key ? 'button-dark' : 'button-outline'}" data-health-section="${key}" aria-pressed="${section === key}">${title}</button>`).join('')}
        </nav>${section === 'privacy' ? privacyPanel() : recordsPanel()}` : recovery}
      <section class="settings-panel" aria-labelledby="health-connect-heading">
        <h2 id="health-connect-heading">Mi Fitness y Health Connect</h2>
        <p>Conexión pendiente de comprobar en un teléfono Android. Por ahora puedes registrar los datos manualmente.</p>
      </section>`;
  }

  async function load({saved = false, focus = ''} = {}) {
    try {
      const next = await health.read(ownerId);
      if (destroyed) return;
      data = next;
      render(saved ? 'Permiso guardado en este dispositivo.' : '');
      if (focus) root.querySelector(focus)?.focus();
    } catch {
      if (destroyed) return;
      data = undefined;
      render(saved ? 'Permiso guardado. No se pudieron volver a abrir los registros.' : 'No se pudieron abrir los registros de salud.',
        `<button type="button" ${touchTarget} class="button button-outline" data-health-retry>Reintentar</button>`);
    }
  }

  async function run(message, action, onError) {
    if (busy) return;
    busy = true;
    root.setAttribute('aria-busy', 'true');
    status(message);
    const focused = root.ownerDocument.activeElement;
    const controls = [...root.querySelectorAll('button:enabled, input:enabled, textarea:enabled')];
    for (const control of controls) control.disabled = true;
    try {
      await action();
    } catch (error) {
      if (!destroyed) onError(error);
    } finally {
      busy = false;
      root.removeAttribute('aria-busy');
      for (const control of controls) control.disabled = false;
      if (!destroyed && focused?.isConnected && root.contains(focused)) focused.focus();
    }
  }

  function click(event) {
    if (busy) return;
    if (event.target.closest('[data-health-retry]')) {
      void run('Abriendo registros…', load, () => {});
      return;
    }
    const tab = event.target.closest('[data-health-section]');
    if (tab && tab.dataset.healthSection !== section) {
      rememberDraft();
      section = tab.dataset.healthSection;
      render();
      root.querySelector(`nav [data-health-section="${section}"]`).focus();
      return;
    }
    const edit = event.target.closest('[data-health-edit]');
    if (edit) {
      const record = data.records.find(row => row.id === edit.dataset.healthEdit && row.kind === section);
      if (!record) return;
      editing.set(section, record);
      drafts.delete(section);
      render();
      root.querySelector('[data-health-form] [name=date]').focus();
    }
    if (event.target.closest('[data-health-cancel]')) {
      editing.delete(section);
      drafts.delete(section);
      dirtyDrafts.delete(section);
      render();
      root.querySelector('[data-health-form] [name=date]').focus();
    }
  }

  function change(event) {
    if (busy) return;
    const input = event.target;
    if (input.matches('[data-health-month]')) {
      if (!/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(input.value)) {
        input.value = month;
        return;
      }
      rememberDraft();
      month = input.value;
      render();
      root.querySelector('[data-health-month]').focus();
      return;
    }
    const key = input.dataset.healthPermission;
    if (!Object.hasOwn(HEALTH_LABELS, key)) return;
    const enabled = input.checked;
    const affected = ['steps', 'heartRate'].includes(key) ? 'activity' : key;
    const affectedDraft = drafts.get(affected);
    const affectedEdit = editing.get(affected);
    void run('Guardando permiso…', async () => {
      const permissions = await health.setPermission(ownerId, key, enabled);
      onSaved();
      if (!enabled && drafts.get(affected) === affectedDraft && editing.get(affected) === affectedEdit) {
        if (affected === 'activity' && (permissions.steps || permissions.heartRate)) {
          const disabledFields = key === 'steps' ? ['steps', 'distanceKm'] : ['heartRateBpm'];
          for (const store of [drafts, editing]) {
            const values = store.get(affected);
            if (values) store.set(affected, Object.fromEntries(Object.entries(values).filter(([field]) => !disabledFields.includes(field))));
          }
        } else {
          drafts.delete(affected);
          dirtyDrafts.delete(affected);
          editing.delete(affected);
        }
      }
      if (destroyed) return;
      await load({saved: true, focus: `[data-health-permission="${key}"]`});
    }, error => {
      input.checked = data.permissions[key];
      status(`No se pudo guardar el permiso. ${error.message}`);
    });
  }

  function input(event) {
    if (busy || !event.target.closest('[data-health-form]')) return;
    rememberDraft();
    dirtyDrafts.add(section);
  }

  function submit(event) {
    const form = event.target;
    if (!form.matches('[data-health-form], [data-health-export]')) return;
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    const fields = new win.FormData(form);
    if (form.matches('[data-health-export]')) {
      void run('Preparando la descarga…', async () => {
        const payload = await health.exportPrivate(ownerId, fields.getAll('category'));
        if (destroyed) return;
        await prepareDownload(payload, 'xgym-salud.json');
        status('Archivo de Salud preparado.');
      }, error => status(`No se pudo descargar. ${error.message}`));
      return;
    }

    const kind = form.dataset.healthForm;
    const record = Object.fromEntries(fields);
    for (const key of Object.keys(record)) {
      if (key !== 'date' && key !== 'note') record[key] = record[key] === '' ? null : Number(record[key]);
    }
    const previous = editing.get(kind);
    const submittedDraft = drafts.get(kind);
    if (previous) {
      record.id = previous.id;
      record.revision = previous.revision;
    }
    void run('Guardando registro…', async () => {
      const saved = await health[savers[kind]](ownerId, record);
      onSaved();
      if (drafts.get(kind) === submittedDraft) {
        drafts.delete(kind);
        dirtyDrafts.delete(kind);
      }
      if (editing.get(kind) === previous) editing.delete(kind);
      if (destroyed) return;
      data.records = [saved, ...data.records.filter(row => row.id !== saved.id)]
        .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
      if (kind === 'cycle') month = saved.date.slice(0, 7);
      render('Registro guardado en este dispositivo.');
      root.querySelector('[data-health-form] [name=date]').focus();
    }, error => status(`No se pudo guardar. ${error.message}`));
  }

  root.addEventListener('click', click);
  root.addEventListener('input', input);
  root.addEventListener('change', change);
  root.addEventListener('submit', submit);
  render(health ? 'Abriendo registros…' : 'El registro de Salud necesita almacenamiento local disponible.');
  if (health) void load();

  return {
    destroy({preserveDrafts = false} = {}) {
      destroyed = true;
      data = undefined;
      if (!preserveDrafts) {
        drafts.clear();
        dirtyDrafts.clear();
        editing.clear();
      }
      for (const url of activeUrls.keys()) revoke(url);
      root.removeEventListener('click', click);
      root.removeEventListener('input', input);
      root.removeEventListener('change', change);
      root.removeEventListener('submit', submit);
      root.removeAttribute('aria-busy');
      root.replaceChildren();
    },
    hasUnsavedChanges() { return dirtyDrafts.size > 0; },
  };
}
