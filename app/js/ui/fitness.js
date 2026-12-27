// Fitness: each person's week, their progress on an exercise, and logging a workout.
import { html, useState, useRef } from '../vendor.js';
import * as store from '../store.js';
import * as F from '../fitness.js';
import { addDays } from '../meals.js';
import { useApp, useNow, ymd, members } from './hooks.js';
import { Icon } from './icons.js';
import { Avatar } from './bits.js';
import { Sheet } from './sheets.js';
import { Bar, Stepper } from './chores.js';
import { WeekBars, LineChart } from './charts.js';

let viewing = ''; // whose page was open last, so logging a workout comes back to it

export function FitnessScreen(props) {
  const parts = props.route.split('/');
  if (parts[1] === 'log') return html`<${LogWorkout} id=${parts[2] || ''} />`;
  return html`<${Overview} />`;
}

export function isLogRoute(route) { return route.indexOf('fitness/log') === 0; }

function Overview() {
  const app = useApp();
  const today = ymd(useNow());
  const people = members();
  const [who, setWhoState] = useState(people.some((m) => m.id === viewing) ? viewing : app.memberId);
  const setWho = (id) => { viewing = id; setWhoState(id); };
  const m = people.find((p) => p.id === who) || app.member;
  if (!m) return html`<h1 class="h1">Fitness</h1><div class="empty"><p class="muted">Add people in the Members tab of the Sheet first.</p></div>`;
  const list = F.workoutsOf(m.id);
  const w = F.week(m.id, today);
  const g = F.goals(m.id);
  const streak = F.weekStreak(m.id, today);
  return html`
    <div class="title-row"><h1 class="h1">Fitness</h1>
      <a class="btn btn-ink btn-small" href="#/fitness/log" onClick=${() => { viewing = m.id; }}><${Icon} name="plus" size="var(--icon-s)" />Log a workout</a></div>
    ${people.length > 1 ? html`<div class="seg" role="tablist" aria-label="Whose workouts">${people.map((p) => html`<button role="tab" key=${p.id} aria-selected=${p.id === m.id ? 'true' : 'false'} onClick=${() => setWho(p.id)}>${p.name}</button>`)}</div>` : null}
    <section class="stats" aria-label="This week">
      <${Stat} name="Workouts" value=${w.workouts} goal=${g.workouts} />
      <${Stat} name="Minutes" value=${w.minutes} goal=${g.minutes} />
      <div class="card stat"><span class="small muted">Streak</span><b class="num">${streak}</b><span class="small muted">${streak === 1 ? 'week' : 'weeks'}${g.workouts || g.minutes ? ' on goal' : ' in a row'}</span></div>
    </section>
    <section class="card"><div class="card-head"><h2 class="h3">Active minutes this week</h2>
        <button class="link-btn small" onClick=${() => app.openSheet({ type: 'fitness-goals', member: m.id })}>${g.workouts || g.minutes ? 'Change goals' : 'Set a goal'}</button></div>
      <${WeekBars} days=${w.days} today=${today} /></section>
    ${list.length ? html`<${ProgressCard} key=${m.id} member=${m} today=${today} />
      <section class="card"><h2 class="h3">Recent</h2><div>${list.slice(0, 8).map((x) => html`<a class="list-row plain-link" key=${x.id} href=${'#/fitness/log/' + x.id}>
        <span class="wo-day">${F.sinceText(x.date, today)}</span><span class="stack spacer" style="gap:0.2rem;min-width:0"><span style="font-weight:600">${x.title || 'Workout'}</span><span class="small muted">${F.workoutText(x)}</span></span>
        <${Icon} name="chevronRight" size="var(--icon-s)" /></a>`)}</div></section>`
      : html`<div class="empty"><span class="empty-icon"><${Icon} name="fitness" size="calc(var(--icon) * 1.5)" /></span><h2 class="h2">No workouts yet</h2>
        <p class="muted">Log one and it fills itself in next time.</p></div>`}
    <div class="fab-space"></div>`;
}

