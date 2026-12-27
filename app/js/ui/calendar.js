// Calendar: day, 3-day, week, month and agenda views of the family's Google calendars.
//   #/calendar                    the view this device used last, at today
//   #/calendar/<view>/<date>      a view at a date
import { html, useState, useEffect, useRef } from '../vendor.js';
import * as store from '../store.js';
import { LS } from '../device.js';
import { syncNow } from '../sync.js';
import { ymdOf, dateOf, addDays, planFor, planTitle, extrasText } from '../meals.js';
import { sources, editableSources, calendarState, covered, ensureRange, refreshCalendar, eventsBetween, touchesDay, timeOn, layoutDay, isAhead } from '../calendar.js';
import { useApp, useNow, relativeTime } from './hooks.js';
import { Icon } from './icons.js';

const VIEWS = [['day', 'Day'], ['3day', '3-Day'], ['week', 'Week'], ['month', 'Month'], ['agenda', 'Agenda']];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const AGENDA_DAYS = 30;

const sunday = (d) => addDays(d, -dateOf(d).getDay());

/** The days a view shows: { from, to } (to is the day after the last). */
export function viewRange(view, date) {
  if (view === 'day') return { from: date, to: addDays(date, 1) };
  if (view === '3day') return { from: date, to: addDays(date, 3) };
  if (view === 'week') return { from: sunday(date), to: addDays(sunday(date), 7) };
  if (view === 'agenda') return { from: date, to: addDays(date, AGENDA_DAYS) };
  const first = date.slice(0, 8) + '01';
  const next = nextMonth(date, 1);
  const last = addDays(next, -1);
  return { from: sunday(first), to: addDays(sunday(last), 7) };
}

function nextMonth(date, n) {
  const d = dateOf(date);
  return ymdOf(new Date(d.getFullYear(), d.getMonth() + n, 1));
}

function step(view, date, n) {
  if (view === 'month') return nextMonth(date, n);
  return addDays(date, n * (view === 'day' ? 1 : view === '3day' ? 3 : view === 'week' ? 7 : AGENDA_DAYS));
}

function titleOf(view, date, range) {
  const a = dateOf(range.from);
  const b = dateOf(addDays(range.to, -1));
  if (view === 'day') return DOW[a.getDay()] + ', ' + MON[a.getMonth()] + ' ' + a.getDate();
  if (view === 'month') return MONTHS[dateOf(date).getMonth()] + (dateOf(date).getFullYear() === new Date().getFullYear() ? '' : ' ' + dateOf(date).getFullYear());
  return MON[a.getMonth()] + ' ' + a.getDate() + ' – ' + (a.getMonth() === b.getMonth() ? '' : MON[b.getMonth()] + ' ') + b.getDate();
}

/* Which calendars and layers this device hides. */
function readHidden() {
  const out = {};
  (LS.get('hh.cal.hidden') || '').split(',').filter(Boolean).forEach((k) => { out[k] = true; });
  return out;
}

