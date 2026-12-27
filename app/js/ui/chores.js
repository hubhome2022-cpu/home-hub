// Chores: who's doing what, points and streaks. Home shows today's part of the same list.
import { html, useState } from '../vendor.js';
import * as store from '../store.js';
import * as C from '../chores.js';
import { openCount } from '../projects.js';
import { useApp, useNow, ymd, longDate, shortDate, members } from './hooks.js';
import { Icon } from './icons.js';
import { Avatar } from './bits.js';
import { Sheet } from './sheets.js';
import { ProjectsScreen } from './projects.js';

const AHEAD = 21;

export function ChoresScreen(props) {
  const parts = props.route.split('/');
  if (parts[1] === 'library') return html`<${Library} />`;
  if (parts[1] === 'projects') return html`<${ProjectsScreen} id=${parts[2] || ''} />`;
  return html`<${Board} />`;
}

/** Chores | Projects, at the top of both screens. */
export function HouseTabs(props) {
  const n = openCount();
  return html`<nav class="seg" aria-label="Chores and projects">
    <a href="#/chores" aria-current=${props.on === 'chores' ? 'page' : null}>Chores</a>
    <a href="#/chores/projects" aria-current=${props.on === 'projects' ? 'page' : null}>Projects${n ? ' · ' + n : ''}</a>
  </nav>`;
}

/* ---------- One row, shared with Home ---------- */

/** Marks a chore done or takes it back, with an Undo. */
export function useToggleChore() {
  const app = useApp();
  return (item) => {
    if (item.log) {
      C.undo(item.log.id, app.memberId);
      app.toast(item.chore.title + ' isn\'t done after all');
      return;
    }
    const id = C.complete(item.chore.id, app.memberId);
    const pts = C.pointsFor(item.chore);
    app.toast('+' + pts + (pts === 1 ? ' point' : ' points') + (app.member ? ' for ' + app.member.name : ''), 'Undo', () => C.undo(id, app.memberId));
  };
}

export function ChoreRow(props) {
  const i = props.item;
  const c = i.chore;
  const app = useApp();
  const toggle = useToggleChore();
  const done = !!i.log;
  const late = !done && i.state === 'late';
  const by = done ? store.row('Members', i.log.done_by) : null;
  const min = c.est_min ? c.est_min + ' min' : '';
  const meta = done ? ['Done' + (by && by.id !== i.who ? ' by ' + by.name : ''), '+' + i.log.points + (Number(i.log.points) === 1 ? ' pt' : ' pts')]
    : props.brief ? [C.dueText(c, props.today), min || c.room] : [i.state === 'today' ? '' : C.dueText(c, props.today), c.room, C.ruleText(c), min];
  const who = i.who ? store.row('Members', i.who) : null;
  return html`<div class=${'chore' + (done ? ' chore-done' : late ? ' chore-late' : '')}>
    <button class="chore-main" aria-pressed=${done ? 'true' : 'false'} aria-label=${c.title + (done ? ', done. Tap to undo' : ', mark done')} onClick=${() => toggle(i)}>
      <span class="chore-ring">${done ? html`<${Icon} name="check" size="60%" stroke="3" />` : null}</span>
      <span class="chore-text"><span class="chore-title">${c.title}</span><span class="chore-meta">${meta.filter(Boolean).join(' · ')}</span></span>
    </button>
    ${props.brief ? null : html`
      ${props.showWho ? html`<${WhoChip} member=${who} rotates=${c.assign_mode === 'rotate'} small=${app.mode !== 'hub'} />` : null}
      <button class="more-btn" aria-label=${'More about ' + c.title} onClick=${() => app.openSheet({ type: 'chore', id: c.id })}><${Icon} name="more" stroke="3.4" /></button>`}
  </div>`;
}

