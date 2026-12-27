// The event sheets: what an event says, and adding or changing one.
import { html, useState } from '../vendor.js';
import { ymdOf, dateOf, addDays } from '../meals.js';
import { sources, editableSources, saveEvent, deleteEvent, calendarState, clock, lastDay } from '../calendar.js';
import { useApp, longDate, shortDate } from './hooks.js';
import { Icon } from './icons.js';
import { Sheet } from './sheets.js';

const REPEATS = [['none', 'Doesn\'t repeat'], ['daily', 'Every day'], ['weekdays', 'Every weekday (Mon–Fri)'], ['weekly', 'Every week'], ['biweekly', 'Every 2 weeks'], ['monthly', 'Every month'], ['yearly', 'Every year']];

export function whenText(e) {
  if (e.all_day) {
    const last = lastDay(e);
    return last === e.start ? longDate(dateOf(e.start)) + ', all day' : shortDate(dateOf(e.start)) + ' to ' + shortDate(dateOf(last));
  }
  const a = new Date(e.start);
  const b = new Date(e.end);
  if (ymdOf(a) === ymdOf(b)) return longDate(a) + ', ' + clock(a) + (b > a ? ' to ' + clock(b) : '');
  return shortDate(a) + ', ' + clock(a) + ' to ' + shortDate(b) + ', ' + clock(b);
}

export function EventSheet(props) {
  const app = useApp();
  const e = props.event;
  const [asking, setAsking] = useState(false);
  const list = sources();
  const on = (e.on || [e.source]).map((k) => list.find((s) => s.key === k)).filter(Boolean);
  const canEdit = on.some((s) => s.key === e.source && s.kind !== 'extra');
  const remove = (scope) => {
    // On two people's calendars it's the same event twice, so take off both copies.
    on.filter((s) => s.kind !== 'extra').forEach((s) => deleteEvent(Object.assign({}, e, { source: s.key }), scope, app.memberId));
    app.toast((e.title || 'Event') + (scope === 'all' ? ' and its repeats removed' : ' removed'));
    props.onClose();
  };
  return html`<${Sheet} title=${e.title || 'Busy'} onClose=${props.onClose}>
    <div class="stack" style="gap:var(--gap)">
      <div class="row"><${Icon} name="calendar" /><span style="font-weight:600">${whenText(e)}${e.repeats ? html`<span class="muted"> · repeats</span>` : null}</span></div>
      <div class="row wrap">${on.map((s) => html`<span class="who-chip" style=${'background:' + s.chip}><span class="cal-dot" style=${'background:' + s.color}></span>${s.name}</span>`)}</div>
      ${e.location ? html`<div class="row"><${Icon} name="pin" /><span>${e.location}</span></div>` : null}
      ${e.notes ? html`<p class="ev-notes">${e.notes}</p>` : null}
    </div>
    ${!canEdit ? html`<p class="small muted">This calendar is view-only here.</p>`
      : asking ? html`<div class="stack">
          <span style="font-weight:700">${e.repeats ? 'This event repeats. What should go?' : 'Delete this from Google Calendar?'}</span>
          ${e.repeats ? html`<button class="btn btn-block btn-danger" onClick=${() => remove('one')}>Just this one</button>
              <button class="btn btn-block btn-danger" onClick=${() => remove('all')}>Every one, past and future</button>`
            : html`<button class="btn btn-block btn-danger" onClick=${() => remove('one')}>Delete it</button>`}
          <button class="btn btn-block" onClick=${() => setAsking(false)}>Keep it</button>
        </div>`
        : html`<div class="row">
          <button class="btn spacer" onClick=${() => setAsking(true)}><${Icon} name="trash" />Delete</button>
          <button class="btn btn-ink spacer" onClick=${() => app.openSheet({ type: 'event-form', event: e })}><${Icon} name="edit" />Edit</button>
        </div>`}
  <//>`;
}

const hhmm = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
const toDate = (day, time) => {
  const d = dateOf(day);
  const t = String(time || '00:00').split(':').map(Number);
  d.setHours(t[0], t[1], 0, 0);
  return d;
};