export function CalendarScreen(props) {
  const app = useApp();
  const now = useNow();
  const today = ymdOf(now);
  const parts = props.route.split('/');
  const fallback = LS.get('hh.cal.view');
  const known = (v) => VIEWS.some((x) => x[0] === v);
  const view = known(parts[1]) ? parts[1] : known(fallback) ? fallback : 'week';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(parts[2] || '') ? parts[2] : today;
  const [hidden, setHidden] = useState(readHidden);
  const range = viewRange(view, date);
  const state = calendarState();
  const list = sources();

  // Views and dates replace each other in the address, so Back leaves the calendar.
  const go = (v, d) => { LS.set('hh.cal.view', v); location.replace('#/calendar/' + v + '/' + d); };
  const openDay = (d) => { location.hash = '#/calendar/day/' + d; };
  const toggle = (key) => {
    const next = Object.assign({}, hidden);
    if (next[key]) delete next[key]; else next[key] = true;
    LS.set('hh.cal.hidden', Object.keys(next).join(',') || null);
    setHidden(next);
  };

  useEffect(() => { refreshCalendar(false); }, []);
  useEffect(() => { ensureRange(range.from, range.to); }, [range.from, range.to, state.fetchedAt]);

  const events = eventsBetween(range.from, range.to, hidden);
  const missing = state.ready && !covered(range.from, range.to);
  const canAdd = editableSources().length > 0;
  const add = (d, hour) => app.openSheet({ type: 'event-form', date: d, hour: hour });
  const open = (e) => app.openSheet({ type: 'event', event: e });
  const shared = { range: range, date: date, today: today, now: now, events: events, hidden: hidden, onDay: openDay, onOpen: open, onAdd: canAdd ? add : null, quiet: !state.ready };
  const atToday = view === 'month' ? date.slice(0, 7) === today.slice(0, 7) : today >= range.from && today < range.to;

  return html`
    <div class="cal-head">
      <h1 class="h1">${titleOf(view, date, range)}</h1>
      <div class="row cal-nav">
        <button class="icon-btn" aria-label="Earlier" onClick=${() => go(view, step(view, date, -1))}><${Icon} name="back" /></button>
        <button class="btn" disabled=${atToday && (view === 'week' || view === 'month' || date === today)} onClick=${() => go(view, today)}>Today</button>
        <button class="icon-btn" aria-label="Later" onClick=${() => go(view, step(view, date, 1))}><${Icon} name="chevronRight" /></button>
      </div>
    </div>
    <div class="seg" role="tablist" aria-label="Calendar view">
      ${VIEWS.map((v) => html`<button role="tab" key=${v[0]} aria-selected=${view === v[0] ? 'true' : 'false'}
        onClick=${() => go(v[0], atToday && view !== 'day' ? today : date)}>${v[1]}</button>`)}
    </div>
    <div class="chips chips-scroll cal-filters" role="group" aria-label="What to show">
      ${list.map((s) => html`<${Toggle} key=${s.key} label=${s.name} color=${s.color} on=${!hidden[s.key]} onClick=${() => toggle(s.key)} />`)}
      <${Toggle} label="Meals" color="#3E8A66" on=${!hidden.meals} onClick=${() => toggle('meals')} />
      <${Toggle} label="Chores" color="#B4531F" on=${!hidden.chores} onClick=${() => toggle('chores')} />
    </div>
    <${Notice} state=${state} missing=${missing} sources=${list} />
    ${view === 'week' ? html`<${WeekView} ...${shared} />`
      : view === 'month' ? html`<${MonthView} ...${shared} />`
        : view === 'agenda' ? html`<${AgendaView} ...${shared} />`
          : html`<${TimeView} ...${shared} key=${view + range.from} />`}
    <div class="fab-space"></div>`;
}

function Toggle(props) {
  return html`<button class="cal-chip" aria-pressed=${props.on ? 'true' : 'false'} onClick=${props.onClick}>
    <span class="cal-dot" style=${'background:' + props.color}></span>${props.label}</button>`;
}

/** One calm message when something about the calendars needs attention; otherwise nothing. */
function Notice(props) {
  const s = props.state;
  const [busy, setBusy] = useState(false);
  const retry = async () => { setBusy(true); await syncNow(); await refreshCalendar(true); setBusy(false); };
  const again = html`<button class="btn btn-small" disabled=${busy} onClick=${retry}><${Icon} name="refresh" size="var(--icon-s)" />${busy ? 'Checking…' : 'Check again'}</button>`;
  if (s.problem === 'needs_update' || s.problem === 'needs_permission' || s.empty) {
    const text = s.problem === 'needs_update' ? 'The Google Sheet\'s script needs its calendar update before events can show up here.'
      : s.problem === 'needs_permission' ? 'The Google Sheet needs permission to use your calendars. In the Sheet, run Home Hub › Set up or repair sheet.'
        : 'In the Google Sheet, add each person\'s Gmail address under Members › calendar_id, and the Family calendar\'s ID under Settings › family_calendar_id.';
    return html`<section class="card cal-setup">
      <h2 class="h3">${s.empty ? 'Connect your Google calendars' : 'Calendars aren\'t connected yet'}</h2>
      <p class="muted">${text} Planned dinners and chores still show below.</p>
      ${again}
    </section>`;
  }
  if (!s.fetchedAt) {
    return s.problem ? html`<div class="banner"><span class="spacer">Couldn't reach your calendars yet.</span>${again}</div>`
      : html`<div class="banner cal-loading" role="status">Getting your calendars…</div>`;
  }
  if (props.missing) {
    return html`<div class="banner" role="status">${s.problem === 'offline' ? 'These dates aren\'t saved on this device. Connect to the internet to see them.' : 'Getting these dates…'}</div>`;
  }
  const locked = props.sources.filter((x) => x.state === 'not_shared');
  if (locked.length) {
    return html`<div class="banner"><span class="spacer">${locked.map((x) => x.name).join(' and ')}: ${locked.length === 1 ? 'this calendar isn\'t' : 'these calendars aren\'t'} shared with the hub's Google account yet.</span></div>`;
  }
  if (s.problem && Date.now() - new Date(s.fetchedAt) > 30 * 60000) {
    return html`<div class="banner"><span class="spacer">Showing your calendars as of ${relativeTime(s.fetchedAt)}.</span></div>`;
  }
  return null;
}

