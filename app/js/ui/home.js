// Home: what's happening today. Clock and weather, the next events, dinner, chores,
// groceries and the fridge note.
import { html } from '../vendor.js';
import * as store from '../store.js';
import { planFor, planTitle, planRecipe, extrasText, addDays } from '../meals.js';
import { eventsOn, isAhead, calendarState } from '../calendar.js';
import { weather } from '../weather.js';
import { useApp, useNow, ymd, timeParts, longDate, members } from './hooks.js';
import { Icon } from './icons.js';
import { Avatar } from './bits.js';
import { Photo, recipeMeta } from './food-bits.js';
import { EventRow } from './calendar.js';

export function HomeScreen() {
  const app = useApp();
  const now = useNow();
  const today = ymd(now);
  const t = timeParts(now);
  const hub = app.mode === 'hub';
  const w = weather(now);

  if (!hub) {
    return html`
      <div class="stack" style="gap:0.2rem">
        <span class="row small muted" style="font-weight:600">${longDate(now)}${w && w.now ? html`<span class="row" style="gap:0.4rem">· <${Icon} name=${w.now.icon} size="1.6rem" />${w.now.temp}° ${w.now.sky}</span>` : null}</span>
        <h1 class="h1">${app.member ? 'Hi, ' + app.member.name : 'Today'}</h1>
      </div>
      <${TodayCard} now=${now} />
      <${Dinner} today=${today} />
      <${ChoresToday} today=${today} />
      ${w ? html`<${Forecast} w=${w} />` : null}
      <${GroceryTile} />
      <${NoteTile} now=${now} />
      <div class="fab-space"></div>`;
  }
  return html`
    <div class="home-top">
      <div class="stack" style="gap:0.8rem">
        <div class="row" style="align-items:baseline;gap:1.4rem">
          <span class="num" style="font-family:var(--display);font-size:var(--fs-hero);font-weight:700;letter-spacing:-0.035em;line-height:0.9">${t.time}</span>
          <span style="font-family:var(--display);font-size:5.2rem;font-weight:600;color:var(--muted)">${t.ampm}</span>
        </div>
        <span style="font-size:4rem;font-weight:600">${longDate(now)}</span>
      </div>
      <${WeatherNow} w=${w} />
    </div>
    ${w ? html`<${Forecast} w=${w} />` : null}
    <div class="grid-2">
      <${TodayCard} now=${now} />
      <${Dinner} today=${today} />
    </div>
    <${ChoresToday} today=${today} />
    <div class="grid-2">
      <${GroceryTile} />
      <${NoteTile} now=${now} />
    </div>`;
}

/* ---------- Weather ---------- */

function WeatherNow(props) {
  const w = props.w;
  if (!w) {
    return store.setting('latitude', '') !== '' ? null
      : html`<a class="btn btn-small" href="#/settings"><${Icon} name="sun" size="var(--icon-s)" />Set up weather</a>`;
  }
  const d = w.today;
  return html`<div class="wx-now">
    ${w.now ? html`<span class="wx-temp num"><${Icon} name=${w.now.icon} size="7.2rem" />${w.now.temp}°</span><span style="font-weight:600">${w.now.sky}</span>` : null}
    ${d ? html`<span class="muted num" style="font-weight:600">High ${d.hi}° · Low ${d.lo}°</span>` : null}
  </div>`;
}

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function Forecast(props) {
  const days = props.w.next.slice(0, 5);
  if (!days.length) return null;
  return html`<section class="wx-strip" aria-label="Next 5 days">
    ${days.map((d) => html`<div class="wx-day" key=${d.date} role="img" aria-label=${DOW[dayOf(d.date)] + ': ' + d.sky + ', high ' + d.hi + ', low ' + d.lo}>
      <span class="small" style="font-weight:700">${DOW[dayOf(d.date)]}</span><${Icon} name=${d.icon} />
      <span class="num"><b>${d.hi}°</b> <span class="muted">${d.lo}°</span></span></div>`)}
  </section>`;
}
const dayOf = (s) => new Date(s + 'T12:00:00').getDay();

/* ---------- Today's events ---------- */