function WhoChip(props) {
  const m = props.member;
  if (props.small) return m ? html`<${Avatar} member=${m} size="2.8rem" /><span class="visually-hidden">${m.name}</span>` : null;
  return html`<span class="tag" style=${m ? 'background:' + (m.chip_color || 'var(--sunken)') + ';color:#1F2321' : ''}>
    ${props.rotates ? html`<${Icon} name="refresh" size="2.2rem" label="Takes turns" />` : null}${m ? m.name : 'Anyone'}</span>`;
}

/* ---------- The board ---------- */

function Board() {
  const app = useApp();
  const hub = app.mode === 'hub';
  const now = useNow();
  const today = ymd(now);
  const [mine, setMine] = useState(!hub);
  const me = app.memberId;
  // "Mine" includes what nobody in particular has to do.
  const list = C.board(today, AHEAD).filter((i) => !mine || !i.who || i.who === me || (i.log && i.log.done_by === me));
  const any = C.activeChores().length > 0;
  const group = (id) => list.filter((i) => i.state === id);
  const groups = [
    { id: 'late', name: 'Overdue', note: 'No stress, just a nudge', items: group('late') },
    { id: 'today', name: 'Today', note: hub ? longDate(now).split(',')[0] : '', items: group('today') },
    { id: 'season', name: 'This season', note: 'Any time before the date', items: group('season') },
    { id: 'soon', name: 'Coming up', note: 'Next 3 weeks', items: group('soon') }
  ];
  const quiet = !groups[0].items.length && !groups[1].items.length;
  return html`
    <${HouseTabs} on="chores" />
    <div class="title-row">
      <h1 class="h1">Chores</h1>
      <div class="row">
        <a class="btn btn-small" href="#/chores/library">All chores</a>
        <button class="btn btn-small btn-ink" onClick=${() => app.openSheet({ type: 'chore-form' })}><${Icon} name="plus" size="var(--icon-s)" />New</button>
      </div>
    </div>
    <${Scores} today=${today} />
    ${hub ? null : html`<div class="seg" role="tablist" aria-label="Whose chores">
      ${[[true, 'Mine'], [false, 'Everyone']].map((o) => html`<button role="tab" aria-selected=${mine === o[0] ? 'true' : 'false'} onClick=${() => setMine(o[0])}>${o[1]}</button>`)}
    </div>`}
    ${!any ? html`<div class="empty">
        <span class="empty-icon"><${Icon} name="chores" size="calc(var(--icon) * 1.5)" /></span>
        <h2 class="h2">No chores yet</h2><p class="muted">Add the first one and it shows up here and on Home when it's due.</p>
        <button class="btn btn-accent" onClick=${() => app.openSheet({ type: 'chore-form' })}><${Icon} name="plus" />Add a chore</button></div>`
      : quiet ? html`<div class="empty">
        <span class="empty-icon"><${Icon} name="sparkle" size="calc(var(--icon) * 1.5)" /></span>
        <h2 class="h2">Nothing due today</h2><p class="muted">Enjoy it.</p></div>` : null}
    ${groups.filter((g) => g.items.length).map((g) => html`<section class="stack" key=${g.id} aria-labelledby=${'g-' + g.id}>
      <div class="group-head"><h2 class=${'h2' + (g.id === 'late' ? ' ink-late' : '')} id=${'g-' + g.id}>${g.name}</h2><span class="small muted">${g.note}</span></div>
      ${g.items.map((i) => html`<${ChoreRow} key=${i.key} item=${i} today=${today} showWho=${hub || !mine} />`)}
    </section>`)}
    <div class="fab-space"></div>`;
}

function Scores(props) {
  const pts = C.weekPoints(props.today);
  const goal = C.weekGoal();
  const people = members();
  if (!people.length) return null;
  return html`<section class="grid-2" aria-label="Points this week">
    ${people.map((m) => {
      const n = pts.by[m.id] || 0;
      const s = C.streak(m.id, props.today);
      return html`<div class="card score" key=${m.id}>
        <div class="row wrap"><${Avatar} member=${m} /><span class="score-name">${m.name}</span>
          ${s > 1 ? html`<span class="streak"><${Icon} name="flame" size="var(--icon-s)" />${s}-day streak</span>` : null}</div>
        <div class="score-n"><b class="num">${n}</b><span class="small muted">of ${goal} points this week</span></div>
        <${Bar} value=${n} max=${goal} color=${m.color} />
      </div>`;
    })}
  </section>`;
}