/* ---------- Shared pieces ---------- */

function info(e) {
  const list = sources();
  const on = e.on.map((k) => list.find((s) => s.key === k)).filter(Boolean);
  return { on: on, chip: on.length ? on[0].chip : '#E6E2DC', names: on.map((s) => s.name).join(' & ') };
}

function EventChip(props) {
  const e = props.event;
  const i = info(e);
  const time = timeOn(e, props.day);
  return html`<button class=${'ev' + (props.past ? ' ev-past' : '')} style=${'background:' + i.chip} onClick=${() => props.onOpen(e)}
      aria-label=${[time || 'All day', e.title || 'Busy', i.names].join(', ')}>
    ${i.on.length > 1 ? html`<span class="ev-dots">${i.on.map((s) => html`<span class="cal-dot" style=${'background:' + s.color}></span>`)}</span>` : null}
    ${time ? html`<b class="num">${time}</b>` : null}<span class="clip">${e.title || 'Busy'}</span></button>`;
}

/** Chores due on a day. Overdue ones count as today's. */
function choresOn(day, today) {
  return store.rows('Chores').filter((c) => c.active !== false && c.next_due && (day === today ? c.next_due <= today : day > today && c.next_due === day));
}

function choreText(list) {
  return list.length < 3 ? list.map((c) => c.title).join(', ') : list.length + ' chores';
}

/** The day's dinner and chores, as quiet lines under the events. */
function Layers(props) {
  const meal = props.hidden.meals ? '' : planTitle(planFor(props.day));
  const extra = meal ? extrasText(props.day) : '';
  const chores = props.hidden.chores ? [] : choresOn(props.day, props.today);
  if (!meal && !chores.length) return null;
  return html`<div class="layers">
    ${meal ? html`<span class="layer"><span style="color:var(--green)"><${Icon} name="meals" size="var(--icon-s)" /></span><span class="clip">${meal}${extra ? ' with ' + extra : ''}</span></span>` : null}
    ${chores.length ? html`<span class="layer"><span style="color:var(--amber-mark)"><${Icon} name="chores" size="var(--icon-s)" /></span><span class="clip">${choreText(chores)}</span></span>` : null}
  </div>`;
}

const daysIn = (range) => {
  const out = [];
  for (let d = range.from; d < range.to; d = addDays(d, 1)) out.push(d);
  return out;
};

/** One event as a row: time, whose it is, title. Used by the agenda and Home. */
export function EventRow(props) {
  const e = props.event;
  const i = info(e);
  return html`<button class="agenda-row" onClick=${() => props.onOpen(e)}>
    <span class="agenda-time num">${timeOn(e, props.day) || 'All day'}</span>
    <span class="ev-dots">${i.on.map((s) => html`<span class="cal-dot" key=${s.key} style=${'background:' + s.color}></span>`)}</span>
    <span class="stack spacer" style="gap:0.2rem;min-width:0"><span class="agenda-title">${e.title || 'Busy'}</span>
      <span class="small muted clip">${[i.names, e.location].filter(Boolean).join(' · ')}</span></span></button>`;
}

/* ---------- Week ---------- */