function TodayCard(props) {
  const app = useApp();
  const today = ymd(props.now);
  const tomorrow = addDays(today, 1);
  const state = calendarState();
  const open = (e) => app.openSheet({ type: 'event', event: e });
  const list = eventsOn(today).filter((e) => isAhead(e, props.now));
  const shown = list.slice(0, 4);
  // A quiet rest of the day leaves room for what's coming tomorrow.
  const next = shown.length < 3 ? eventsOn(tomorrow).slice(0, 4 - Math.max(1, shown.length)) : [];
  let empty = '';
  if (!state.ready) {
    empty = state.empty || state.problem === 'needs_update' || state.problem === 'needs_permission' ? 'Your Google calendars aren\'t connected yet.'
      : state.problem ? 'Couldn\'t reach your calendars yet.' : 'Getting your calendars…';
  } else if (!list.length) empty = next.length ? 'Nothing more today.' : 'Nothing on the calendar today or tomorrow.';
  const rows = (events, day) => html`<div>${events.map((e) => html`<${EventRow} key=${e.key} event=${e} day=${day} onOpen=${open} />`)}</div>`;
  return html`<section class="card" aria-labelledby="today-h">
    <div class="card-head">
      <h2 class="h2" id="today-h">Today</h2>
      <a class="small" style="font-weight:700;text-decoration:none" href="#/calendar">Calendar</a>
    </div>
    ${empty ? html`<p class="muted" style="padding:0.8rem 0">${empty}</p>` : rows(shown, today)}
    ${list.length > shown.length ? html`<a class="small" style="font-weight:700;text-decoration:none" href=${'#/calendar/day/' + today}>${list.length - shown.length} more today</a>` : null}
    ${next.length ? html`<h3 class="eyebrow" style="padding-top:0.6rem">Tomorrow</h3>${rows(next, tomorrow)}` : null}
  </section>`;
}

/* ---------- Chores ---------- */

function ChoresToday(props) {
  const app = useApp();
  const today = props.today;
  const pendingDone = new Set(store.pendingOutbox()
    .filter((e) => e.kind === 'call' && e.action === 'completeChore')
    .map((e) => e.payload.chore_id));
  const doneToday = new Set(store.rows('ChoreLog')
    .filter((l) => !l.skipped && l.done_at && ymd(new Date(l.done_at)) === today)
    .map((l) => l.chore_id));

  const items = store.rows('Chores')
    .filter((c) => c.active !== false && ((c.next_due && c.next_due <= today) || doneToday.has(c.id) || pendingDone.has(c.id)))
    .map((c) => ({
      chore: c,
      done: doneToday.has(c.id) || pendingDone.has(c.id),
      late: c.next_due && c.next_due < today && !doneToday.has(c.id) && !pendingDone.has(c.id)
    }))
    .sort((a, b) => (a.done - b.done) || (b.late - a.late) || String(a.chore.title).localeCompare(b.chore.title));

  const people = members();
  const groups = people.map((m) => ({ member: m, items: items.filter((i) => i.chore.next_assignee === m.id) }));
  const anyone = items.filter((i) => !people.some((m) => m.id === i.chore.next_assignee));
  if (anyone.length) groups.push({ member: null, items: anyone });

  const complete = (c) => {
    store.queueCall('completeChore', { chore_id: c.id, done_at: new Date().toISOString() }, app.memberId);
    app.toast('Nice. ' + c.title + ' is done.');
  };

  return html`<section class="card" aria-labelledby="chores-h">
    <div class="card-head">
      <h2 class="h2" id="chores-h">Chores today</h2>
      <a class="small" style="font-weight:700;text-decoration:none" href="#/chores">All chores</a>
    </div>
    ${items.length === 0
      ? html`<div class="row muted" style="padding:1.2rem 0"><${Icon} name="sparkle" /> Nothing due today.</div>`
      : html`<div class=${app.mode === 'hub' && groups.length > 1 ? 'grid-2' : 'stack'} style="gap:var(--gap)">
          ${groups.filter((g) => g.items.length).map((g) => html`<div class="stack">
            <div class="row">
              ${g.member ? html`<${Avatar} member=${g.member} size="calc(var(--avatar) * 0.85)" />` : null}
              <span style="font-weight:700">${g.member ? g.member.name : 'Anyone'}</span>
              <span class="small muted">${countLeft(g.items)}</span>
            </div>
            ${g.items.map((i) => html`<${ChoreRow} item=${i} onDone=${() => complete(i.chore)} />`)}
          </div>`)}
        </div>`}
  </section>`;
}

function countLeft(items) {
  const n = items.filter((i) => !i.done).length;
  return n === 0 ? 'All done' : n + ' left';
}