/** The form's starting values: an existing event, or a new one at a day and hour. */
function startingFields(props, app) {
  const e = props.event;
  if (e) {
    const a = e.all_day ? null : new Date(e.start);
    const b = e.all_day ? null : new Date(e.end);
    return { title: e.title, source: e.source, allDay: e.all_day, d1: a ? ymdOf(a) : e.start, t1: a ? hhmm(a) : '09:00', d2: b ? ymdOf(b) : addDays(e.end, -1), t2: b ? hhmm(b) : '10:00',
      repeat: 'none', until: '', location: e.location || '', notes: e.notes || '' };
  }
  const now = new Date();
  const day = props.date || ymdOf(now);
  const hour = props.hour !== undefined ? props.hour : day === ymdOf(now) ? now.getHours() + 1 : 9;
  const a = dateOf(day);
  a.setHours(hour, 0, 0, 0);
  const b = new Date(a.getTime() + 3600e3);
  const mine = editableSources();
  const pick = mine.find((s) => s.member === app.memberId) || mine.find((s) => s.kind === 'family') || mine[0];
  return { title: '', source: pick ? pick.key : '', allDay: false, d1: ymdOf(a), t1: hhmm(a), d2: ymdOf(b), t2: hhmm(b), repeat: 'none', until: '', location: '', notes: '' };
}