function WeekView(props) {
  return html`<div class="week">
    ${daysIn(props.range).map((d) => {
      const list = props.events.filter((e) => touchesDay(e, d));
      const at = dateOf(d);
      const isToday = d === props.today;
      return html`<div key=${d} class=${'week-day' + (isToday ? ' is-today' : '') + (d < props.today ? ' is-past' : '')}>
        <button class="week-date" onClick=${() => props.onDay(d)} aria-label=${'Open ' + DOW[at.getDay()] + ' ' + MON[at.getMonth()] + ' ' + at.getDate()}>
          <span>${DOW[at.getDay()].toUpperCase()}</span><b class="num">${at.getDate()}</b></button>
        <div class="week-body">
          ${list.length ? html`<div class="week-events">${list.map((e) => html`<${EventChip} key=${e.key} event=${e} day=${d} onOpen=${props.onOpen} past=${isToday && !isAhead(e, props.now)} />`)}</div>`
            : props.quiet ? null : html`<span class="muted week-none">Nothing scheduled</span>`}
          <${Layers} day=${d} today=${props.today} hidden=${props.hidden} />
        </div>
      </div>`;
    })}
  </div>`;
}

/* ---------- Month ---------- */

function MonthView(props) {
  const app = useApp();
  const max = app.mode === 'hub' ? 4 : 0;
  const month = props.date.slice(0, 7);
  return html`<div class=${'month' + (props.events.length > 60 ? ' month-full' : '')}>
    ${DOW.map((n) => html`<span class="month-dow" key=${n}>${app.mode === 'hub' ? n : n.charAt(0)}</span>`)}
    ${daysIn(props.range).map((d) => {
      const list = props.events.filter((e) => touchesDay(e, d));
      const meal = props.hidden.meals ? '' : planTitle(planFor(d));
      const chores = props.hidden.chores ? 0 : choresOn(d, props.today).length;
      const shown = list.length > max ? list.slice(0, Math.max(0, max - 1)) : list;
      const at = dateOf(d);
      const label = [MONTHS[at.getMonth()] + ' ' + at.getDate(), list.length === 1 ? '1 event' : list.length + ' events', meal ? 'dinner: ' + meal : '', chores ? chores + (chores === 1 ? ' chore' : ' chores') : ''].filter(Boolean).join(', ');
      return html`<button key=${d} class=${'month-day' + (d === props.today ? ' is-today' : '') + (d.slice(0, 7) !== month ? ' is-other' : '')} aria-label=${label} onClick=${() => props.onDay(d)}>
        <span class="month-top"><b class="num month-num">${at.getDate()}</b>
          <span class="month-marks">${meal ? html`<span style="color:var(--green)"><${Icon} name="meals" size="1em" /></span>` : null}${chores ? html`<span style="color:var(--amber-mark)"><${Icon} name="chores" size="1em" /></span>` : null}</span></span>
        ${max ? html`${shown.map((e) => html`<span class="month-ev" key=${e.key} style=${'background:' + info(e).chip}>${e.title || 'Busy'}</span>`)}
            ${list.length > shown.length ? html`<span class="month-more">+${list.length - shown.length} more</span>` : null}`
          : html`<span class="month-dots">${list.slice(0, 4).map((e) => html`<span class="cal-dot" key=${e.key} style=${'background:' + (info(e).on[0] || {}).color}></span>`)}</span>`}
      </button>`;
    })}
  </div>`;
}

/* ---------- Agenda ---------- */

function AgendaView(props) {
  const days = daysIn(props.range).map((d) => ({ day: d, list: props.events.filter((e) => touchesDay(e, d)) })).filter((x) => x.list.length);
  if (!days.length) {
    return props.quiet ? null : html`<div class="empty">
      <span class="empty-icon"><${Icon} name="calendar" size="calc(var(--icon) * 1.5)" /></span>
      <h2 class="h2">Nothing in these 30 days</h2>
      ${props.onAdd ? html`<button class="btn btn-accent" onClick=${() => props.onAdd(props.date)}><${Icon} name="plus" />Add an event</button>` : null}</div>`;
  }
  return html`<div class="stack" style="gap:var(--gap)">
    ${days.map((x) => {
      const at = dateOf(x.day);
      return html`<section key=${x.day} class="stack">
        <h2 class="h3">${x.day === props.today ? 'Today' : x.day === addDays(props.today, 1) ? 'Tomorrow' : DOW[at.getDay()]} <span class="muted" style="font-weight:600">${MON[at.getMonth()]} ${at.getDate()}</span></h2>
        <div class="card agenda-card">
          ${x.list.map((e) => html`<${EventRow} key=${e.key} event=${e} day=${x.day} onOpen=${props.onOpen} />`)}
          <${Layers} day=${x.day} today=${props.today} hidden=${props.hidden} />
        </div>
      </section>`;
    })}
  </div>`;
}

