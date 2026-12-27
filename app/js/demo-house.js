// The demo household's chores, projects, workouts and devices. All of it is made up.
import { ymdOf, addDays } from './meals.js';
import { nextDue, baseDate, stepAssignee, pointsFor } from './chores.js';

const J = 'mem_jeremy';
const A = 'mem_allison';

export function seedHouse(put) {
  const today = ymdOf(new Date());
  const day = (n) => addDays(today, n);
  const at = (n, h, m) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, m || 0, 0, 0); return d.toISOString(); };
  const weekday = (n) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][new Date(day(n) + 'T12:00').getDay()];

  ['Kitchen', 'Living room', 'Bedroom', 'Bathrooms', 'Laundry', 'Basement', 'Garage', 'Utility', 'Yard', 'Deck', 'Whole house', 'Scout']
    .forEach((n, i) => put('Rooms', { id: 'rom_demo' + i, name: n, sort_order: i + 1 }));

  // title, room, rule, rule_value, minutes, mode, who, next due (days from today)
  [['Feed Scout breakfast', 'Scout', 'daily', '', 5, 'fixed', A, 0], ['Walk Scout', 'Scout', 'daily', '', 30, 'fixed', J, 0],
    ['Wipe kitchen counters', 'Kitchen', 'daily', '', 10, 'fixed', A, 0], ['Take out recycling', 'Garage', 'weekly', weekday(0), 5, 'fixed', J, 0],
    ['Clean bathroom sinks', 'Bathrooms', 'every_n_days', '4', 15, 'fixed', A, 0], ['Feed Scout dinner', 'Scout', 'daily', '', 5, 'anyone', '', 0],
    ['Change bed sheets', 'Bedroom', 'every_n_days', '14', 20, 'rotate', J + ', ' + A, 1], ['Vacuum the main floor', 'Living room', 'weekly', weekday(2), 25, 'rotate', A + ', ' + J, 2],
    ['Clean out the fridge', 'Kitchen', 'every_n_days', '14', 20, 'rotate', J + ', ' + A, 5], ['Test smoke and CO detectors', 'Whole house', 'monthly', String(Number(day(9).slice(8))), 10, 'fixed', J, 9],
    ['Trim Scout\'s nails', 'Scout', 'every_n_days', '21', 15, 'fixed', A, 13], ['Refill water softener salt', 'Utility', 'every_n_days', '45', 10, 'anyone', '', 18],
    ['Replace furnace filter', 'Utility', 'every_n_days', '90', 10, 'fixed', J, -2], ['Snowblower tune-up and fresh gas', 'Garage', 'seasonal', day(-15).slice(5) + '..' + day(25).slice(5), 30, 'fixed', J, -15]
  ].forEach((c, i) => put('Chores', { id: 'chr_demo' + i, title: c[0], room: c[1], rule: c[2], rule_value: c[3], est_min: c[4], points: '', assign_mode: c[5], assignees: c[6],
    next_assignee: c[6].split(', ')[0], next_due: day(c[7]), active: true, notes: i === 12 ? 'Size 16x25x1. Spares are on the shelf by the furnace.' : '' }));
  put('Chores', { id: 'chr_demo14', title: 'Clean the oven', room: 'Kitchen', rule: 'every_n_days', rule_value: '90', est_min: 45, points: '', assign_mode: 'anyone', assignees: '', next_assignee: '', next_due: day(30), active: false, notes: '' });

  let n = 0;
  const did = (chore, who, ago, h, pts) => put('ChoreLog', { id: 'clg_demo' + (++n), chore_id: 'chr_demo' + chore, done_at: at(-ago, h, 10), done_by: who, points: pts, skipped: false, due_date: day(-ago) });
  for (let ago = 1; ago <= 24; ago++) {
    if (ago < 13 || ago > 14) did(1, J, ago, 7, 6);
    if (ago !== 6) { did(0, A, ago, 7, 1); did(2, A, ago, 20, 2); }
    did(5, ago % 3 ? A : J, ago, 18, 1);
    if (ago % 7 === 0) did(3, J, ago, 19, 1);
    if (ago % 4 === 0) did(4, A, ago, 10, 3);
    if (ago === 5) did(7, J, ago, 11, 5);
    if (ago === 12) did(7, A, ago, 11, 5);
    if (ago === 9) did(8, A, ago, 16, 4);
    if (ago === 13) did(6, A, ago, 9, 4);
  }

  [['Basement storage shelves', 'in_progress', 'Basement', J, 21, 300, 186, 'Brackets are rated for 200 lb each. Studs are 16 inches apart.'], ['Repaint the guest bath', 'in_progress', 'Bathrooms', A, 35, 120, 64.5, ''],
    ['Ramp for Scout to the deck', 'planned', 'Deck', J, 60, 220, '', 'Keep the slope gentle; Scout\'s hips don\'t like steps.'], ['New kitchen faucet', 'planned', 'Kitchen', '', '', 180, '', ''],
    ['Raised garden beds', 'idea', 'Yard', A, '', '', '', ''], ['Built-in bench by the door', 'idea', 'Living room', '', '', '', '', ''], ['Label the breaker panel', 'done', 'Utility', J, -20, '', 0, '']
  ].forEach((p, i) => put('Projects', { id: 'prj_demo' + i, title: p[0], status: p[1], room: p[2], owner: p[3], due_date: p[4] === '' ? '' : day(p[4]), budget: p[5], spent: p[6], notes: p[7],
    photo_urls: '', completed_at: p[1] === 'done' ? at(-22, 15) : '', sort_order: i + 1 }));
  [[0, 'Measure the wall', 1], [0, 'Buy brackets and boards', 1], [0, 'Mount the uprights', 1], [0, 'Cut and sand the shelves', 0], [0, 'Hang shelves and check level', 0], [1, 'Pick a color', 1], [1, 'Patch the nail holes', 0], [1, 'Two coats', 0],
    [2, 'Measure the step height', 0], [2, 'Pick a non-slip surface', 0], [6, 'Map every circuit', 1], [6, 'Print the labels', 1]
  ].forEach((t, i) => put('ProjectTasks', { id: 'ptk_demo' + i, project_id: 'prj_demo' + t[0], title: t[1], done: !!t[2], done_at: t[2] ? at(-6, 14) : '', sort_order: i + 1 }));

  // id, name, kind, measure, progress metric, step
  [['bench_press', 'Bench press', 'strength', 'weight_reps', 'e1rm', 5], ['barbell_row', 'Barbell row', 'strength', 'weight_reps', 'e1rm', 5], ['overhead_press', 'Overhead press', 'strength', 'weight_reps', 'e1rm', 5],
    ['back_squat', 'Back squat', 'strength', 'weight_reps', 'e1rm', 5], ['deadlift', 'Deadlift', 'strength', 'weight_reps', 'e1rm', 5], ['pull_ups', 'Pull-ups', 'strength', 'reps_only', 'best_set', 1],
    ['plank', 'Plank', 'strength', 'time_only', 'best_set', 15], ['run', 'Run', 'cardio', 'distance_time', 'pace', 0.1], ['walk', 'Walk', 'cardio', 'distance_time', 'distance', 0.1],
    ['yoga', 'Yoga', 'mobility', 'time_only', 'volume', 5], ['stretching', 'Stretching', 'mobility', 'time_only', 'volume', 5]
  ].forEach((e) => put('Exercises', { id: 'exr_' + e[0], name: e[1], kind: e[2], measure: e[3], progress_metric: e[4], step: e[5], active: true }));

  let w = 0;
  let s = 0;
  const log = (who, ago, type, title, min, sets) => {
    const id = 'wko_demo' + (++w);
    put('Workouts', { id: id, member_id: who, date: day(-ago), type: type, title: title, duration_min: min, effort: '', notes: '' });
    sets.forEach((x, i) => put('WorkoutSets', Object.assign({ id: 'wst_demo' + (++s), workout_id: id, set_no: i + 1, reps: '', weight: '', distance: '', duration_sec: '' }, x)));
  };
  const lift = (ex, reps, weight, count) => Array.from({ length: count || 3 }, () => ({ exercise_id: 'exr_' + ex, reps: reps, weight: weight }));
  const bench = [155, 155, 160, 160, 165, 165, 170, 170, 175, 175];
  const squat = [185, 190, 190, 195, 200, 200, 205, 205, 210, 215];
  const pace = [615, 604, 608, 596, 590, 592, 581, 575, 578, 566];
  for (let k = 9; k >= 0; k--) {
    const i = 9 - k;
    log(J, k * 7 + 1, 'strength', 'Upper body', 38 + (i % 3) * 3, lift('bench_press', 5, bench[i]).concat(lift('barbell_row', 8, 125 + (i >> 2) * 5), lift('overhead_press', 6, 85 + (i >> 2) * 5)));
    log(J, k * 7 + 3, 'strength', 'Lower body', 44, lift('back_squat', 5, squat[i]).concat(lift('deadlift', 5, squat[i] + 40, 1), [{ exercise_id: 'exr_plank', duration_sec: 45 + i * 5 }]));
    if (i % 3 !== 1) log(J, k * 7 + 5, 'cardio', 'Walk with Scout', 35, [{ exercise_id: 'exr_walk', distance: 1.8, duration_sec: 2100 }]);
    log(A, k * 7 + 2, 'cardio', 'Run', Math.round(3.1 * pace[i] / 60), [{ exercise_id: 'exr_run', distance: 3.1, duration_sec: Math.round(3.1 * pace[i]) }]);
    log(A, k * 7 + 4, 'freeform', 'Yoga', 45, [{ exercise_id: 'exr_yoga', duration_sec: 2700 }]);
    if (i !== 5) log(A, k * 7 + 6, 'cardio', 'Run', Math.round(2 * pace[i] / 60), [{ exercise_id: 'exr_run', distance: 2, duration_sec: Math.round(2 * (pace[i] + 8)) }]);
  }

  put('Devices', { id: 'dev_demo1', source: 'google_shortcut', external_id: '', display_name: 'Thermostat', room: 'Hallway', icon: 'thermostat', url: 'https://home.google.com/', hidden: false, sort_order: 1 });
  put('Devices', { id: 'dev_demo2', source: 'google_shortcut', external_id: '', display_name: 'Front door camera', room: 'Porch', icon: 'camera', url: 'https://home.google.com/', hidden: false, sort_order: 2 });
}

