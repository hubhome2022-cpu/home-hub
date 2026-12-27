// The rules behind Fitness: repeating a workout, weekly totals, streaks and progress.
import * as store from './store.js';
import { ymdOf, dateOf, addDays } from './meals.js';
import { weekStart } from './chores.js';

const num = (v) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? 0 : Number(v));
const round = (v, places) => { const f = Math.pow(10, places || 0); return Math.round(v * f) / f; };

export const distanceUnit = () => (store.setting('units_distance', 'mi') === 'km' ? 'km' : 'mi');
export const weightUnit = () => (store.setting('units_weight', 'lb') === 'kg' ? 'kg' : 'lb');

/* ---------- Reading ---------- */

/** A person's workouts, newest first. */
export function workoutsOf(member) {
  return store.rows('Workouts').filter((w) => w.member_id === member && w.date)
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.created_at).localeCompare(String(a.created_at)));
}

let memo = null;
/** Every set, grouped by workout, in order. Worked out once per change to the data. */
function setsByWorkout() {
  const v = store.dataVersion();
  if (memo && memo.v === v) return memo.map;
  const map = new Map();
  store.rows('WorkoutSets').forEach((s) => {
    if (!map.has(s.workout_id)) map.set(s.workout_id, []);
    map.get(s.workout_id).push(s);
  });
  map.forEach((list) => list.sort((a, b) => num(a.set_no) - num(b.set_no)));
  memo = { v: v, map: map };
  return map;
}
export function setsOf(workoutId) { return setsByWorkout().get(workoutId) || []; }

export function exercises() {
  return store.rows('Exercises').filter((e) => e.active !== false).sort((a, b) => String(a.name).localeCompare(b.name));
}
export function exercise(id) { return store.row('Exercises', id); }

/** A workout's sets as the log form edits them: [{ exercise_id, sets: [{ reps, weight, distance, duration_sec }] }]. */
export function entriesOf(workoutId) {
  const out = [];
  setsOf(workoutId).forEach((s) => {
    let e = out.find((x) => x.exercise_id === s.exercise_id);
    if (!e) { e = { exercise_id: s.exercise_id, sets: [] }; out.push(e); }
    e.sets.push({ reps: num(s.reps), weight: num(s.weight), distance: num(s.distance), duration_sec: num(s.duration_sec) });
  });
  return out;
}

/** The latest of each kind of workout this person does, for "Repeat". */
export function recentKinds(member, max) {
  const seen = new Set();
  return workoutsOf(member).filter((w) => {
    const key = w.type + '|' + String(w.title || '').trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, max);
}

/** What a newly added exercise starts from: this person's last time, or an empty first set. */
export function lastSets(member, exerciseId) {
  const w = workoutsOf(member).find((x) => setsOf(x.id).some((s) => s.exercise_id === exerciseId));
  if (w) return entriesOf(w.id).find((e) => e.exercise_id === exerciseId).sets;
  const measure = (exercise(exerciseId) || {}).measure;
  const blank = { reps: 0, weight: 0, distance: 0, duration_sec: 0 };
  if (measure === 'distance_time') return [Object.assign({}, blank, { distance: 1, duration_sec: 600 })];
  if (measure === 'time_only') return [Object.assign({}, blank, { duration_sec: isTimed(exercise(exerciseId)) ? 1800 : 30 })];
  const one = Object.assign({}, blank, { reps: 8 });
  return [one, Object.assign({}, one), Object.assign({}, one)];
}

/** Timed in minutes (yoga, elliptical) rather than held for seconds (a plank). */
export function isTimed(e) { return !!e && e.measure === 'time_only' && e.kind !== 'strength'; }

/* ---------- Saving ---------- */

/**
 * Saves a workout and its sets; `was` is the workout being changed, if any.
 * Set rows are reused in order so an edit doesn't leave duplicates behind.
 */
export function saveWorkout(fields, entries, was, who) {
  const row = Object.assign({}, fields);
  const id = row.id = was ? was.id : store.idFor('Workouts');
  store.save('Workouts', row, who);
  const old = was ? setsOf(was.id) : [];
  let n = 0;
  entries.forEach((e) => {
    const m = (exercise(e.exercise_id) || {}).measure;
    e.sets.forEach((s) => {
      const set = { workout_id: id, exercise_id: e.exercise_id, set_no: n + 1,
        reps: m === 'weight_reps' || m === 'reps_only' ? s.reps : '', weight: m === 'weight_reps' ? s.weight : '',
        distance: m === 'distance_time' ? s.distance : '', duration_sec: m === 'distance_time' || m === 'time_only' ? s.duration_sec : '' };
      if (old[n]) set.id = old[n].id;
      store.save('WorkoutSets', set, who);
      n += 1;
    });
  });
  old.slice(n).forEach((s) => store.remove('WorkoutSets', s.id, who));
  return id;
}

export function removeWorkout(w, who) {
  const sets = setsOf(w.id);
  sets.forEach((s) => store.remove('WorkoutSets', s.id, who));
  store.remove('Workouts', w.id, who);
  return () => {
    store.save('Workouts', { id: w.id, deleted: false }, who);
    sets.forEach((s) => store.save('WorkoutSets', { id: s.id, deleted: false }, who));
  };
}

/* ---------- This week ---------- */

/** { workouts, minutes, days: [{ date, minutes }] } for the week holding `today`. */
export function week(member, today) {
  const from = weekStart(today);
  const to = addDays(from, 7);
  const list = workoutsOf(member).filter((w) => w.date >= from && w.date < to);
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const date = addDays(from, i);
    return { date: date, minutes: list.filter((w) => w.date === date).reduce((n, w) => n + num(w.duration_min), 0) };
  });
  return { workouts: list.length, minutes: days.reduce((n, d) => n + d.minutes, 0), days: days };
}