function Stat(props) {
  return html`<div class="card stat"><span class="small muted">${props.name}</span><b class="num">${props.value}</b>
    ${props.goal ? html`<${Bar} value=${props.value} max=${props.goal} /><span class="small muted num">of ${props.goal}</span>` : html`<span class="small muted">this week</span>`}</div>`;
}

const RANGES = [[56, '8 weeks'], [182, '6 months'], [0, 'All']];

function ProgressCard(props) {
  const done = F.exercisesDone(props.member.id);
  const [pick, setPick] = useState(done[0] ? done[0].id : '');
  const [metricId, setMetric] = useState('');
  const [range, setRange] = useState(56);
  const [table, setTable] = useState(false);
  const e = done.find((x) => x.id === pick) || done[0];
  if (!e) return null;
  const metrics = F.metricsOf(e);
  const m = metrics.find((x) => x.id === metricId) || metrics[0];
  const points = F.series(props.member.id, e.id, m, range ? addDays(props.today, -range) : '');
  const time = m.id === 'pace' || (e.measure === 'time_only' && !F.isTimed(e));
  const first = points[0];
  const last = points[points.length - 1];
  const diff = first ? last.value - first.value : 0;
  const size = m.id === 'pace' ? F.clock(Math.abs(diff)) : m.text(Math.abs(diff));
  const change = points.length < 2 ? '' : m.text(first.value) === m.text(last.value) ? 'Holding steady'
    : m.lower ? size + (diff < 0 ? ' faster' : ' slower') : (diff > 0 ? '+' : '−') + size;
  const better = m.lower ? diff < 0 : diff > 0;
  return html`<section class="card" aria-labelledby="prog-h">
    <div class="card-head"><h2 class="h3" id="prog-h">Progress</h2>${points.length > 1 ? html`<button class="link-btn small" onClick=${() => setTable(!table)}>${table ? 'Show chart' : 'Show as a list'}</button>` : null}</div>
    <div class="when">
      <select class="input" aria-label="Exercise" value=${e.id} onChange=${(ev) => { setPick(ev.target.value); setMetric(''); }}>${done.map((x) => html`<option value=${x.id} selected=${x.id === e.id}>${x.name}</option>`)}</select>
      <select class="input" aria-label="Time range" value=${String(range)} onChange=${(ev) => setRange(Number(ev.target.value))}>${RANGES.map((r) => html`<option value=${String(r[0])} selected=${r[0] === range}>${r[1]}</option>`)}</select>
    </div>
    ${metrics.length > 1 ? html`<div class="seg" role="tablist" aria-label="What to show">${metrics.map((x) => html`<button role="tab" key=${x.id} aria-selected=${x.id === m.id ? 'true' : 'false'} onClick=${() => setMetric(x.id)}>${x.name}</button>`)}</div>` : null}
    ${!points.length ? html`<p class="muted" style="padding:1.2rem 0">Nothing logged in this range. Try a longer one.</p>` : html`
      <div class="prog-now"><b class="num">${m.text(last.value)}</b>${change ? html`<span class=${'num ' + (better ? 'ink-good' : 'muted')} style="font-weight:700">${change}</span>` : html`<span class="muted">Log it again to see progress</span>`}</div>
      ${table ? html`<div>${points.slice().reverse().map((p) => html`<div class="list-row kv" key=${p.date}><span>${F.sinceText(p.date, props.today)}</span><span class="num">${m.text(p.value)}</span></div>`)}</div>`
        : html`<${LineChart} key=${e.id + m.id + range} points=${points} text=${m.text} time=${time} axis=${(v) => (time ? F.clock(v) : F.isTimed(e) ? String(Math.round(v / 6) / 10) : v.toLocaleString('en-US'))} label=${e.name + ', ' + m.name.toLowerCase()} />`}
      ${m.note || m.lower ? html`<p class="small muted">${m.note || 'Lower is faster.'}</p>` : null}`}
  </section>`;
}