/** Marks a chore done the way apps-script/Chores.gs does. */
export function demoComplete(t, body, member) {
  const now = new Date().toISOString();
  const c = t.Chores[body.chore_id];
  if (body.log_id && t.ChoreLog[body.log_id]) return { chore: c, log: t.ChoreLog[body.log_id] };
  const done = ymdOf(new Date(body.done_at || now));
  const covered = c.next_due || done;
  const log = { id: body.log_id || 'clg_demo' + Date.now(), created_at: now, updated_at: now, updated_by: member, deleted: false,
    chore_id: c.id, done_at: body.done_at || now, done_by: member, points: body.skipped ? 0 : pointsFor(c), skipped: !!body.skipped, due_date: covered };
  t.ChoreLog[log.id] = log;
  t.Chores[c.id] = Object.assign({}, c, { updated_at: now, next_due: nextDue(c.rule, c.rule_value, baseDate(c.rule, done, covered), ymdOf(new Date())),
    next_assignee: stepAssignee(c, body.skipped ? 0 : 1) }, body.skipped ? null : { last_done_at: log.done_at });
  return { chore: t.Chores[c.id], log: log };
}

export function demoUndo(t, log) {
  const now = new Date().toISOString();
  const c = t.Chores[log.chore_id];
  if (!log.deleted) {
    log = t.ChoreLog[log.id] = Object.assign({}, log, { deleted: true, updated_at: now });
    const others = Object.keys(t.ChoreLog).map((k) => t.ChoreLog[k]).filter((l) => !l.deleted && l.chore_id === c.id);
    if (!others.some((l) => l.done_at > log.done_at)) {
      t.Chores[c.id] = Object.assign({}, c, { updated_at: now, next_due: log.due_date, next_assignee: stepAssignee(c, log.skipped ? 0 : -1),
        last_done_at: others.filter((l) => !l.skipped).map((l) => l.done_at).sort().pop() || '' });
    }
  }
  return { chore: t.Chores[c.id], log: log };
}

