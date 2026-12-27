// The two charts Fitness uses. Shapes are SVG; every word is real text at its normal size,
// so nothing shrinks or stretches with the screen. Both charts have one series and one axis.
import { html, useState } from '../vendor.js';
import { shortDate } from './hooks.js';
import { dateOf } from '../meals.js';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Minutes for each day of a week: [{ date, minutes }]. */
export function WeekBars(props) {
  const top = Math.max(30, Math.max.apply(null, props.days.map((d) => d.minutes)));
  return html`<div class="wbars" role="img" aria-label=${props.days.map((d) => DOW[dateOf(d.date).getDay()] + ' ' + d.minutes + ' minutes').join(', ')}>
    ${props.days.map((d) => html`<div class=${'wbar' + (d.date === props.today ? ' wbar-today' : '')} key=${d.date}>
      <span class="wbar-plot"><span class="wbar-n num">${d.minutes || ''}</span><span class="wbar-fill" style=${'height:' + (d.minutes ? Math.max(3, d.minutes / top * 82) : 0) + '%'}></span></span>
      <span class="small">${DOW[dateOf(d.date).getDay()]}</span></div>`)}
  </div>`;
}

/** Round gridline values that cover lo..hi: at most four, evenly spaced. */
export function gridFor(lo, hi, unit) {
  if (hi === lo) { hi += unit || 1; lo = Math.max(0, lo - (unit || 1)); }
  const raw = (hi - lo) / 2;
  const mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
  const steps = unit === 60 ? [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800] : [1, 2, 2.5, 5, 10].map((k) => k * mag);
  const step = steps.find((s) => s >= raw * 0.99) || raw;
  const out = [];
  for (let v = Math.floor(lo / step + 1e-9) * step; ; v += step) {
    out.push(Math.round(v * 1000) / 1000);
    if (v >= hi - 1e-9) break;
  }
  return out;
}

/**
 * Progress over time. points: [{ date, value }], oldest first. Touch or drag anywhere (or use
 * the arrow keys) to read a day; it starts on the latest.
 */
export function LineChart(props) {
  const pts = props.points;
  const [at, setAt] = useState(-1);
  const i = at < 0 || at >= pts.length ? pts.length - 1 : at;
  const values = pts.map((p) => p.value);
  const grid = gridFor(Math.min.apply(null, values), Math.max.apply(null, values), props.time ? 60 : 0);
  const lo = grid[0];
  const hi = grid[grid.length - 1];
  const t0 = dateOf(pts[0].date).getTime();
  const span = Math.max(1, dateOf(pts[pts.length - 1].date).getTime() - t0);
  const x = (p) => (pts.length === 1 ? 50 : (dateOf(p.date).getTime() - t0) / span * 100);
  const y = (v) => (hi - v) / (hi - lo) * 100;
  const near = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const want = (e.clientX - box.left) / box.width * 100;
    let best = 0;
    pts.forEach((p, k) => { if (Math.abs(x(p) - want) < Math.abs(x(pts[best]) - want)) best = k; });
    setAt(best);
  };
  const key = (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d) { e.preventDefault(); setAt(Math.max(0, Math.min(pts.length - 1, i + d))); }
  };
  const p = pts[i];
  const day = (d) => shortDate(dateOf(d)).split(', ')[1];
  return html`<div class="lchart">
    <div class="lchart-y" aria-hidden="true">${grid.map((v) => html`<span class="small num" style=${'top:' + y(v) + '%'}>${props.axis(v)}</span>`)}</div>
    <div class="lchart-plot" tabindex="0" role="slider" aria-label=${props.label} aria-valuemin="1" aria-valuemax=${pts.length} aria-valuenow=${i + 1} aria-valuetext=${day(p.date) + ', ' + props.text(p.value)}
        onPointerDown=${near} onPointerMove=${(e) => { if (e.pointerType === 'mouse' || e.buttons) near(e); }} onKeyDown=${key}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        ${grid.map((v) => html`<line class="lchart-grid" x1="0" x2="100" y1=${y(v)} y2=${y(v)}></line>`)}
        <line class="lchart-now" x1=${x(p)} x2=${x(p)} y1="0" y2="100"></line>
        <polyline class="lchart-line" points=${pts.map((q) => x(q) + ',' + y(q.value)).join(' ')}></polyline>
      </svg>
      ${pts.map((q, k) => html`<span key=${q.date} class=${'lchart-dot' + (k === i ? ' lchart-dot-on' : '')} style=${'left:' + x(q) + '%;top:' + y(q.value) + '%'}></span>`)}
      <span class="lchart-tip num" style=${'left:' + x(p) + '%;transform:translateX(-' + x(p) + '%)'}><b>${props.text(p.value)}</b> ${day(p.date)}</span>
    </div>
    <div class="lchart-x small muted" aria-hidden="true"><span>${day(pts[0].date)}</span>${pts.length > 1 ? html`<span>${day(pts[pts.length - 1].date)}</span>` : null}</div>
  </div>`;
}
