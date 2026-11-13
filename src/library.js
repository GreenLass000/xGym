const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const flatten = value => typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(flatten) : value && typeof value === 'object' ? Object.values(value).flatMap(flatten) : [];
const text = (...values) => values.find(v => typeof v === 'string' && v.trim()) || '';
const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

export function libraryRecords(entries) {
  return entries.map(entry => {
    const m = entry.metadata || {};
    return {...entry, name:text(m.name,m.nombre,m.title,m.titulo,entry.filename), description:text(m.description,m.descripcion), tags:[...new Set([...flatten(m.tags),...flatten(m.etiquetas),...flatten(m.muscles),...flatten(m.musculos)])]};
  });
}

export function mountLibrary(container, services = {}) {
  const fetchLibrary = services.fetch ?? globalThis.fetch.bind(globalThis);
  const listeners = [];
  let destroyed = false;
  let controller;
  function listen(type, handler, options) {
    container.addEventListener(type, handler, options);
    listeners.push(() => container.removeEventListener(type, handler, options));
  }
  let records = [], query = '', tag = '', loading = true, failed = false;
  let request = 0;
  function results() {
    const words = normalize(query).trim().split(/\s+/).filter(Boolean);
    const visible = records.filter(r => (!tag || r.tags.includes(tag)) && words.every(word => normalize([r.name,r.description,r.filename,...r.tags].join(' ')).includes(word)));
    container.querySelector('[data-library-count]').textContent = loading ? 'Cargando biblioteca…' : `${visible.length} de ${records.length} vídeos`;
    container.querySelector('[data-library-results]').innerHTML = loading ? '<div class="empty-state"><p>Cargando vídeos y fichas…</p></div>' : failed ? '<div class="empty-state" role="alert"><h2>No se pudo cargar la biblioteca.</h2><p>Vuelve a intentarlo con Actualizar.</p></div>' : !records.length ? '<div class="empty-state"><div class="library-empty-symbol">▷</div><h2>Tu biblioteca está por llegar.</h2><p>Todavía no hay vídeos disponibles en esta biblioteca.</p></div>' : !visible.length ? '<div class="empty-state"><h2>Sin coincidencias.</h2><p>Prueba con otro nombre o etiqueta.</p><button class="button button-outline" data-library-clear>Limpiar filtros</button></div>' : visible.map(r => `<article class="library-card"><div class="library-media"><video controls playsinline preload="none" aria-label="${escape(r.name)}" src="${escape(r.url)}"></video><p class="library-playback-error" hidden>No se puede reproducir este vídeo. Comprueba el archivo o su formato.</p></div><div class="library-card-body"><span class="mini-label">EJERCICIO · VÍDEO</span><h2>${escape(r.name)}</h2>${r.description ? `<p class="library-description">${escape(r.description)}</p>` : ''}${r.issue ? `<p class="library-issue">${escape(r.issue)}</p>` : ''}<div class="library-tags">${r.tags.length ? r.tags.map(t=>`<button data-library-tag="${escape(t)}" aria-pressed="${tag===t}">${escape(t)}</button>`).join('') : '<span class="library-no-tags">Sin etiquetas</span>'}</div><details><summary>Ficha del ejercicio</summary><span class="library-filename">${escape(r.filename)}</span><pre>${escape(JSON.stringify(r.metadata,null,2) || 'Sin ficha disponible')}</pre></details></div></article>`).join('');
  }
  function render() {
    const tags = [...new Set(records.flatMap(r=>r.tags))].sort((a,b)=>a.localeCompare(b,'es'));
    container.innerHTML = `<div class="library-toolbar"><label class="library-search">Buscar ejercicios<input type="search" placeholder="Nombre, descripción o etiqueta…" value="${escape(query)}" data-library-search></label><label class="library-filter">Etiqueta<select data-library-filter><option value="">Todas las etiquetas</option>${tags.map(t=>`<option ${t===tag?'selected':''} value="${escape(t)}">${escape(t)}</option>`).join('')}</select></label><button class="button button-outline" data-library-refresh>Actualizar</button></div><div class="library-results-heading"><span data-library-count role="status" aria-live="polite"></span><span>Explora · reproduce · descubre</span></div><div class="library-grid" data-library-results></div>`;
    results();
  }
  async function load() {
    if (destroyed) return;
    controller?.abort();
    controller = new AbortController();
    const current = ++request;
    loading = true; failed = false; render();
    try {
      const response = await fetchLibrary('/exercise-library.json', {cache:'no-store', signal:controller.signal});
      if (!response.ok) throw new Error('Library unavailable');
      const entries = await response.json();
      if (!Array.isArray(entries)) throw new Error('Invalid library');
      if (current !== request) return;
      records = libraryRecords(entries.filter(e => e && typeof e.id === 'string' && typeof e.url === 'string' && e.url.startsWith('/exercises/')));
    } catch { if (current !== request) return; failed = true; }
    loading = false;
    if (container.isConnected) render();
  }
  listen('input', event => { if (event.target.matches('[data-library-search]')) { query = event.target.value; results(); } });
  listen('change', event => { if (event.target.matches('[data-library-filter]')) { tag = event.target.value; results(); } });
  listen('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-library-refresh')) load();
    if (button.hasAttribute('data-library-tag')) { tag=button.dataset.libraryTag; container.querySelector('[data-library-filter]').value=tag; results(); }
    if (button.hasAttribute('data-library-clear')) { query='';tag='';render(); }
  });
  listen('play', event => { if (event.target.matches('video')) container.querySelectorAll('video').forEach(v=>{if(v!==event.target&&!v.paused)v.pause();}); }, true);
  listen('error', event => { if (event.target.matches('video')) event.target.nextElementSibling.hidden=false; }, true);
  load();
  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      request++;
      controller?.abort();
      for (const remove of listeners) remove();
      container.querySelectorAll('video').forEach(video => { if (!video.paused) video.pause(); });
    },
  };
}