/* ---------- Day and 3-day ---------- */

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const hourName = (h) => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM');

function TimeView(props) {
  const days = daysIn(props.range);
  const box = useRef(null);
  const timed = props.events.filter((e) => !e.all_day);
  const minutes = props.now.getHours() * 60 + props.now.getMinutes();
  const pct = (m) => (m / 1440) * 100 + '%';

  // Open at the part of the day that matters: just before now, or before the first event.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let from = 7 * 60;
    if (days.indexOf(props.today) !== -1) from = minutes - 90;
    else timed.forEach((e) => { const d = new Date(e.start); if (days.indexOf(ymdOf(d)) !== -1) from = Math.min(from, d.getHours() * 60 - 30); });
    el.scrollTop = Math.max(0, from / 1440) * el.scrollHeight;
  }, []);

  const cols = 'grid-template-columns:var(--tg-hours) repeat(' + days.length + ', minmax(0, 1fr))';
  return html`<div class="tg">
    <div class="tg-head" style=${cols}>
      <span></span>
      ${days.map((d) => {
        const at = dateOf(d);
        const all = props.events.filter((e) => e.all_day && touchesDay(e, d));
        return html`<div class="tg-headcell" key=${d}>
          ${days.length > 1 ? html`<button class=${'tg-date' + (d === props.today ? ' is-today' : '')} onClick=${() => props.onDay(d)}>${DOW[at.getDay()]} <b class="num">${at.getDate()}</b></button>` : null}
          ${all.map((e) => html`<${EventChip} key=${e.key} event=${e} day=${d} onOpen=${props.onOpen} />`)}
          <${Layers} day=${d} today=${props.today} hidden=${props.hidden} />
        </div>`;
      })}
    </div>
    <div class="tg-scroll" ref=${box}>
      <div class="tg-grid" style=${cols}>
        <div class="tg-hours" aria-hidden="true">${HOURS.map((h) => html`<span key=${h}>${h ? hourName(h) : ''}</span>`)}</div>
        ${days.map((d) => html`<div class="tg-col" key=${d}>
          ${HOURS.map((h) => html`<button class="tg-slot" key=${h} disabled=${!props.onAdd} aria-label=${'Add an event on ' + DOW[dateOf(d).getDay()] + ' at ' + hourName(h)} onClick=${() => props.onAdd(d, h)}></button>`)}
          ${layoutDay(timed.filter((e) => touchesDay(e, d)), d).map((b) => {
            const i = info(b.event);
            return html`<button class=${'tg-ev' + (b.height < 50 ? ' tg-short' : '')} key=${b.event.key} onClick=${() => props.onOpen(b.event)}
                style=${'background:' + i.chip + ';top:' + pct(b.top) + ';height:' + pct(b.height) + ';left:' + (b.col / b.cols) * 100 + '%;width:' + 100 / b.cols + '%'}
                aria-label=${[timeOn(b.event, d), b.event.title || 'Busy', i.names].filter(Boolean).join(', ')}>
              <span class="tg-ev-title">${b.event.title || 'Busy'}</span>
              <span class="tg-ev-meta">${[timeOn(b.event, d), days.length === 1 ? i.names : '', days.length === 1 ? b.event.location : ''].filter(Boolean).join(' · ')}</span>
            </button>`;
          })}
          ${d === props.today ? html`<span class="tg-now" style=${'top:' + pct(minutes)} aria-hidden="true"></span>` : null}
        </div>`)}
      </div>
    </div>
  </div>`;
}