export function GoalsSheet(props) {
  const app = useApp();
  const m = store.row('Members', props.member);
  const g = F.goals(props.member);
  if (!m) return null;
  const set = (key, v) => store.save('Members', { id: m.id, [key]: v || '' }, app.memberId);
  return html`<${Sheet} title=${'Weekly goals for ' + m.name} onClose=${props.onClose}>
    <div class="card">
      <div class="goal-row"><b class="spacer">Workouts</b><${Stepper} label="Workouts a week" text=${g.workouts || 'None'} atMin=${!g.workouts} atMax=${g.workouts >= 14} onChange=${(d) => set('goal_workouts_week', g.workouts + d)} /></div>
      <div class="goal-row"><b class="spacer">Minutes</b><${Stepper} label="Minutes a week" text=${g.minutes || 'None'} atMin=${!g.minutes} atMax=${g.minutes >= 1200} onChange=${(d) => set('goal_minutes_week', Math.max(0, g.minutes + d * 15))} /></div>
    </div>
    <p class="muted">Goals are optional. Take both down to None to turn them off.</p>
    <button class="btn btn-accent btn-block" onClick=${props.onClose}>Done</button>
  <//>`;
}

/* ---------- Logging ---------- */

const TYPES = [['strength', 'Strength'], ['cardio', 'Cardio'], ['freeform', 'Something else']];
const HOLD = { reps: 0, weight: 0, distance: 0, duration_sec: 0 };
const tidy = (v) => Math.max(0, Math.round(v * 100) / 100);

