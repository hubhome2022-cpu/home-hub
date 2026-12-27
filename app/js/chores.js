// The rules behind Chores: what's due, points, streaks, and marking things done.
// Due dates are worked out by the Sheet's script (apps-script/Chores.gs). The same math lives
// here so a tap shows the right answer straight away, even offline.
import * as store from './store.js';
import { newId } from './schema.js';
import { ymdOf, dateOf, addDays, splitList } from './meals.js';

const CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const ANCHORED = { weekly: true, monthly: true, seasonal: true };
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');

/* ---------- Dates (mirrors Chores.gs; tests/house_test.mjs compares the two) ---------- */

export function weekdaysOf(value) {
  const parts = String(value || '').trim().toUpperCase().split(/[\s,]+/).map((p) => p.slice(0, 2));
  return CODES.map((c, i) => i).filter((i) => parts.indexOf(CODES[i]) !== -1);
}

export function seasonOf(value) {
  const m = /^(\d{1,2})-(\d{1,2})\s*\.\.\s*(\d{1,2})-(\d{1,2})$/.exec(String(value || '').trim());
  return m ? { sm: Number(m[1]), sd: Number(m[2]), em: Number(m[3]), ed: Number(m[4]) } : null;
}

function seasonWindow(s, year) {
  const wraps = s.em < s.sm || (s.em === s.sm && s.ed < s.sd);
  return { start: year + '-' + pad(s.sm) + '-' + pad(s.sd), end: (wraps ? year + 1 : year) + '-' + pad(s.em) + '-' + pad(s.ed) };
}

const daysInMonth = (y, m) => new Date(y, m, 0).getDate();

/** Next due date. `base` is '' if never done, else the date the last completion counts from. */
export function nextDue(rule, value, base, today) {
  const text = String(value === null || value === undefined ? '' : value).trim();
  if (rule === 'every_n_days') {
    const n = parseInt(text, 10);
    return base ? addDays(base, n > 0 ? n : 1) : today;
  }
  if (rule === 'weekly') {
    const days = weekdaysOf(text);
    if (!days.length) return base ? addDays(base, 7) : today;
    const start = base ? addDays(base, 1) : today;
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      if (days.indexOf(dateOf(d).getDay()) !== -1) return d;
    }
  }
  if (rule === 'monthly') {
    let dom = parseInt(text, 10);
    if (!(dom >= 1 && dom <= 31)) dom = 1;
    const start = base ? addDays(base, 1) : today;
    let y = Number(start.slice(0, 4));
    let m = Number(start.slice(5, 7));
    for (let i = 0; i < 3; i++) {
      const d = y + '-' + pad(m) + '-' + pad(Math.min(dom, daysInMonth(y, m)));
      if (d >= start) return d;
      m += 1;
      if (m > 12) { m = 1; y += 1; }
    }
  }
  if (rule === 'seasonal') {
    const season = seasonOf(text);
    if (!season) return base ? addDays(base, 365) : today;
    const ty = Number(today.slice(0, 4));
    for (let y = ty - 1; y <= ty + 2; y++) {
      const w = seasonWindow(season, y);
      if (w.end >= today && !(base && base >= w.start)) return w.start;
    }
    return '';
  }
  if (rule === 'once') {
    if (base) return '';
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : today;
  }
  return base ? addDays(base, 1) : today; // daily
}

export function baseDate(rule, done, covered) {
  return ANCHORED[rule] && covered > done ? covered : done;
}

/** Whose turn it is after moving a rotation `by` steps (0 = stay, -1 = back). */
export function stepAssignee(c, by) {
  const list = splitList(c.assignees);
  if (c.assign_mode === 'anyone' || !list.length) return '';
  if (c.assign_mode !== 'rotate') return list[0];
  const at = list.indexOf(c.next_assignee);
  return at === -1 ? list[0] : list[(at + by + list.length) % list.length];
}

export function pointsFor(c) {
  if (Number(c.points) > 0) return Number(c.points);
  const per = Number(store.setting('points_per_minute', '0.2'));
  return Math.max(1, Math.round((Number(c.est_min) || 0) * (per > 0 ? per : 0.2)));
}

/* ---------- Chores as they stand right now ---------- */

let memo = null;

/** Chores and their history, with taps the Sheet hasn't confirmed yet already counted. */
export function live() {
  const today = ymdOf(new Date());
  const v = store.dataVersion();
  if (memo && memo.v === v && memo.today === today) return memo;
  const chores = new Map(store.rows('Chores').map((c) => [c.id, c]));
  const log = new Map(store.rows('ChoreLog').map((l) => [l.id, l]));
  store.pendingOutbox().forEach((e) => {
    if (e.kind !== 'call') return;
    if (e.action === 'completeChore') replayDone(chores, log, e, today);
    if (e.action === 'undoChore') replayUndo(chores, log, e.payload);
  });
  memo = { v: v, today: today, chores: Array.from(chores.values()), log: Array.from(log.values()) };
  return memo;
}