/** A plain progress bar. The number is always written next to it. */
export function Bar(props) {
  const pct = props.max > 0 ? Math.min(100, Math.round(props.value / props.max * 100)) : 0;
  return html`<span class="bar" aria-hidden="true"><span style=${'width:' + pct + '%;background:' + (props.color || 'var(--green-fill)')}></span></span>`;
}

/* ---------- Every chore, to prune ---------- */

function Library() {
  const app = useApp();
  const list = C.live().chores.slice().sort((a, b) => String(a.title).localeCompare(b.title));
  const rooms = roomNames().filter((r) => list.some((c) => c.room === r));
  const other = list.filter((c) => rooms.indexOf(c.room) === -1);
  const groups = rooms.map((r) => ({ name: r, items: list.filter((c) => c.room === r) }));
  if (other.length) groups.push({ name: 'Anywhere', items: other });
  const goal = C.weekGoal();
  const flip = (c) => {
    const on = c.active === false;
    store.save('Chores', { id: c.id, active: on }, app.memberId);
    app.toast(c.title + (on ? ' is back on' : ' is paused'));
  };
  return html`
    <a class="btn btn-quiet back" href="#/chores"><${Icon} name="back" size="var(--icon-s)" />Chores</a>
    <div class="title-row"><h1 class="h1">All chores</h1>
      <button class="btn btn-small btn-ink" onClick=${() => app.openSheet({ type: 'chore-form' })}><${Icon} name="plus" size="var(--icon-s)" />New</button></div>
    <p class="muted">Turn off anything you don't do. It keeps its history and you can turn it back on.</p>
    <div class="card points-goal"><span class="spacer"><b>Points goal</b><br /><span class="small muted">For each of you, every week</span></span>
      <${Stepper} label="Points goal" value=${goal} text=${String(goal)} onChange=${(d) => store.saveSetting('points_goal_week', Math.max(5, goal + d * 5), app.memberId)} /></div>
    ${groups.map((g) => html`<section class="card" key=${g.name}>
      <h2 class="h3">${g.name}</h2>
      <div>${g.items.map((c) => html`<div class="list-row" key=${c.id}>
        <button class="plain-row" style=${c.active === false ? 'color:var(--muted)' : ''} onClick=${() => app.openSheet({ type: 'chore-form', id: c.id })} aria-label=${'Edit ' + c.title}>
          <span style="font-weight:600">${c.title}</span><span class="small muted">${[C.ruleText(c), whoText(c)].join(' · ')}</span></button>
        <button class="switch-only" role="switch" aria-checked=${c.active === false ? 'false' : 'true'} aria-label=${c.title} onClick=${() => flip(c)}><span class="switch"></span></button>
      </div>`)}</div>
    </section>`)}
    <div class="fab-space"></div>`;
}

/** Minus, a value, plus. `onChange` gets -1 or 1. */
export function Stepper(props) {
  return html`<span class="stepper" role="group" aria-label=${props.label}>
    <button type="button" class="icon-btn" aria-label=${'Less: ' + props.label} disabled=${props.atMin} onClick=${() => props.onChange(-1)}><${Icon} name="minus" /></button>
    <span class="stepper-n num" aria-live="polite">${props.text}</span>
    <button type="button" class="icon-btn" aria-label=${'More: ' + props.label} disabled=${props.atMax} onClick=${() => props.onChange(1)}><${Icon} name="plus" /></button>
  </span>`;
}

export function roomNames() {
  return store.rows('Rooms').slice().sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0)).map((r) => r.name);
}

function whoText(c) {
  const m = store.row('Members', c.next_assignee);
  if (c.assign_mode === 'rotate') return m ? 'Taking turns, ' + m.name + ' next' : 'Taking turns';
  return c.assign_mode === 'fixed' && m ? m.name : 'Anyone';
}