function LogWorkout(props) {
  const app = useApp();
  const today = ymd(new Date());
  const was = props.id ? store.row('Workouts', props.id) : null;
  const people = members();
  const [who, setWho] = useState(was ? was.member_id : people.some((m) => m.id === viewing) ? viewing : app.memberId);
  const fromWorkout = (w) => ({ from: w.id, type: w.type || 'freeform', title: w.title || '', minutes: Number(w.duration_min) || 0, entries: F.entriesOf(w.id), date: today, notes: '' });
  const [f, setF] = useState(() => (was ? Object.assign(fromWorkout(was), { date: was.date, notes: was.notes || '' }) : null));
  const [asking, setAsking] = useState(false);
  const formRef = useRef(null);
  const set = (fields) => setF((cur) => Object.assign({}, cur, fields));

  if (props.id && (!was || was.deleted)) return html`<div class="empty"><h1 class="h2">That workout is gone</h1><a class="btn btn-ink" href="#/fitness">Back to Fitness</a></div>`;

  const start = (next) => {
    setF(next);
    setTimeout(() => { if (formRef.current) formRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 30);
  };
  const setEntries = (fn) => setF((cur) => {
    const entries = fn(cur.entries);
    const next = Object.assign({}, cur, { entries: entries });
    // For a run or a ride, the workout is as long as the activity.
    if (cur.type === 'cardio') { const s = seconds(entries); if (s && s !== seconds(cur.entries)) next.minutes = Math.round(s / 60); }
    return next;
  });
  const kinds = was ? [] : F.recentKinds(who, app.mode === 'hub' ? 4 : 3);
  const ready = f && f.date && f.date <= today && (f.minutes > 0 || f.entries.length);
  const submit = (e) => {
    e.preventDefault();
    if (!ready) return;
    const best = F.newBests(who, f.entries, f.date, was ? was.id : '')[0];
    const title = f.title.trim() || (f.entries.length === 1 ? (F.exercise(f.entries[0].exercise_id) || {}).name : '') || (f.type === 'freeform' ? 'Workout' : TYPES.find((t) => t[0] === f.type)[1]);
    const id = F.saveWorkout({ member_id: who, date: f.date, type: f.type, title: title, duration_min: f.minutes || '', notes: f.notes.trim() }, f.entries, was, app.memberId);
    viewing = who;
    const n = F.week(who, today).workouts;
    app.toast(was ? 'Workout updated' : best ? 'New best! ' + best.name + ': ' + best.text : 'Workout saved. ' + n + ' this week', was ? null : 'Undo', () => F.removeWorkout(store.row('Workouts', id), app.memberId));
    location.hash = '#/fitness';
  };
  const remove = () => {
    const undo = F.removeWorkout(was, app.memberId);
    app.toast('Workout deleted', 'Undo', undo);
    location.hash = '#/fitness';
  };
  return html`
    <a class="btn btn-quiet back" href="#/fitness"><${Icon} name="back" size="var(--icon-s)" />Fitness</a>
    <h1 class="h1">${was ? 'Edit workout' : 'Log a workout'}</h1>
    ${was || people.length < 2 ? null : html`<div class="who-picks" role="radiogroup" aria-label="Who">${people.map((m) => html`<button class="choice" key=${m.id} role="radio" aria-checked=${m.id === who ? 'true' : 'false'} aria-pressed=${m.id === who ? 'true' : 'false'}
      onClick=${() => { if (m.id !== who) { setWho(m.id); setF(null); } }}><${Avatar} member=${m} />${m.name}</button>`)}</div>`}
    ${kinds.length ? html`<section class="stack"><h2 class="h3">Do one again</h2>
      <div class="again">${kinds.map((w) => html`<button class="choice again-tile" key=${w.id} aria-pressed=${f && f.from === w.id ? 'true' : 'false'} onClick=${() => start(fromWorkout(w))}>
        <span>${w.title || 'Workout'}</span><span class="small muted">${[F.sinceText(w.date, today), w.duration_min ? w.duration_min + ' min' : ''].filter(Boolean).join(' · ')}</span></button>`)}</div></section>` : null}
    ${was ? null : html`<section class="stack"><h2 class="h3">${kinds.length ? 'Or start fresh' : 'What did you do?'}</h2>
      <div class="chips" role="radiogroup" aria-label="Kind of workout">${TYPES.map((t) => html`<button class="chip" key=${t[0]} role="radio" aria-checked=${f && !f.from && f.type === t[0] ? 'true' : 'false'} aria-pressed=${f && !f.from && f.type === t[0] ? 'true' : 'false'}
        onClick=${() => start({ from: '', type: t[0], title: '', minutes: 30, entries: [], date: today, notes: '' })}>${t[1]}</button>`)}</div></section>`}
    ${!f ? null : html`<form class="stack" style="gap:var(--gap)" ref=${formRef} onSubmit=${submit}>
      ${f.from && !was ? html`<span class="small muted" style="font-weight:600">Filled in from last time. Change what's different.</span>`
        : html`<div class="field"><label for="w-title">Name</label><input id="w-title" class="input" value=${f.title} maxlength="80" onInput=${(e) => set({ title: e.target.value })} placeholder=${{ strength: 'Upper body', cardio: 'Morning run', freeform: 'Yoga' }[f.type]} autocomplete="off" /></div>`}
      ${f.entries.map((en, i) => html`<${Entry} key=${en.exercise_id} entry=${en} onChange=${(next) => setEntries((all) => (next ? all.map((x, k) => (k === i ? next : x)) : all.filter((x, k) => k !== i)))} />`)}
      ${f.type === 'freeform' && !f.entries.length ? null : html`<${AddExercise} type=${f.type} used=${f.entries.map((x) => x.exercise_id)} onPick=${(id) => setEntries((all) => all.concat([{ exercise_id: id, sets: F.lastSets(who, id) }]))} />`}
      <div class="card goal-row"><b class="spacer">How long</b><${Stepper} label="Minutes" text=${f.minutes + ' min'} atMin=${f.minutes <= 0} onChange=${(d) => setF((c) => Object.assign({}, c, { minutes: Math.max(0, (d > 0 ? Math.floor(c.minutes / 5) + 1 : Math.ceil(c.minutes / 5) - 1) * 5) }))} /></div>
      <div class="field"><label for="w-date">Day</label><input id="w-date" class="input" type="date" max=${today} value=${f.date} onInput=${(e) => set({ date: e.target.value })} /></div>
      <div class="field"><label for="w-notes">Notes (optional)</label><textarea id="w-notes" class="input area" rows="2" maxlength="1000" value=${f.notes} onInput=${(e) => set({ notes: e.target.value })}></textarea></div>
      <button type="submit" class="btn btn-accent btn-block" disabled=${!ready}>${was ? 'Save changes' : 'Save workout'}</button>
      ${!was ? null : asking ? html`<div class="row"><button type="button" class="btn spacer" onClick=${() => setAsking(false)}>Keep it</button><button type="button" class="btn btn-danger spacer" onClick=${remove}>Delete it</button></div>`
        : html`<button type="button" class="btn btn-quiet btn-block" onClick=${() => setAsking(true)}><${Icon} name="trash" />Delete workout</button>`}
    </form>`}
    <div class="fab-space"></div>`;
}

const seconds = (entries) => entries.reduce((n, e) => n + e.sets.reduce((k, s) => k + (s.duration_sec || 0), 0), 0);

/** One exercise: the number that usually changes up front, every set behind "Sets". */
function Entry(props) {
  const en = props.entry;
  const e = F.exercise(en.exercise_id);
  const [open, setOpen] = useState(false);
  if (!e) return null;
  const step = Number(e.step) || 1;
  const all = (field, by) => props.onChange(Object.assign({}, en, { sets: en.sets.map((s) => Object.assign({}, s, { [field]: tidy(s[field] + by) })) }));
  const one = (i, field, v) => props.onChange(Object.assign({}, en, { sets: en.sets.map((s, k) => (k === i ? Object.assign({}, s, { [field]: v }) : s)) }));
  const top = (field) => en.sets.reduce((m, s) => Math.max(m, s[field]), 0);
  const timed = F.isTimed(e);
  const stepper = (field, by, text, label) => html`<${Stepper} label=${e.name + ' ' + label} text=${text} atMin=${top(field) <= 0} onChange=${(d) => all(field, d * by)} />`;
  const cols = { weight_reps: ['weight', 'reps'], reps_only: ['reps'], distance_time: ['distance', 'duration_sec'], time_only: ['duration_sec'] }[e.measure] || ['reps'];
  const names = { weight: F.weightUnit(), reps: 'reps', distance: F.distanceUnit(), duration_sec: timed || e.measure === 'distance_time' ? 'min' : 'sec' };
  const inMin = names.duration_sec === 'min';
  const show = (field, s) => (field === 'duration_sec' && inMin ? tidy(s[field] / 60) : s[field]);
  const read = (field, v) => tidy((Number(v) || 0) * (field === 'duration_sec' && inMin ? 60 : 1));
  return html`<section class="card entry" aria-label=${e.name}>
    <div class="entry-head"><span class="stack spacer" style="gap:0.2rem;min-width:0"><b>${e.name}</b>
        <button type="button" class="entry-more small num" aria-expanded=${open ? 'true' : 'false'} aria-label=${F.schemeText(e, en.sets) + ', ' + (open ? 'hide' : 'change') + ' each set'} onClick=${() => setOpen(!open)}>${F.schemeText(e, en.sets) || 'Details'}<${Icon} name="chevronDown" size="var(--icon-s)" /></button></span>
      <div class="entry-steps">
        ${e.measure === 'weight_reps' ? stepper('weight', step, tidy(top('weight')) + ' ' + F.weightUnit(), 'weight') : null}
        ${e.measure === 'reps_only' ? stepper('reps', 1, top('reps') + ' reps', 'reps') : null}
        ${e.measure === 'distance_time' ? html`${stepper('distance', step, tidy(top('distance')) + ' ' + F.distanceUnit(), 'distance')}${stepper('duration_sec', 15, F.clock(top('duration_sec')), 'time')}` : null}
        ${e.measure === 'time_only' ? stepper('duration_sec', timed ? step * 60 : step, timed ? tidy(top('duration_sec') / 60) + ' min' : F.clock(top('duration_sec')), 'time') : null}
      </div></div>
    ${open ? html`<div class="stack">
      ${en.sets.map((s, i) => html`<div class="set-row" key=${i}><span class="small muted num">${i + 1}</span>
        ${cols.map((c) => html`<label class="set-field"><input class="input num" type="number" inputmode="decimal" min="0" step="any" value=${show(c, s)} aria-label=${'Set ' + (i + 1) + ' ' + names[c]} onChange=${(ev) => one(i, c, read(c, ev.target.value))} /><span class="small muted">${names[c]}</span></label>`)}
        <button type="button" class="more-btn" aria-label=${'Remove set ' + (i + 1)} disabled=${en.sets.length < 2} onClick=${() => props.onChange(Object.assign({}, en, { sets: en.sets.filter((x, k) => k !== i) }))}><${Icon} name="close" size="var(--icon-s)" /></button></div>`)}
      <div class="row wrap"><button type="button" class="btn btn-small spacer" onClick=${() => props.onChange(Object.assign({}, en, { sets: en.sets.concat([Object.assign({}, HOLD, en.sets[en.sets.length - 1])]) }))}><${Icon} name="plus" size="var(--icon-s)" />Add a set</button>
        <button type="button" class="btn btn-small btn-quiet spacer" onClick=${() => props.onChange(null)}>Remove ${e.name}</button></div>
    </div>` : null}
  </section>`;
}

const MEASURES = [['weight_reps', 'Weight and reps'], ['reps_only', 'Just reps'], ['distance_time', 'Distance and time'], ['time_only', 'Just time']];

function AddExercise(props) {
  const app = useApp();
  const [making, setMaking] = useState(false);
  const [name, setName] = useState('');
  const [measure, setMeasure] = useState(props.type === 'cardio' ? 'distance_time' : 'weight_reps');
  const free = F.exercises().filter((e) => props.used.indexOf(e.id) === -1);
  const groups = [['strength', 'Strength'], ['cardio', 'Cardio'], ['mobility', 'Mobility']];
  if (props.type === 'cardio') groups.unshift(groups.splice(1, 1)[0]);
  const make = async () => {
    const same = F.exercises().find((e) => e.name.toLowerCase() === name.trim().toLowerCase());
    const id = same ? same.id : store.idFor('Exercises');
    if (!same) {
      store.save('Exercises', { id: id, name: name.trim(), kind: props.type === 'strength' ? 'strength' : 'cardio', measure: measure, step: { weight_reps: 5, reps_only: 1, distance_time: 0.1, time_only: props.type === 'strength' ? 15 : 5 }[measure],
        progress_metric: { weight_reps: 'e1rm', reps_only: 'best_set', distance_time: 'distance', time_only: props.type === 'strength' ? 'best_set' : 'volume' }[measure], active: true }, app.memberId);
    }
    if (props.used.indexOf(id) === -1) props.onPick(id);
    setMaking(false);
    setName('');
  };
  if (making) {
    return html`<div class="card"><div class="field"><label for="x-name">New exercise</label><input id="x-name" class="input" value=${name} maxlength="60" onInput=${(e) => setName(e.target.value)} autocomplete="off" /></div>
      <div class="field"><label for="x-m">What to keep track of</label><select id="x-m" class="input" value=${measure} onChange=${(e) => setMeasure(e.target.value)}>${MEASURES.map((m) => html`<option value=${m[0]} selected=${m[0] === measure}>${m[1]}</option>`)}</select></div>
      <div class="row"><button type="button" class="btn spacer" onClick=${() => setMaking(false)}>Cancel</button><button type="button" class="btn btn-ink spacer" disabled=${!name.trim()} onClick=${make}>Add it</button></div></div>`;
  }
  return html`<select class="input add-select" aria-label="Add an exercise" value="" onChange=${(e) => { const v = e.target.value; e.target.value = ''; if (v === 'new') setMaking(true); else if (v) props.onPick(v); }}>
    <option value="">Add an exercise…</option>
    ${groups.map((g) => { const list = free.filter((e) => e.kind === g[0]); return list.length ? html`<optgroup label=${g[1]}>${list.map((e) => html`<option value=${e.id}>${e.name}</option>`)}</optgroup>` : null; })}
    <option value="new">Something not on this list…</option></select>`;
}