function replayDone(chores, log, e, today) {
  const p = e.payload;
  const c = chores.get(p.chore_id);
  const id = p.log_id || 'pending' + e.seq;
  if (!c || log.has(id)) return;
  const done = ymdOf(new Date(p.done_at));
  const covered = c.next_due || done;
  log.set(id, { id: id, chore_id: c.id, done_at: p.done_at, done_by: e.member, points: p.skipped ? 0 : pointsFor(c), skipped: !!p.skipped, due_date: covered });
  chores.set(c.id, Object.assign({}, c, {
    next_due: nextDue(c.rule, c.rule_value, baseDate(c.rule, done, covered), today),
    next_assignee: stepAssignee(c, p.skipped ? 0 : 1)
  }, p.skipped ? null : { last_done_at: p.done_at }));
}

function replayUndo(chores, log, p) {
  const l = log.get(p.log_id);
  if (!l) return;
  log.delete(p.log_id);
  const c = chores.get(l.chore_id);
  const others = Array.from(log.values()).filter((x) => x.chore_id === l.chore_id);
  if (!c || others.some((x) => x.done_at > l.done_at)) return;
  chores.set(c.id, Object.assign({}, c, {
    next_due: l.due_date || c.next_due, next_assignee: l.skipped ? c.next_assignee : stepAssignee(c, -1),
    last_done_at: others.filter((x) => !x.skipped).map((x) => x.done_at).sort().pop() || ''
  }));
}

export function activeChores() { return live().chores.filter((c) => c.active !== false); }
export function chore(id) { return live().chores.find((c) => c.id === id) || null; }

/** Finished (not skipped) entries for one day, newest first. */
export function doneOn(day) {
  return live().log.filter((l) => !l.skipped && l.done_at && ymdOf(new Date(l.done_at)) === day)
    .sort((a, b) => (a.done_at < b.done_at ? 1 : -1));
}

export function historyOf(id) {
  return live().log.filter((l) => l.chore_id === id && l.done_at).sort((a, b) => (a.done_at < b.done_at ? 1 : -1));
}

/** The last day to do it in: a seasonal chore has its whole season, anything else just its due date. */
export function dueBy(c) {
  const s = c.rule === 'seasonal' && c.next_due ? seasonOf(c.rule_value) : null;
  return s ? seasonWindow(s, Number(c.next_due.slice(0, 4))).end : c.next_due;
}

/**
 * 'late', 'today', 'season' (in its window with more than a week left), 'soon', or '' (finished).
 * Something done every day is never "late": yesterday's is simply gone.
 */
export function dueState(c, today) {
  if (!c.next_due) return '';
  if (c.next_due > today) return 'soon';
  if (c.rule === 'daily') return 'today';
  const by = dueBy(c);
  if (by < today) return 'late';
  return addDays(today, 7) < by ? 'season' : 'today';
}

/** What needs doing on a day; anything late counts as today's. */
export function choresOn(day, today) {
  return activeChores().filter((c) => {
    const s = dueState(c, today);
    return day === today ? s === 'late' || s === 'today' : day > today && s === 'soon' && c.next_due === day;
  });
}

export function daysBetween(a, b) { return Math.round((dateOf(b) - dateOf(a)) / 864e5); }

/* ---------- Points and streaks ---------- */

export function weekStart(today) {
  const first = store.setting('week_starts_on', 'SUN') === 'MON' ? 1 : 0;
  return addDays(today, -((dateOf(today).getDay() - first + 7) % 7));
}

/** Points since the week began: { by: { memberId: n }, total }. */
export function weekPoints(today) {
  const from = dateOf(weekStart(today)).toISOString();
  const by = {};
  let total = 0;
  live().log.forEach((l) => {
    if (l.skipped || !(l.done_at >= from)) return;
    const n = Number(l.points) || 0;
    by[l.done_by] = (by[l.done_by] || 0) + n;
    total += n;
  });
  return { by: by, total: total };
}

export function weekGoal() { return Number(store.setting('points_goal_week', '60')) || 60; }

/** Days in a row with at least one chore done. Today only counts once something's done. */
export function streak(member, today) {
  const days = new Set(live().log.filter((l) => !l.skipped && l.done_by === member && l.done_at).map((l) => ymdOf(new Date(l.done_at))));
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) { n += 1; d = addDays(d, -1); }
  return n;
}

/* ---------- Doing them ---------- */

/** Marks a chore done (or skipped) for someone. Returns the new history entry's id, for Undo. */
export function complete(id, who, skipped) {
  const logId = newId('ChoreLog');
  store.queueCall('completeChore', { chore_id: id, log_id: logId, done_at: new Date().toISOString(), skipped: !!skipped }, who);
  return logId;
}

