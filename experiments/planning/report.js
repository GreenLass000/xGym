const METRIC_KEYS = ['counts', 'hitRate', 'coverage', 'f1', 'weeklyMatches', 'coverageRate', 'exclusions'];
const COUNT_KEYS = ['matches', 'recommendations', 'actuals', 'unavailableActuals', 'evaluableDays', 'reservedDays'];
const RATE_KEYS = ['numerator', 'denominator', 'value'];
const scalar = value => ['string', 'number'].includes(typeof value) ? value : null;
const finite = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
const escapeHtml = value => String(value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');

function numericFields(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(keys.filter(key => Number.isFinite(value[key]) || value[key] === null).map(key => [key, value[key]]));
}

function projectMetrics(metrics = {}) {
  const result = {};
  if (metrics.counts) result.counts = numericFields(metrics.counts, COUNT_KEYS);
  for (const key of ['hitRate', 'coverage', 'f1', 'coverageRate']) if (metrics[key]) result[key] = numericFields(metrics[key], RATE_KEYS);
  if (Number.isFinite(metrics.weeklyMatches)) result.weeklyMatches = metrics.weeklyMatches;
  if (metrics.exclusions && typeof metrics.exclusions === 'object') {
    const exclusions = numericFields(metrics.exclusions, ['fixed', 'unevaluable', 'missingCoverage']);
    if (metrics.exclusions.reasons && typeof metrics.exclusions.reasons === 'object') {
      exclusions.reasons = Object.fromEntries(Object.entries(metrics.exclusions.reasons).filter(([, count]) => typeof count === 'number' && Number.isFinite(count)));
    }
    result.exclusions = exclusions;
  }
  return Object.fromEntries(METRIC_KEYS.filter(key => key in result).map(key => [key, result[key]]));
}

function safePeriod(period) {
  if (Array.isArray(period)) return period.filter(value => typeof value === 'string');
  if (typeof period === 'string') return period;
  if (!period || typeof period !== 'object') return null;
  return Object.fromEntries(['start', 'end', 'from', 'to'].filter(key => typeof period[key] === 'string').map(key => [key, period[key]]));
}

function safeList(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.filter(item => ['string', 'number'].includes(typeof item));
  return [];
}

function projectReport(results) {
  const comparisons = (results.comparisons ?? []).map(item => ({
    method: typeof item.method === 'string' ? item.method : '',
    reference: typeof item.reference === 'string' ? item.reference : '',
    hitRateDeltaPP: finite(item.hitRateDeltaPP),
    coverageDeltaPP: finite(item.coverageDeltaPP),
    f1DeltaPP: finite(item.f1DeltaPP),
    won: finite(item.won), tied: finite(item.tied), lost: finite(item.lost),
  }));
  const report = {
    origin: ['synthetic', 'private'].includes(results.origin) ? results.origin : 'unknown',
    status: typeof results.status === 'string' ? results.status : 'unknown',
    exploratory: typeof results.exploratory === 'boolean' ? results.exploratory : false,
    periods: Object.fromEntries(['train', 'validation', 'test'].filter(key => key in (results.periods ?? {})).map(key => [key, safePeriod(results.periods[key])])),
    seed: typeof results.seed === 'number' ? finite(results.seed) : scalar(results.seed),
    ruleVersion: typeof results.ruleVersion === 'string' ? results.ruleVersion : '',
    examples: numericFields(results.examples, ['train', 'validation', 'test']),
    methods: (results.methods ?? []).map(method => {
      const projected = {
        name: typeof method.name === 'string' ? method.name : '',
        metrics: projectMetrics(method.metrics),
        days: (method.days ?? []).map(day => ({
          date: typeof day.date === 'string' ? day.date : '',
          predicted: safeList(day.predicted), actual: safeList(day.actual), matches: safeList(day.matches),
          omissions: safeList(day.omissions), reasons: safeList(day.reasons),
        })),
        weeks: (method.weeks ?? []).map(week => ({
          start: typeof week.start === 'string' ? week.start : '',
          cutoffAt: typeof week.cutoffAt === 'string' ? week.cutoffAt : '',
          fingerprint: typeof week.fingerprint === 'string' ? week.fingerprint : '',
          metrics: projectMetrics(week.metrics),
        })),
      };
      if (method.known) projected.known = projectMetrics(method.known);
      if (method.novel) projected.novel = projectMetrics(method.novel);
      return projected;
    }),
    comparisons,
    limitations: Array.isArray(results.limitations) ? results.limitations.filter(item => typeof item === 'string') : [],
  };
  const decision = results.decision;
  if (decision && typeof decision === 'object' && !Array.isArray(decision)) report.decision = {
    bestReference: typeof decision.bestReference === 'string' ? decision.bestReference : null,
    f1DeltaPP: finite(decision.f1DeltaPP),
    unstable: typeof decision.unstable === 'boolean' ? decision.unstable : null,
    violations: finite(decision.violations),
    verdict: typeof decision.verdict === 'string' ? decision.verdict : '',
  };
  return report;
}

const showValue = value => Array.isArray(value) ? value.join(', ') : value == null ? '' : String(value);
const ratioDisplay = rate => rate?.value == null ? 'Sin calcular' : `${(rate.value * 100).toFixed(1)}% (${rate.numerator} / ${rate.denominator})`;
const count = (counts, key) => counts?.[key] ?? '—';

function metricsTable(metrics) {
  const counts = metrics.counts ?? {};
  const exclusions = metrics.exclusions ?? {};
  const exclusionReasons = Object.entries(exclusions.reasons ?? {}).map(([reason, value]) => `${reason}: ${value}`).join(', ') || 'Ninguno';
  const rows = [
    ['Acierto de recomendaciones', ratioDisplay(metrics.hitRate)],
    ['Cobertura de lo realizado', ratioDisplay(metrics.coverage)],
    ['F1', ratioDisplay(metrics.f1)],
    ['Coincidencia semanal', metrics.weeklyMatches ?? '—'],
    ['Cobertura de datos', `${count(counts, 'evaluableDays')} / ${count(counts, 'reservedDays')} días (${ratioDisplay(metrics.coverageRate)})`],
    ['Ejercicios no disponibles', count(counts, 'unavailableActuals')],
    ['Días fijados excluidos', exclusions.fixed ?? '—'],
    ['Días no evaluables', exclusions.unevaluable ?? '—'],
    ['Registros sin cobertura', exclusions.missingCoverage ?? '—'],
    ['Motivos de exclusión', exclusionReasons],
  ];
  return `<table class="metrics"><thead><tr><th>Indicador</th><th>Resultado</th></tr></thead><tbody>${rows.map(([label, value]) => `<tr><th scope="row">${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`).join('')}</tbody></table>`;
}

function periodLabel(key) { return ({ train: 'Entrenamiento', validation: 'Validación', test: 'Prueba' })[key] ?? key; }
function periodDates(period) {
  if (Array.isArray(period)) return `${period[0] ?? '—'} – ${period[1] ?? period[0] ?? '—'}`;
  if (typeof period === 'string') return period;
  return `${period?.start ?? period?.from ?? '—'} – ${period?.end ?? period?.to ?? '—'}`;
}

function decisionPanel(decision) {
  if (!decision) return '';
  const delta = decision.f1DeltaPP == null ? '—' : `${decision.f1DeltaPP.toFixed(1)} pp`;
  const stability = decision.unstable == null ? '—' : decision.unstable ? 'Inestable: depende de una sola semana' : 'Estable al quitar cualquier semana';
  const rows = [['Veredicto', decision.verdict], ['Mejor referencia', decision.bestReference ?? '—'], ['F1 Δ frente a la mejor referencia', delta], ['Estabilidad', stability], ['Incumplimientos', decision.violations ?? '—']];
  return `<section class="panel"><h2>Decisión</h2><table class="metrics"><tbody>${rows.map(([label, value]) => `<tr><th scope="row">${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`).join('')}</tbody></table></section>`;
}

/**
 * N4 contract: pass completed N3 metrics in `metrics`, optional per-week and
 * known/novel metric objects, and `comparisons` with deltas already expressed
 * in percentage points. This formatter only projects and presents these data.
 */
export function renderReport(results) {
  const report = projectReport(results);
  const originLabel = report.origin === 'synthetic' ? 'Simulación con datos sintéticos'
    : report.origin === 'private' ? 'Experimento con datos privados' : 'Origen no especificado';
  const periods = Object.entries(report.periods).map(([key, period]) => `<li><strong>${escapeHtml(periodLabel(key))}:</strong> ${escapeHtml(periodDates(period))}</li>`).join('');
  const examples = Object.entries(report.examples).map(([key, value]) => `<li><strong>${escapeHtml(periodLabel(key))}:</strong> ${escapeHtml(value)} ejemplos</li>`).join('');
  const comparisonRows = report.comparisons.map(item => `<tr><th>${escapeHtml(item.method)}</th><td>${escapeHtml(item.reference)}</td><td>${escapeHtml(item.hitRateDeltaPP == null ? '—' : `${item.hitRateDeltaPP.toFixed(1)} pp`)}</td><td>${escapeHtml(item.coverageDeltaPP == null ? '—' : `${item.coverageDeltaPP.toFixed(1)} pp`)}</td><td>${escapeHtml(item.f1DeltaPP == null ? '—' : `${item.f1DeltaPP.toFixed(1)} pp`)}</td><td>${escapeHtml(`${item.won ?? '—'} / ${item.tied ?? '—'} / ${item.lost ?? '—'}`)}</td></tr>`).join('');
  const methodSections = report.methods.map(method => {
    const weeks = method.weeks.map(week => `<article class="week"><h3>Semana desde ${escapeHtml(week.start)}</h3><p>Corte: ${escapeHtml(week.cutoffAt)} · Huella: ${escapeHtml(week.fingerprint)}</p>${metricsTable(week.metrics)}</article>`).join('');
    const breakdown = ['known', 'novel'].filter(key => method[key]).map(key => `<article class="breakdown"><h3>${key === 'known' ? 'Ejercicios conocidos' : 'Ejercicios nuevos'}</h3>${metricsTable(method[key])}</article>`).join('');
    const dayRows = method.days.map(day => `<tr><td>${escapeHtml(day.date)}</td><td>${escapeHtml(showValue(day.predicted))}</td><td>${escapeHtml(showValue(day.actual))}</td><td>${escapeHtml(showValue(day.matches))}</td><td>${escapeHtml(showValue(day.omissions))}</td><td>${escapeHtml(showValue(day.reasons))}</td></tr>`).join('');
    return `<section class="method"><h2>${escapeHtml(method.name)}</h2>${metricsTable(method.metrics)}${breakdown}${weeks ? `<h3>Resultados por semana</h3>${weeks}` : ''}<h3>Detalle diario</h3><div class="scroll"><table><thead><tr><th>Fecha</th><th>Propuesto</th><th>Realizado</th><th>Coincidencias</th><th>Omisiones</th><th>Motivos</th></tr></thead><tbody>${dayRows}</tbody></table></div></section>`;
  }).join('');
  const style = `<style>
    :root{color-scheme:light;--ink:#24352f;--muted:#62746d;--line:#dce7df;--paper:#f4f8f4;--card:#fff;--accent:#25634d;--soft:#eaf3ed}
    *{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
    main{max-width:1100px;margin:auto;padding:clamp(16px,4vw,40px)}header,.method,.panel{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:clamp(16px,3vw,26px);margin:0 0 20px;box-shadow:0 6px 24px #2345330a}
    h1,h2,h3{line-height:1.2;margin:0 0 12px}h1{font-size:clamp(1.6rem,4vw,2.2rem)}h2{font-size:1.4rem;color:var(--accent)}h3{font-size:1.05rem;margin-top:22px}
    p,.muted{color:var(--muted)}ul{padding-left:22px}.meta{display:flex;flex-wrap:wrap;gap:8px 20px}.tag{display:inline-block;background:var(--soft);border-radius:999px;padding:4px 11px;color:var(--accent);font-weight:650}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:16px}.scroll{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:.94rem}th,td{text-align:left;vertical-align:top;padding:9px 11px;border-bottom:1px solid var(--line)}thead th{background:var(--soft);color:var(--accent)}tbody th{font-weight:600}.metrics{max-width:760px}.week,.breakdown{padding:14px;border:1px solid var(--line);border-radius:12px;margin:12px 0}.week p{font-size:.9rem;overflow-wrap:anywhere}
    @media(max-width:600px){main{padding:12px}.method,header,.panel{border-radius:12px;padding:16px}.scroll table{min-width:650px}.metrics th,.metrics td{padding:8px}}
  </style>`;
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Informe de planificación</title>${style}</head><body><main><header><span class="tag">${escapeHtml(originLabel)}</span><h1>Informe de planificación</h1><p class="meta"><span>Estado: ${escapeHtml(report.status)}</span><span>${report.exploratory ? 'Exploratorio' : 'No exploratorio'}</span><span>Semilla: ${escapeHtml(report.seed ?? '—')}</span><span>Versión de reglas: ${escapeHtml(report.ruleVersion)}</span></p><div class="grid"><section class="panel"><h2>Periodos evaluados</h2><ul>${periods || '<li>Sin periodos disponibles</li>'}</ul></section><section class="panel"><h2>Ejemplos</h2><ul>${examples || '<li>Sin recuentos disponibles</li>'}</ul></section></div></header>${methodSections}${report.comparisons.length ? `<section class="panel"><h2>Comparación con referencias</h2><div class="scroll"><table><thead><tr><th>Método</th><th>Referencia</th><th>Acierto Δ</th><th>Cobertura Δ</th><th>F1 Δ</th><th>Ganadas / empatadas / perdidas</th></tr></thead><tbody>${comparisonRows}</tbody></table></div><p class="muted">Las diferencias se muestran en puntos porcentuales.</p></section>` : ''}${decisionPanel(report.decision)}<section class="panel"><h2>Limitaciones</h2><ul>${report.limitations.map(item => `<li>${escapeHtml(item)}</li>`).join('') || '<li>No especificadas</li>'}</ul></section></main></body></html>`;
  return { html, json: JSON.stringify(report, null, 2) };
}
