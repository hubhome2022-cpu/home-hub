// The rules behind Projects: the board, each project's checklist, and tidy money.
import * as store from './store.js';

export const STATUSES = [
  { id: 'in_progress', name: 'In progress', dot: 'var(--green-fill)' },
  { id: 'planned', name: 'Planned', dot: '#4B80B4' },
  { id: 'idea', name: 'Ideas', one: 'Idea', dot: 'var(--orange)' },
  { id: 'done', name: 'Done', dot: 'var(--faint)' }
];

export function statusOf(id) { return STATUSES.find((s) => s.id === id) || STATUSES[2]; }

const num = (v) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));
const byOrder = (a, b) => (num(a.sort_order) || 0) - (num(b.sort_order) || 0) || String(a.created_at).localeCompare(String(b.created_at));

export function projects() { return store.rows('Projects').slice().sort(byOrder); }
export function project(id) { return store.rows('Projects').find((p) => p.id === id) || null; }
export function openCount() { return projects().filter((p) => p.status !== 'done').length; }

/** One lane of the board. Dated projects first, soonest at the top; Done is newest first. */
export function lane(status) {
  const list = projects().filter((p) => statusOf(p.status).id === status);
  if (status === 'done') return list.sort((a, b) => String(b.completed_at || b.updated_at).localeCompare(String(a.completed_at || a.updated_at)));
  return list.sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999') || byOrder(a, b));
}

export function tasksOf(id) { return store.rows('ProjectTasks').filter((t) => t.project_id === id).sort(byOrder); }

export function progress(id) {
  const all = tasksOf(id);
  const done = all.filter((t) => t.done).length;
  return { done: done, total: all.length, pct: all.length ? Math.round(done / all.length * 100) : 0 };
}

export function setStatus(p, status, who) {
  store.save('Projects', { id: p.id, status: status, completed_at: status === 'done' ? new Date().toISOString() : '' }, who);
}

export function toggleTask(t, who) {
  store.save('ProjectTasks', { id: t.id, done: !t.done, done_at: t.done ? '' : new Date().toISOString(), done_by: t.done ? '' : who }, who);
}

export function addTask(projectId, title, who) {
  const last = tasksOf(projectId).pop();
  return store.save('ProjectTasks', { project_id: projectId, title: title, done: false, sort_order: (last ? num(last.sort_order) || 0 : 0) + 1 }, who);
}

/** Removes a project and its checklist. Returns what to pass to restoreProject for Undo. */
export function removeProject(p, who) {
  const tasks = tasksOf(p.id);
  tasks.forEach((t) => store.remove('ProjectTasks', t.id, who));
  store.remove('Projects', p.id, who);
  return { project: p, tasks: tasks };
}

export function restoreProject(gone, who) {
  store.save('Projects', { id: gone.project.id, deleted: false }, who);
  gone.tasks.forEach((t) => store.save('ProjectTasks', { id: t.id, deleted: false }, who));
}

export function money(v) {
  const n = num(v);
  return n === null ? '' : '$' + (n % 1 ? n.toFixed(2) : String(n)).replace(/\B(?=(\d{3})+(?!\d))/, ',');
}

export function moneyText(p) {
  const spent = money(p.spent) || '$0';
  return num(p.budget) === null ? (num(p.spent) ? spent + ' spent' : 'No budget set') : spent + ' of ' + money(p.budget);
}

export function photosOf(p) { return String(p.photo_urls || '').split('\n').map((s) => s.trim()).filter(Boolean); }