/* ---------- Sheets ---------- */

/** One chore: details, who did it, skip, and its history. */
export function ChoreSheet(props) {
  const app = useApp();
  const today = ymd(useNow());
  const c = C.chore(props.id);
  if (!c) return null;
  const pts = C.pointsFor(c);
  const history = C.historyOf(c.id).slice(0, 5);
  const did = (m) => {
    const id = C.complete(c.id, m.id);
    app.toast('+' + pts + (pts === 1 ? ' point' : ' points') + ' for ' + m.name, 'Undo', () => C.undo(id, app.memberId));
    props.onClose();
  };
  const skip = () => {
    const id = C.complete(c.id, app.memberId, true);
    const next = C.chore(c.id).next_due;
    app.toast('Skipped.' + (next ? ' Next: ' + C.dayText(next, today) : ''), 'Undo', () => C.undo(id, app.memberId));
    props.onClose();
  };
  const facts = [['How often', C.ruleText(c)], ['Next', c.next_due ? C.dueText(c, today) || 'Today' : 'Finished'], ['Who', whoText(c)], ['Room', c.room], ['Worth', pts + (pts === 1 ? ' point' : ' points') + (c.est_min ? ', about ' + c.est_min + ' min' : '')]];
  return html`<${Sheet} title=${c.title} onClose=${props.onClose}>
    <div class="card">${facts.filter((f) => f[1]).map((f) => html`<div class="kv"><span class="muted">${f[0]}</span><span>${f[1]}</span></div>`)}
      ${c.notes ? html`<p class="ev-notes">${c.notes}</p>` : null}</div>
    ${c.next_due ? html`<div class="stack"><h3 class="eyebrow">Who did it?</h3>
      <div class="row wrap">${members().map((m) => html`<button class="btn spacer" key=${m.id} onClick=${() => did(m)}><${Avatar} member=${m} size="calc(var(--avatar) * 0.8)" />${m.name}</button>`)}</div></div>` : null}
    <div class="row wrap">
      ${c.next_due && c.rule !== 'once' ? html`<button class="btn spacer" onClick=${skip}>Skip this time</button>` : null}
      <button class="btn btn-ink spacer" onClick=${() => app.openSheet({ type: 'chore-form', id: c.id })}><${Icon} name="edit" />Edit</button>
    </div>
    ${history.length ? html`<div class="stack"><h3 class="eyebrow">Last few times</h3>
      ${history.map((l) => { const m = store.row('Members', l.done_by); return html`<div class="kv" key=${l.id}><span>${shortDate(new Date(l.done_at))}</span><span class="muted">${l.skipped ? 'Skipped' : (m ? m.name : 'Done') + ' · +' + (l.points || 0)}</span></div>`; })}</div>` : null}
  <//>`;
}

const RULES = [['daily', 'Every day'], ['weekly', 'On certain days of the week'], ['every_n_days', 'So many days after it was last done'], ['monthly', 'Once a month'], ['seasonal', 'Once a year, in a season'], ['once', 'Just once']];
const CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n) => String(n).padStart(2, '0');

function startFields(c, today) {
  const f = { title: '', room: '', rule: 'weekly', days: [CODES[new Date(today + 'T12:00').getDay()]], n: '14', dom: String(Number(today.slice(8))), from: today, to: today, date: today, first: today, who: 'anyone', est: 10, notes: '', active: true };
  if (!c) return f;
  const v = String(c.rule_value || '');
  const year = today.slice(0, 4);
  Object.assign(f, { title: c.title, room: c.room || '', rule: c.rule || 'daily', est: Number(c.est_min) || 0, notes: c.notes || '', active: c.active !== false,
    who: c.assign_mode === 'fixed' && c.next_assignee ? c.next_assignee : c.assign_mode === 'rotate' ? 'rotate' : 'anyone' });
  if (c.rule === 'weekly') f.days = C.weekdaysOf(v).map((i) => CODES[i]);
  if (c.rule === 'every_n_days') f.n = v || '1';
  if (c.rule === 'monthly') f.dom = v || '1';
  if (c.rule === 'once' && /^\d{4}-/.test(v)) f.date = v;
  const s = c.rule === 'seasonal' && C.seasonOf(v);
  if (s) { f.from = year + '-' + pad(s.sm) + '-' + pad(s.sd); f.to = year + '-' + pad(s.em) + '-' + pad(s.ed); }
  return f;
}