export function demoHome() {
  const dv = (id, name, room, kind, more) => Object.assign({ id: id, name: name, room: room, kind: kind }, more);
  return { state: 'ok',
    scenes: [{ id: 's1', name: 'Good night' }, { id: 's2', name: 'Movie time' }, { id: 's3', name: 'Leaving home' }, { id: 's4', name: 'Good morning' }],
    devices: [dv('d1', 'Island lights', 'Kitchen', 'light', { on: true, level: 80, color_temp: 3000, ct_range: [2200, 6500] }), dv('d2', 'Under-cabinet lights', 'Kitchen', 'light', { on: false, level: 40 }),
      dv('d3', 'Fridge', 'Kitchen', 'fridge', { fridge: 37, freezer: 0, contact: 'closed' }), dv('d4', 'Floor lamp', 'Living room', 'light', { on: true, level: 35 }), dv('d5', 'TV', 'Living room', 'tv', { on: false }),
      dv('d6', 'Front door', 'Entry', 'lock', { lock: 'locked' }), dv('d7', 'Back door', 'Entry', 'contact', { contact: 'closed' }), dv('d8', 'Washer', 'Laundry', 'washer', { job: 'run', until: new Date(Date.now() + 24 * 60000).toISOString() }),
      dv('d9', 'Laundry leak sensor', 'Laundry', 'leak', { water: 'dry' }), dv('d10', 'Garage door', 'Garage', 'garage', { door: 'closed' }), dv('d11', 'Garage heater plug', 'Garage', 'plug', { on: false, online: false })] };
}

/** Applies one command to the pretend devices. */
export function demoCommand(home, body) {
  if (body.scene_id) {
    const lights = { s1: false, s3: false, s4: true }[body.scene_id];
    home.devices.forEach((d) => { if (d.kind === 'light' && lights !== undefined) d.on = lights; if (d.lock && lights === false) d.lock = 'locked'; });
    if (body.scene_id === 's2') home.devices.forEach((d) => { if (d.room === 'Living room' && d.kind === 'light') { d.on = true; d.level = 15; } if (d.kind === 'tv') d.on = true; });
    return;
  }
  const d = home.devices.find((x) => x.id === body.device_id);
  const c = body.command;
  if (c === 'on' || c === 'off') d.on = c === 'on';
  if (c === 'level') { d.level = body.value; d.on = body.value > 0; }
  if (c === 'color_temp') d.color_temp = body.value;
  if (c === 'lock' || c === 'unlock') d.lock = c + 'ed';
  if (c === 'open' || c === 'close') d.door = c === 'open' ? 'open' : 'closed';
}