export function undo(logId, who) {
  const l = live().log.find((x) => x.id === logId);
  store.queueCall('undoChore', { log_id: logId, chore_id: l ? l.chore_id : '' }, who);
}

/** Saves a new or changed chore, with the due date worked out so it shows up right away. */
export function saveChore(fields, was, who) {
  const today = ymdOf(new Date());
  const row = Object.assign({}, fields);
  if (was) row.id = was.id;
  const ruleChanged = !was || was.rule !== row.rule || String(was.rule_value) !== String(row.rule_value);
  if (!ruleChanged) { delete row.rule; delete row.rule_value; }
  if (ruleChanged && !row.next_due) {
    const last = was ? historyOf(was.id)[0] : null;
    const done = last ? ymdOf(new Date(last.done_at)) : '';
    row.next_due = nextDue(row.rule, row.rule_value, done ? baseDate(row.rule, done, last.due_date || '') : '', today);
  }
  const merged = Object.assign({}, was, row);
  const next = stepAssignee(merged, 0);
  if (!was || next !== was.next_assignee) row.next_assignee = next;
  return store.save('Chores', row, who);
}

/* ---------- Words ---------- */

const ordinal = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const monthDay = (m, d) => MONTHS[m - 1] + ' ' + d;

export function ruleText(c) {
  const v = String(c.rule_value || '').trim();
  if (c.rule === 'daily') return 'Every day';
  if (c.rule === 'every_n_days') {
    const n = parseInt(v, 10) || 1;
    if (n === 1) return 'Every day';
    if (n === 7) return 'Every week';
    return n % 7 === 0 && n <= 56 ? 'Every ' + n / 7 + ' weeks' : 'Every ' + n + ' days';
  }
  if (c.rule === 'weekly') {
    const days = weekdaysOf(v);
    if (days.length === 7) return 'Every day';
    if (!days.length) return 'Every week';
    return days.length === 1 ? DAYS[days[0]] + 's' : days.map((d) => DAYS[d].slice(0, 3)).join(', ');
  }
  if (c.rule === 'monthly') return 'Monthly on the ' + ordinal(Math.min(31, Math.max(1, parseInt(v, 10) || 1)));
  if (c.rule === 'seasonal') {
    const s = seasonOf(v);
    return s ? monthDay(s.sm, s.sd) + ' to ' + monthDay(s.em, s.ed) : 'Once a year';
  }
  return 'One time';
}

/** 'Tomorrow', 'Sat', or 'Nov 1' further out. */
export function dayText(day, today) {
  const n = daysBetween(today, day);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  const d = dateOf(day);
  return n > 0 && n < 7 ? DAYS[d.getDay()].slice(0, 3) : monthDay(d.getMonth() + 1, d.getDate());
}

/** The due part of a chore's small print: '2 days late', 'Any time until Nov 15', 'Sat'. */
export function dueText(c, today) {
  const s = dueState(c, today);
  if (s === 'late') { const n = daysBetween(dueBy(c), today); return n === 1 ? '1 day late' : n + ' days late'; }
  if (s === 'soon') return dayText(c.next_due, today);
  return c.rule === 'seasonal' && s ? 'Any time until ' + dayText(dueBy(c), today) : '';
}

/* ---------- The board ---------- */

const RANK = { late: 0, today: 1, season: 2, soon: 3 };

/**
 * Everything worth showing today: what's open now or in the next `ahead` days, plus what got
 * done today, kept where it was so a finished chore doesn't jump out from under a finger.
 * Each: { key, chore, state, due, who (member id, '' for anyone), log (when done) }.
 */
export function board(today, ahead) {
  const byId = new Map(activeChores().map((c) => [c.id, c]));
  const out = [];
  const seen = new Set();
  doneOn(today).forEach((l) => {
    const c = byId.get(l.chore_id);
    if (!c || seen.has(c.id)) return;
    seen.add(c.id);
    const was = Object.assign({}, c, { next_due: l.due_date || today });
    out.push({ key: c.id, chore: c, state: dueState(was, today), due: was.next_due, who: c.assign_mode === 'rotate' ? stepAssignee(c, -1) : c.next_assignee || '', log: l });
  });
  const until = addDays(today, ahead || 0);
  byId.forEach((c) => {
    const s = dueState(c, today);
    if (!s || seen.has(c.id)) return;
    // Every-day chores would fill "Coming up" with tomorrow's copies of themselves.
    if (s === 'soon' && (c.next_due > until || ruleText(c) === 'Every day')) return;
    out.push({ key: c.id, chore: c, state: s, due: c.next_due, who: c.next_assignee || '', log: null });
  });
  return out.sort((a, b) => RANK[a.state] - RANK[b.state] || a.due.localeCompare(b.due) || String(a.chore.title).localeCompare(b.chore.title));
}