export function goals(member) {
  const m = store.row('Members', member) || {};
  return { workouts: num(m.goal_workouts_week), minutes: num(m.goal_minutes_week) };
}

/**
 * Weeks in a row that met the goal (or had a workout, with no goal set).
 * The current week adds to it once it's met but never breaks it.
 */
export function weekStreak(member, today) {
  const g = goals(member);
  const totals = new Map();
  workoutsOf(member).forEach((w) => {
    const k = weekStart(w.date);
    const t = totals.get(k) || { workouts: 0, minutes: 0 };
    t.workouts += 1;
    t.minutes += num(w.duration_min);
    totals.set(k, t);
  });
  const met = (k) => {
    const t = totals.get(k);
    return !!t && t.workouts >= Math.max(1, g.workouts) && t.minutes >= g.minutes;
  };
  let k = weekStart(today);
  let n = met(k) ? 1 : 0;
  for (k = addDays(k, -7); met(k); k = addDays(k, -7)) n += 1;
  return n;
}

/* ---------- Progress ---------- */

const e1rm = (s) => num(s.weight) * (num(s.reps) > 1 ? 1 + num(s.reps) / 30 : 1); // Epley
const best = (list, f) => list.reduce((m, s) => Math.max(m, f(s)), 0);
const sum = (list, f) => list.reduce((n, s) => n + f(s), 0);

/** The ways an exercise can be charted. `value` turns one day's sets into a number (0 = nothing to plot). */
export function metricsOf(e) {
  const w = ' ' + weightUnit();
  const mi = ' ' + distanceUnit();
  if (e.measure === 'weight_reps') {
    const max = { id: 'e1rm', name: 'Estimated max', value: (s) => best(s, e1rm), text: (v) => Math.round(v) + w, note: 'The most you could likely lift once, worked out from your best set.' };
    const heavy = { id: 'best_set', name: 'Heaviest set', value: (s) => best(s, (x) => (num(x.reps) ? num(x.weight) : 0)), text: (v) => round(v, 1) + w };
    const volume = { id: 'volume', name: 'Volume', value: (s) => sum(s, (x) => num(x.weight) * num(x.reps)), text: (v) => Math.round(v).toLocaleString('en-US') + w, note: 'Weight times reps, added up over every set.' };
    return e.progress_metric === 'best_set' ? [heavy, volume] : e.progress_metric === 'volume' ? [volume, heavy] : [max, volume];
  }
  if (e.measure === 'reps_only') return [
    { id: 'best_set', name: 'Best set', value: (s) => best(s, (x) => num(x.reps)), text: (v) => v + ' reps' },
    { id: 'volume', name: 'Total reps', value: (s) => sum(s, (x) => num(x.reps)), text: (v) => v + ' reps' }];
  if (e.measure === 'distance_time') {
    const pace = { id: 'pace', name: 'Pace', lower: true, value: (s) => { const d = sum(s, (x) => num(x.distance)); return d ? sum(s, (x) => num(x.duration_sec)) / d : 0; }, text: (v) => clock(v) + ' /' + distanceUnit() };
    const dist = { id: 'distance', name: 'Distance', value: (s) => sum(s, (x) => num(x.distance)), text: (v) => round(v, 2) + mi };
    return e.progress_metric === 'distance' ? [dist, pace] : [pace, dist];
  }
  const timed = isTimed(e);
  const say = (v) => (timed ? round(v / 60, 1) + ' min' : clock(v));
  const total = { id: 'volume', name: 'Total time', value: (s) => sum(s, (x) => num(x.duration_sec)), text: say };
  const longest = { id: 'best_set', name: 'Longest', value: (s) => best(s, (x) => num(x.duration_sec)), text: say };
  return e.progress_metric === 'volume' ? [total] : [longest, total];
}