export function EventForm(props) {
  const app = useApp();
  const was = props.event || null;
  const [f, setF] = useState(() => {
    const start = startingFields(props, app);
    start.length = toDate(start.d2, start.t2) - toDate(start.d1, start.t1);
    return start;
  });
  const [scope, setScope] = useState('one');
  const [more, setMore] = useState(!!(was && (was.location || was.notes)));
  const set = (fields) => setF((cur) => Object.assign({}, cur, fields));
  const mine = editableSources();

  if (!mine.length) {
    const s = calendarState();
    return html`<${Sheet} title="Add an event" onClose=${props.onClose}>
      <p class="muted">${s.fetchedAt || s.problem ? 'Your Google calendars aren\'t connected to the hub yet. The Calendar screen shows what\'s left to do.' : 'Still getting your calendars. Try again in a moment.'}</p>
      <a class="btn btn-ink btn-block" href="#/calendar" onClick=${props.onClose}>Open Calendar</a>
    <//>`;
  }

  const whole = scope === 'all';
  const a = f.allDay ? dateOf(f.d1) : toDate(f.d1, f.t1);
  const b = f.allDay ? dateOf(f.d2) : toDate(f.d2, f.t2);
  const badTime = !(f.d1 >= '2000') || !(f.d2 >= '2000') || (!f.allDay && (!f.t1 || !f.t2)) || b < a;
  const badUntil = f.repeat !== 'none' && f.until && f.until < f.d1;
  const longAllDay = f.allDay && f.repeat !== 'none' && f.d2 !== f.d1;
  // Moving the start carries the end along, so an hour stays an hour. (Half-typed years are left alone.)
  const typed = (d, t) => d >= '2000' && !!t;
  const setStart = (fields) => setF((cur) => {
    const next = Object.assign({}, cur, fields);
    if (typed(next.d1, next.t1)) {
      const end = new Date(toDate(next.d1, next.t1).getTime() + cur.length);
      next.d2 = ymdOf(end);
      next.t2 = hhmm(end);
    }
    return next;
  });
  const setEnd = (fields) => setF((cur) => {
    const next = Object.assign({}, cur, fields);
    if (typed(next.d1, next.t1) && typed(next.d2, next.t2)) {
      const length = toDate(next.d2, next.t2) - toDate(next.d1, next.t1);
      if (length >= 0) next.length = length;
    }
    return next;
  });
  const longNotes = !!was && (was.notes || '').length >= 2000; // only the start of it was read
  const canMove = !was || (!was.repeats && !was.guests);
  const submit = (ev) => {
    ev.preventDefault();
    if (!f.title.trim() || badTime || badUntil || longAllDay) return;
    const event = { source: f.source, title: f.title.trim(), all_day: f.allDay, location: f.location.trim(), notes: f.notes.trim(), repeat: f.repeat, repeat_until: f.repeat === 'none' ? '' : f.until,
      start: f.allDay ? f.d1 : a.toISOString(), end: f.allDay ? addDays(f.d2, 1) : b.toISOString() };
    if (whole) { event.all_day = was.all_day; event.start = was.start; event.end = was.end; }
    const saved = saveEvent(event, was, scope, app.memberId);
    app.toast(!saved ? 'Nothing changed' : was ? 'Event updated' : event.title + ' added to ' + (mine.find((s) => s.key === f.source) || {}).name);
    props.onClose();
  };

  return html`<${Sheet} title=${was ? 'Edit event' : 'Add an event'} onClose=${props.onClose}>
    <form class="stack" style="gap:var(--gap)" onSubmit=${submit}>
      <div class="field"><label for="e-title">What</label>
        <input id="e-title" class="input" value=${f.title} maxlength="300" onInput=${(e) => set({ title: e.target.value })} placeholder="Dentist" autocomplete="off" required /></div>
      ${was && was.repeats ? html`<div class="field"><label>Change</label>
        <div class="seg" role="radiogroup" aria-label="Which events to change">
          ${[['one', 'Just this one'], ['all', 'Every one']].map((o) => html`<button type="button" role="radio" aria-checked=${scope === o[0] ? 'true' : 'false'} aria-selected=${scope === o[0] ? 'true' : 'false'} onClick=${() => setScope(o[0])}>${o[1]}</button>`)}
        </div>
        ${whole ? html`<span class="small muted">Name, place and notes change on every one. To move the whole series to a new time, use Google Calendar.</span>` : null}</div>` : null}
      <div class="field"><label>Calendar</label>
        <div class="chips" role="radiogroup" aria-label="Calendar">
          ${mine.filter((s) => canMove || s.key === f.source).map((s) => html`<button type="button" key=${s.key} role="radio" class="cal-chip" aria-checked=${f.source === s.key ? 'true' : 'false'} aria-pressed=${f.source === s.key ? 'true' : 'false'}
            onClick=${() => set({ source: s.key })}><span class="cal-dot" style=${'background:' + s.color}></span>${s.name}</button>`)}
        </div></div>
      ${whole ? null : html`
        <button type="button" class="switch-row" role="switch" aria-checked=${f.allDay ? 'true' : 'false'} onClick=${() => set({ allDay: !f.allDay })}><span class="spacer">All day</span><span class="switch"></span></button>
        <div class="when">
          <div class="field"><label for="e-d1">Starts</label><input id="e-d1" class="input" type="date" value=${f.d1} required onInput=${(e) => setStart({ d1: e.target.value })} /></div>
          ${f.allDay ? null : html`<div class="field"><label for="e-t1">at</label><input id="e-t1" class="input" type="time" value=${f.t1} required onInput=${(e) => setStart({ t1: e.target.value })} /></div>`}
          <div class="field"><label for="e-d2">Ends</label><input id="e-d2" class="input" type="date" value=${f.d2} min=${f.d1} required onInput=${(e) => setEnd({ d2: e.target.value })} /></div>
          ${f.allDay ? null : html`<div class="field"><label for="e-t2">at</label><input id="e-t2" class="input" type="time" value=${f.t2} required onInput=${(e) => setEnd({ t2: e.target.value })} /></div>`}
        </div>
        ${badTime && typed(f.d1, f.t1) && typed(f.d2, f.t2) ? html`<span class="error-text" role="alert">It ends before it starts.</span>` : null}
        ${was && was.repeats ? null : html`<div class="when">
          <div class="field"><label for="e-rep">Repeats</label><select id="e-rep" class="input" value=${f.repeat} onChange=${(e) => set({ repeat: e.target.value })}>
            ${REPEATS.map((r) => html`<option value=${r[0]} selected=${f.repeat === r[0]}>${r[1]}</option>`)}</select></div>
          ${f.repeat === 'none' ? null : html`<div class="field"><label for="e-until">Until (optional)</label><input id="e-until" class="input" type="date" min=${f.d1} value=${f.until} onInput=${(e) => set({ until: e.target.value })} /></div>`}
        </div>`}
        ${longAllDay ? html`<span class="error-text" role="alert">An all-day event that repeats can only last one day.</span>` : null}
        ${badUntil ? html`<span class="error-text" role="alert">It stops repeating before it starts.</span>` : null}`}
      ${more ? html`
        <div class="field"><label for="e-loc">Where</label><input id="e-loc" class="input" value=${f.location} maxlength="500" onInput=${(e) => set({ location: e.target.value })} autocomplete="off" /></div>
        ${longNotes ? html`<p class="small muted">These notes are long, so edit them in Google Calendar.</p>` : html`<div class="field"><label for="e-notes">Notes</label><textarea id="e-notes" class="input area" rows="3" maxlength="4000" value=${f.notes} onInput=${(e) => set({ notes: e.target.value })}></textarea></div>`}`
        : html`<button type="button" class="btn btn-quiet" style="align-self:flex-start" onClick=${() => setMore(true)}><${Icon} name="plus" size="var(--icon-s)" />Place and notes</button>`}
      <button type="submit" class="btn btn-accent btn-block" disabled=${!f.title.trim() || badTime || badUntil || longAllDay}>${was ? 'Save changes' : 'Add event'}</button>
    </form>
  <//>`;
}