function ChoreRow(props) {
  const i = props.item;
  const c = i.chore;
  const bg = i.done ? 'var(--green-soft)' : i.late ? 'var(--amber-soft)' : 'var(--ground)';
  const ring = i.done ? 'var(--green-fill)' : i.late ? 'var(--amber-mark)' : 'var(--faint)';
  const meta = i.done ? 'Done' : i.late ? 'Due ' + c.next_due.slice(5).replace('-', '/') + (c.est_min ? ' · ' + c.est_min + ' min' : '') : (c.est_min ? c.est_min + ' min' : c.room || '');
  return html`<button onClick=${i.done ? null : props.onDone} aria-pressed=${i.done ? 'true' : 'false'}
    style=${'display:flex;align-items:center;gap:1.8rem;min-height:var(--tap);padding:1rem 2rem;border-radius:var(--r-tile);border:0;text-align:left;color:var(--ink);background:' + bg}>
    <span style=${'width:calc(var(--tap) * 0.57);height:calc(var(--tap) * 0.57);flex-shrink:0;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;border:0.3rem solid ' + ring + ';background:' + (i.done ? 'var(--green-fill)' : 'var(--surface)')}>
      ${i.done ? html`<${Icon} name="check" size="calc(var(--tap) * 0.34)" stroke="3" />` : null}
    </span>
    <span class="stack" style="gap:0.3rem;min-width:0">
      <span style=${'font-weight:600;line-height:1.2;' + (i.done ? 'text-decoration:line-through;color:var(--muted)' : '')}>${c.title}</span>
      <span class="small" style=${'font-weight:600;color:' + (i.done ? 'var(--green)' : i.late ? 'var(--amber-ink)' : 'var(--muted)')}>${meta}</span>
    </span>
  </button>`;
}

function Dinner(props) {
  const plan = planFor(props.today);
  const r = planRecipe(plan);
  const title = planTitle(plan);
  const extra = extrasText(props.today);
  if (!title) {
    return html`<a class="card" href="#/meals" style="text-decoration:none;color:inherit">
      <span class="eyebrow" style="color:var(--green)">Tonight's dinner</span>
      <span class="h3">Nothing planned yet</span>
      <span class="row small" style="font-weight:700;color:var(--green)">Pick something <${Icon} name="chevronRight" size="var(--icon-s)" /></span>
    </a>`;
  }
  return html`<section class="card dinner-card">
    ${r ? html`<a href=${'#/meals/recipe/' + r.id} aria-label=${'Open ' + title}><${Photo} recipe=${r} class="photo-dinner" eager=${true} /></a>` : null}
    <div class="stack" style="gap:0.6rem">
      <span class="eyebrow" style="color:var(--green)">Tonight's dinner</span>
      <span class="h3">${title}</span>
      ${extra ? html`<span class="day-with">with ${extra}</span>` : null}
      ${r && recipeMeta(r) ? html`<span class="small muted">${recipeMeta(r)}</span>` : null}
    </div>
    <div class="row dinner-go">
      ${r ? html`<a class="btn spacer" href=${'#/meals/recipe/' + r.id}>Recipe</a>` : html`<a class="btn spacer" href="#/meals">Dinner plan</a>`}
      ${r && String(r.steps || '').trim() ? html`<a class="btn btn-accent spacer" href=${'#/meals/cook/' + r.id}>Cook</a>` : null}
    </div>
  </section>`;
}

function GroceryTile() {
  const left = store.rows('Grocery').filter((g) => !g.checked).length;
  return html`<a class="card" href="#/meals/grocery" style="text-decoration:none;color:inherit;flex-direction:row;align-items:center;gap:var(--gap)">
    <span style="color:var(--green)"><${Icon} name="cart" size="calc(var(--icon) * 1.2)" /></span>
    <span class="stack" style="gap:0">
      <span style="font-family:var(--display);font-size:var(--fs-h2);font-weight:700;line-height:1">${left}</span>
      <span class="small muted" style="font-weight:600">${left === 1 ? 'item' : 'items'} on the grocery list</span>
    </span>
  </a>`;
}

function NoteTile(props) {
  const nowIso = props.now.toISOString();
  const notes = store.rows('Notes')
    .filter((n) => n.pinned || !n.expires_at || n.expires_at > nowIso)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const n = notes[0];
  if (!n) return null;
  const author = n.author ? store.row('Members', n.author) : null;
  return html`<div class="card" style="background:var(--note)">
    <span style="font-weight:600;line-height:1.3">${n.text}</span>
    <span class="row small muted" style="font-weight:600">
      ${author ? html`<${Avatar} member=${author} size="calc(var(--avatar) * 0.62)" />` : null}
      ${author ? author.name : 'Note'}${notes.length > 1 ? ' · ' + (notes.length - 1) + ' more' : ''}
    </span>
  </div>`;
}