function ruleValue(f) {
  if (f.rule === 'weekly') return CODES.filter((d) => f.days.indexOf(d) !== -1).join(', ');
  if (f.rule === 'every_n_days') return String(parseInt(f.n, 10));
  if (f.rule === 'monthly') return String(parseInt(f.dom, 10));
  if (f.rule === 'seasonal') return f.from.slice(5) + '..' + f.to.slice(5);
  return f.rule === 'once' ? f.date : '';
}

export function ChoreForm(props) {
  const app = useApp();
  const today = ymd(new Date());
  const was = props.id ? C.chore(props.id) : null;
  const [f, setF] = useState(() => startFields(was, today));
  const [asking, setAsking] = useState(false);
  const set = (fields) => setF((cur) => Object.assign({}, cur, fields));
  const people = members();
  const n = parseInt(f.rule === 'monthly' ? f.dom : f.n, 10);
  const bad = !f.title.trim() || (f.rule === 'weekly' && !f.days.length) || (f.rule === 'every_n_days' && !(n > 0 && n < 1000)) || (f.rule === 'monthly' && !(n >= 1 && n <= 31)) ||
    (f.rule === 'seasonal' && (!f.from || !f.to)) || (f.rule === 'once' && !f.date);
  const submit = (e) => {
    e.preventDefault();
    if (bad) return;
    const fields = { title: f.title.trim(), room: f.room, rule: f.rule, rule_value: ruleValue(f), est_min: Number(f.est) || 0, notes: f.notes.trim(), active: f.active,
      assign_mode: f.who === 'anyone' || f.who === 'rotate' ? f.who : 'fixed', assignees: f.who === 'anyone' ? '' : f.who === 'rotate' ? people.map((m) => m.id).join(', ') : f.who };
    if (!was && f.rule === 'every_n_days' && f.first) fields.next_due = f.first;
    C.saveChore(fields, was, app.memberId);
    app.toast(was ? 'Chore updated' : fields.title + ' added');
    props.onClose();
  };
  const remove = () => {
    store.remove('Chores', was.id, app.memberId);
    app.toast(was.title + ' deleted', 'Undo', () => store.save('Chores', { id: was.id, deleted: false }, app.memberId));
    props.onClose();
  };
  const pill = (on, label, run) => html`<button type="button" key=${label} role="radio" class="chip" aria-checked=${on ? 'true' : 'false'} aria-pressed=${on ? 'true' : 'false'} onClick=${run}>${label}</button>`;
  return html`<${Sheet} title=${was ? 'Edit chore' : 'Add a chore'} onClose=${props.onClose}>
    <form class="stack" style="gap:var(--gap)" onSubmit=${submit}>
      <div class="field"><label for="c-title">What</label>
        <input id="c-title" class="input" value=${f.title} maxlength="120" onInput=${(e) => set({ title: e.target.value })} placeholder="Water the plants" autocomplete="off" required /></div>
      <div class="field"><label for="c-rule">How often</label>
        <select id="c-rule" class="input" value=${f.rule} onChange=${(e) => set({ rule: e.target.value })}>${RULES.map((r) => html`<option value=${r[0]} selected=${f.rule === r[0]}>${r[1]}</option>`)}</select></div>
      ${f.rule === 'weekly' ? html`<div class="day-picks" role="group" aria-label="Days">${CODES.map((d, i) => html`<button type="button" key=${d} class="day-pick" aria-label=${DAY[i]} aria-pressed=${f.days.indexOf(d) !== -1 ? 'true' : 'false'}
        onClick=${() => setF((cur) => Object.assign({}, cur, { days: cur.days.indexOf(d) === -1 ? cur.days.concat(d) : cur.days.filter((x) => x !== d) }))}>${app.mode === 'hub' ? DAY[i].slice(0, 3) : DAY[i].charAt(0)}</button>`)}</div>` : null}
      ${f.rule === 'every_n_days' ? html`<div class="when">
        <div class="field"><label for="c-n">Days between</label><input id="c-n" class="input" type="number" inputmode="numeric" min="1" max="999" value=${f.n} onInput=${(e) => set({ n: e.target.value })} /></div>
        ${was ? null : html`<div class="field"><label for="c-first">First due</label><input id="c-first" class="input" type="date" value=${f.first} onInput=${(e) => set({ first: e.target.value })} /></div>`}</div>` : null}
      ${f.rule === 'monthly' ? html`<div class="field"><label for="c-dom">Day of the month</label><input id="c-dom" class="input" type="number" inputmode="numeric" min="1" max="31" value=${f.dom} onInput=${(e) => set({ dom: e.target.value })} /></div>` : null}
      ${f.rule === 'seasonal' ? html`<div class="when">
        <div class="field"><label for="c-from">From</label><input id="c-from" class="input" type="date" value=${f.from} onInput=${(e) => set({ from: e.target.value })} /></div>
        <div class="field"><label for="c-to">Until</label><input id="c-to" class="input" type="date" value=${f.to} onInput=${(e) => set({ to: e.target.value })} /></div></div>
        <span class="small muted">The year doesn't matter; it comes back every year.</span>` : null}
      ${f.rule === 'once' ? html`<div class="field"><label for="c-date">Due</label><input id="c-date" class="input" type="date" value=${f.date} onInput=${(e) => set({ date: e.target.value })} /></div>` : null}
      <div class="field"><label>Who</label><div class="chips" role="radiogroup" aria-label="Who">
        ${pill(f.who === 'anyone', 'Anyone', () => set({ who: 'anyone' }))}
        ${people.map((m) => pill(f.who === m.id, m.name, () => set({ who: m.id })))}
        ${people.length > 1 ? pill(f.who === 'rotate', 'Take turns', () => set({ who: 'rotate' })) : null}</div></div>
      <div class="when">
        <div class="field"><label for="c-room">Room</label><select id="c-room" class="input" value=${f.room} onChange=${(e) => set({ room: e.target.value })}>
          <option value="" selected=${!f.room}>None</option>${roomNames().concat(f.room && roomNames().indexOf(f.room) === -1 ? [f.room] : []).map((r) => html`<option value=${r} selected=${f.room === r}>${r}</option>`)}</select></div>
        <div class="field"><label for="c-min">Minutes</label><input id="c-min" class="input" type="number" inputmode="numeric" min="0" max="600" value=${f.est} onInput=${(e) => set({ est: e.target.value })} /></div>
      </div>
      <span class="small muted">Worth ${C.pointsFor({ points: was ? was.points : '', est_min: f.est })} ${C.pointsFor({ points: was ? was.points : '', est_min: f.est }) === 1 ? 'point' : 'points'}. Longer chores earn more.</span>
      <div class="field"><label for="c-notes">Notes (optional)</label><textarea id="c-notes" class="input area" rows="2" maxlength="1000" value=${f.notes} onInput=${(e) => set({ notes: e.target.value })}></textarea></div>
      <button type="submit" class="btn btn-accent btn-block" disabled=${bad}>${was ? 'Save changes' : 'Add chore'}</button>
      ${!was ? null : asking ? html`<div class="stack"><span style="font-weight:700">Delete this chore for good? To stop it for a while, turn it off under All chores.</span>
          <button type="button" class="btn btn-block btn-danger" onClick=${remove}>Delete it</button><button type="button" class="btn btn-block" onClick=${() => setAsking(false)}>Keep it</button></div>`
        : html`<button type="button" class="btn btn-quiet btn-block" onClick=${() => setAsking(true)}><${Icon} name="trash" />Delete chore</button>`}
    </form>
  <//>`;
}