/** One point per day this person did the exercise, oldest first: [{ date, value, sets }]. */
export function series(member, exerciseId, metric, since) {
  const byDay = new Map();
  workoutsOf(member).forEach((w) => {
    if (since && w.date < since) return;
    const sets = setsOf(w.id).filter((s) => s.exercise_id === exerciseId);
    if (sets.length) byDay.set(w.date, sets.concat(byDay.get(w.date) || []));
  });
  return Array.from(byDay.keys()).sort().map((d) => ({ date: d, value: metric.value(byDay.get(d)), sets: byDay.get(d) })).filter((p) => p.value > 0);
}

/** Exercises this person has done, the most-logged first. */
export function exercisesDone(member) {
  const counts = new Map();
  workoutsOf(member).forEach((w) => new Set(setsOf(w.id).map((s) => s.exercise_id)).forEach((id) => counts.set(id, (counts.get(id) || 0) + 1)));
  return Array.from(counts.keys()).map(exercise).filter(Boolean).sort((a, b) => counts.get(b.id) - counts.get(a.id) || String(a.name).localeCompare(b.name));
}

/** Exercises where this workout beat everything before it (needs an earlier time to beat). */
export function newBests(member, entries, date, exceptWorkout) {
  return entries.map((en) => {
    const e = exercise(en.exercise_id);
    if (!e) return null;
    const m = metricsOf(e)[0];
    const mine = m.value(en.sets);
    let before = 0;
    workoutsOf(member).forEach((w) => {
      if (w.id === exceptWorkout || w.date > date) return;
      const v = m.value(setsOf(w.id).filter((s) => s.exercise_id === e.id));
      if (v > 0) before = !before ? v : m.lower ? Math.min(before, v) : Math.max(before, v);
    });
    return mine > 0 && before && (m.lower ? mine < before : mine > before) ? { name: e.name, text: m.text(mine) } : null;
  }).filter(Boolean);
}

/* ---------- Words ---------- */

/** 1725 -> '28:45'; an hour or more gets hours too. */
export function clock(sec) {
  const s = Math.round(num(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0');
}

/** '3 sets × 5 reps', or '5, 5, 3 reps' when they differ. */
export function schemeText(e, sets) {
  const n = sets.length;
  const word = n === 1 ? ' set' : ' sets';
  if (e.measure === 'distance_time') { const d = sum(sets, (s) => num(s.distance)); return d ? clock(sum(sets, (s) => num(s.duration_sec)) / d) + ' /' + distanceUnit() : ''; }
  if (e.measure === 'time_only') return n === 1 ? '' : n + word;
  const same = sets.every((s) => num(s.reps) === num(sets[0].reps));
  if (e.measure === 'reps_only') return n + word;
  return same ? n + word + ' × ' + num(sets[0].reps) + ' reps' : sets.map((s) => num(s.reps)).join(', ') + ' reps';
}

/** 'Bench press 175 × 5', '3.1 mi in 28:45', 'Plank 1:00'. */
export function entryText(en) {
  const e = exercise(en.exercise_id);
  if (!e) return '';
  if (e.measure === 'distance_time') return round(sum(en.sets, (s) => num(s.distance)), 2) + ' ' + distanceUnit() + ' in ' + clock(sum(en.sets, (s) => num(s.duration_sec)));
  if (e.measure === 'time_only') return e.name + ' ' + (isTimed(e) ? round(sum(en.sets, (s) => num(s.duration_sec)) / 60, 1) + ' min' : clock(best(en.sets, (s) => num(s.duration_sec))));
  const top = en.sets.slice().sort((a, b) => num(b.weight) - num(a.weight) || num(b.reps) - num(a.reps))[0];
  return e.name + ' ' + (e.measure === 'weight_reps' ? round(num(top.weight), 1) + ' × ' : '') + num(top.reps) + (e.measure === 'reps_only' ? ' reps' : '');
}

export function workoutText(w) {
  const bits = entriesOf(w.id).slice(0, 3).map(entryText).filter(Boolean);
  if (num(w.duration_min)) bits.push(num(w.duration_min) + ' min');
  return bits.join(' · ') || (w.notes || '');
}

export function sinceText(date, today) {
  const n = Math.round((dateOf(today) - dateOf(date)) / 864e5);
  if (n === 0) return 'Today';
  if (n === 1) return 'Yesterday';
  const d = dateOf(date);
  if (n > 0 && n < 7) return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
  return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()] + ' ' + d.getDate();
}
