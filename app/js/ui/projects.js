// Projects: the board (or a list), one project's details, and the form to add or change one.
import { html, useState, useEffect, useRef } from '../vendor.js';
import * as store from '../store.js';
import * as P from '../projects.js';
import { photoNow, loadPhoto, addPhoto, deletePhoto } from '../photos.js';
import { dayText } from '../chores.js';
import { LS } from '../device.js';
import { useApp, useNow, ymd, shortDate, members } from './hooks.js';
import { Icon } from './icons.js';
import { Sheet } from './sheets.js';
import { HouseTabs, Bar, roomNames } from './chores.js';

const VIEW = 'hh.projects.view';

export function ProjectsScreen(props) {
  const app = useApp();
  const hub = app.mode === 'hub';
  const [view, setViewState] = useState(LS.get(VIEW) === 'list' ? 'list' : 'board');
  const setView = (v) => { LS.set(VIEW, v); setViewState(v); };
  const picked = props.id ? P.project(props.id) : null;
  if (!hub && props.id) {
    return html`<a class="btn btn-quiet back" href="#/chores/projects"><${Icon} name="back" size="var(--icon-s)" />Projects</a>
      ${picked ? html`<${Detail} key=${picked.id} project=${picked} />` : html`<div class="empty"><h1 class="h2">That project is gone</h1></div>`}<div class="fab-space"></div>`;
  }
  const none = !P.projects().length;
  return html`
    <${HouseTabs} on="projects" />
    <div class="title-row"><h1 class="h1">${hub ? 'Home projects' : 'Projects'}</h1>
      <div class="row">
        ${none ? null : html`<div class="seg seg-small" role="tablist" aria-label="Show as">${[['board', 'Board'], ['list', 'List']].map((o) => html`<button role="tab" aria-selected=${view === o[0] ? 'true' : 'false'} onClick=${() => setView(o[0])}>${o[1]}</button>`)}</div>`}
        <button class="btn btn-small btn-ink" onClick=${() => app.openSheet({ type: 'project-form' })}><${Icon} name="plus" size="var(--icon-s)" />New</button>
      </div></div>
    ${none ? html`<div class="empty">
        <span class="empty-icon"><${Icon} name="hammer" size="calc(var(--icon) * 1.5)" /></span>
        <h2 class="h2">What's next for the house?</h2><p class="muted">Keep ideas, plans and to-do lists for bigger jobs here.</p>
        <button class="btn btn-accent" onClick=${() => app.openSheet({ type: 'project-form' })}><${Icon} name="plus" />Add a project</button></div>`
      : view === 'list' ? html`<${List} picked=${props.id} />` : html`<${Lanes} picked=${props.id} />`}
    ${picked ? html`<${Detail} key=${picked.id} project=${picked} />` : null}
    <div class="fab-space"></div>`;
}

function dueLine(p) {
  if (p.status === 'done') return p.completed_at ? 'finished ' + shortDate(new Date(p.completed_at)).split(', ')[1] : 'finished';
  return p.due_date ? 'due ' + dayText(p.due_date, ymd(new Date())).replace(/^(Today|Tomorrow|Yesterday)$/, (w) => w.toLowerCase()) : 'no date';
}

function Owner(props) {
  const m = props.id ? store.row('Members', props.id) : null;
  return html`<span class="tag" style=${'color:#1F2321;background:' + (m ? m.chip_color || '#E6E2DC' : '#DDEBE2')}>${m ? m.name : 'Family'}</span>`;
}

function Progress(props) {
  const n = P.progress(props.id);
  if (!n.total) return html`<span class="small muted">No tasks yet</span>`;
  return html`<span class="stack" style="gap:0.6rem"><${Bar} value=${n.done} max=${n.total} /><span class="small muted num">${n.done} of ${n.total} done</span></span>`;
}

const linkTo = (p, picked) => '#/chores/projects' + (picked === p.id ? '' : '/' + p.id);

function Lanes(props) {
  return P.STATUSES.map((s) => {
    const list = P.lane(s.id);
    if (!list.length) return null;
    const shown = s.id === 'done' ? list.slice(0, 3) : list;
    return html`<section class="stack" key=${s.id} aria-labelledby=${'l-' + s.id}>
      <div class="lane-head"><span class="cal-dot" style=${'background:' + s.dot}></span><h2 class="h3" id=${'l-' + s.id}>${s.name}</h2><span class="small muted num">${list.length}</span></div>
      <div class="lane">${shown.map((p) => html`<a class="pcard" key=${p.id} href=${linkTo(p, props.picked)} aria-current=${props.picked === p.id ? 'true' : null}>
        <span class="pcard-title">${p.title}</span>
        <span class="small muted">${[p.room, dueLine(p)].filter(Boolean).join(' · ')}</span>
        <span class="pcard-foot">${s.id === 'idea' && !P.progress(p.id).total ? null : html`<${Progress} id=${p.id} />`}<${Owner} id=${p.owner} /></span>
      </a>`)}</div>
    </section>`;
  });
}

function List(props) {
  return html`<section class="card"><div>${P.STATUSES.map((s) => P.lane(s.id).map((p) => html`<a class="list-row plain-link" key=${p.id} href=${linkTo(p, props.picked)} aria-current=${props.picked === p.id ? 'true' : null}>
    <span class="cal-dot" style=${'background:' + s.dot}></span>
    <span class="stack spacer" style="gap:0.2rem;min-width:0"><span style="font-weight:600">${p.title}</span><span class="small muted">${[s.one || s.name, p.room, dueLine(p)].filter(Boolean).join(' · ')}</span></span>
    <${Owner} id=${p.owner} /></a>`))}</div></section>`;
}

/* ---------- One project ---------- */

function Detail(props) {
  const app = useApp();
  const today = ymd(useNow());
  const p = props.project;
  const s = P.statusOf(p.status);
  const [task, setTask] = useState('');
  const [asking, setAsking] = useState(false);
  const ref = useRef(null);
  // On the fridge the details open under the board, so bring them into view.
  useEffect(() => { if (app.mode === 'hub' && ref.current) ref.current.scrollIntoView({ block: 'nearest' }); }, []);
  const tasks = P.tasksOf(p.id);
  const n = P.progress(p.id);
  const owner = p.owner ? store.row('Members', p.owner) : null;
  const add = (e) => {
    e.preventDefault();
    if (!task.trim()) return;
    P.addTask(p.id, task.trim(), app.memberId);
    setTask('');
  };
  const move = (id) => {
    if (id === s.id) return;
    P.setStatus(p, id, app.memberId);
    app.toast(id === 'done' ? 'Finished! ' + p.title : p.title + ': ' + P.statusOf(id).name.toLowerCase());
  };
  const remove = () => {
    const gone = P.removeProject(p, app.memberId);
    app.toast(p.title + ' deleted', 'Undo', () => P.restoreProject(gone, app.memberId));
    location.hash = '#/chores/projects';
  };
  const drop = (t) => {
    store.remove('ProjectTasks', t.id, app.memberId);
    app.toast('Task removed', 'Undo', () => store.save('ProjectTasks', { id: t.id, deleted: false }, app.memberId));
  };
  const facts = [['Owner', owner ? owner.name : 'Family'], [s.id === 'done' ? 'Finished' : 'Due', s.id === 'done' && p.completed_at ? shortDate(new Date(p.completed_at)) : p.due_date ? dayText(p.due_date, today) : 'No date'],
    ['Spent', P.moneyText(p)], ['Tasks', n.total ? n.done + ' of ' + n.total : 'None yet']];
  return html`<section class="card project" ref=${ref} aria-labelledby="p-title">
    <div class="row" style="align-items:flex-start"><div class="stack spacer" style="gap:0.6rem">
        <span class="eyebrow">${[s.one || s.name, p.room].filter(Boolean).join(' · ')}</span><h2 class="h2" id="p-title">${p.title}</h2></div>
      <button class="icon-btn" aria-label="Edit project" onClick=${() => app.openSheet({ type: 'project-form', id: p.id })}><${Icon} name="edit" /></button></div>
    <div class="seg seg-4" role="radiogroup" aria-label="Status">${P.STATUSES.map((o) => html`<button type="button" role="radio" key=${o.id} aria-checked=${s.id === o.id ? 'true' : 'false'} aria-selected=${s.id === o.id ? 'true' : 'false'} onClick=${() => move(o.id)}>${o.one || o.name}</button>`)}</div>
    <div class="pfacts">${facts.map((f) => html`<div><span class="small muted">${f[0]}</span><b class="num">${f[1]}</b></div>`)}</div>
    ${p.notes ? html`<p class="ev-notes">${p.notes}</p>` : null}
    <${Photos} project=${p} />
    <div>${tasks.map((t) => html`<div class="list-row task" key=${t.id}>
      <button class="task-main" role="checkbox" aria-checked=${t.done ? 'true' : 'false'} onClick=${() => P.toggleTask(t, app.memberId)}><span class="tick">${t.done ? html`<${Icon} name="check" size="70%" stroke="3" />` : null}</span><span class="task-text">${t.title}</span></button>
      <button class="more-btn" aria-label=${'Remove ' + t.title} onClick=${() => drop(t)}><${Icon} name="close" size="var(--icon-s)" /></button></div>`)}</div>
    <form class="row" onSubmit=${add}><input class="input spacer" aria-label="New task" value=${task} maxlength="200" onInput=${(e) => setTask(e.target.value)} placeholder="Add a task" autocomplete="off" />
      <button type="submit" class="icon-btn" aria-label="Add task" disabled=${!task.trim()}><${Icon} name="plus" /></button></form>
    ${asking ? html`<div class="stack"><span style="font-weight:700">Delete this project and its tasks?</span><div class="row"><button class="btn spacer" onClick=${() => setAsking(false)}>Keep it</button><button class="btn btn-danger spacer" onClick=${remove}>Delete it</button></div></div>`
      : html`<button class="btn btn-quiet" style="align-self:flex-start" onClick=${() => setAsking(true)}><${Icon} name="trash" size="var(--icon-s)" />Delete project</button>`}
  </section>`;
}

/* ---------- Photos ---------- */

/** A project photo; it's fetched from the hub the first time this device shows it. */
function HubPhoto(props) {
  const [src, setSrc] = useState(() => photoNow(props.photo));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    if (!src) loadPhoto(props.photo).then((d) => { if (live) setSrc(d); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [props.photo]);
  if (src) return html`<img src=${src} alt=${props.alt} onError=${() => { setSrc(''); setFailed(true); }} />`;
  return html`<span class="small muted">${failed ? 'Can\'t load this photo right now' : 'Loading…'}</span>`;
}

function Photos(props) {
  const app = useApp();
  const p = props.project;
  const list = P.photosOf(p);
  const [busy, setBusy] = useState(false);
  const save = (next) => store.save('Projects', { id: p.id, photo_urls: next.join('\n') }, app.memberId);
  const pick = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setBusy(true);
    try {
      const refs = [];
      for (const f of files.slice(0, 6)) refs.push(await addPhoto(f, app.memberId));
      save(P.photosOf(P.project(p.id)).concat(refs));
      app.toast(refs.length === 1 ? 'Photo added' : refs.length + ' photos added');
    } catch (err) {
      app.toast(err.message);
    }
    setBusy(false);
  };
  return html`<div class="photos">
    ${list.map((r, i) => html`<button class="photo-btn" key=${r} aria-label=${'Open photo ' + (i + 1)} onClick=${() => app.openSheet({ type: 'photo', project: p.id, photo: r })}><${HubPhoto} photo=${r} alt="" /></button>`)}
    <label class=${'photo-btn photo-add' + (busy ? ' is-busy' : '')}><${Icon} name="camera" /><span class="small">${busy ? 'Adding…' : 'Add photo'}</span>
      <input type="file" accept="image/*" multiple class="visually-hidden" disabled=${busy} onChange=${pick} /></label>
  </div>`;
}

export function PhotoSheet(props) {
  const app = useApp();
  const p = P.project(props.project);
  if (!p) return null;
  const remove = () => {
    store.save('Projects', { id: p.id, photo_urls: P.photosOf(p).filter((r) => r !== props.photo).join('\n') }, app.memberId);
    deletePhoto(props.photo, app.memberId);
    app.toast('Photo removed');
    props.onClose();
  };
  return html`<${Sheet} title=${p.title} onClose=${props.onClose}>
    <div class="photo-full"><${HubPhoto} photo=${props.photo} alt=${'Photo of ' + p.title} /></div>
    <button class="btn btn-block" onClick=${remove}><${Icon} name="trash" />Remove photo</button>
  <//>`;
}

/* ---------- The form ---------- */

export function ProjectForm(props) {
  const app = useApp();
  const was = props.id ? P.project(props.id) : null;
  const [f, setF] = useState(() => {
    const w = was || {};
    const text = (v) => (v === undefined || v === null ? '' : String(v));
    return { title: w.title || '', status: P.statusOf(w.status || 'idea').id, room: w.room || '', owner: w.owner || '', due: w.due_date || '', budget: text(w.budget), spent: text(w.spent), notes: w.notes || '' };
  });
  const set = (fields) => setF((cur) => Object.assign({}, cur, fields));
  const cash = (v) => { const n = String(v).replace(/[$,\s]/g, ''); return n === '' ? '' : Number(n); };
  const badCash = [f.budget, f.spent].some((v) => { const n = cash(v); return n !== '' && !(n >= 0); });
  const submit = async (e) => {
    e.preventDefault();
    if (!f.title.trim() || badCash) return;
    const row = { title: f.title.trim(), room: f.room, owner: f.owner, due_date: f.due, budget: cash(f.budget), spent: cash(f.spent), notes: f.notes.trim() };
    if (was) row.id = was.id;
    if (!was || was.status !== f.status) { row.status = f.status; row.completed_at = f.status === 'done' ? new Date().toISOString() : ''; }
    const id = await store.save('Projects', row, app.memberId);
    app.toast(was ? 'Project updated' : row.title + ' added');
    props.onClose();
    if (!was) location.hash = '#/chores/projects/' + id;
  };
  const rooms = roomNames();
  return html`<${Sheet} title=${was ? 'Edit project' : 'Add a project'} onClose=${props.onClose}>
    <form class="stack" style="gap:var(--gap)" onSubmit=${submit}>
      <div class="field"><label for="p-name">What</label><input id="p-name" class="input" value=${f.title} maxlength="120" onInput=${(e) => set({ title: e.target.value })} placeholder="Paint the hallway" autocomplete="off" required /></div>
      <div class="when">
        <div class="field"><label for="p-status">Status</label><select id="p-status" class="input" value=${f.status} onChange=${(e) => set({ status: e.target.value })}>${P.STATUSES.map((s) => html`<option value=${s.id} selected=${f.status === s.id}>${s.one || s.name}</option>`)}</select></div>
        <div class="field"><label for="p-room">Room</label><select id="p-room" class="input" value=${f.room} onChange=${(e) => set({ room: e.target.value })}><option value="" selected=${!f.room}>None</option>${rooms.concat(f.room && rooms.indexOf(f.room) === -1 ? [f.room] : []).map((r) => html`<option value=${r} selected=${f.room === r}>${r}</option>`)}</select></div>
        <div class="field"><label for="p-owner">Owner</label><select id="p-owner" class="input" value=${f.owner} onChange=${(e) => set({ owner: e.target.value })}><option value="" selected=${!f.owner}>Family</option>${members().map((m) => html`<option value=${m.id} selected=${f.owner === m.id}>${m.name}</option>`)}</select></div>
        <div class="field"><label for="p-due">Due (optional)</label><input id="p-due" class="input" type="date" value=${f.due} onInput=${(e) => set({ due: e.target.value })} /></div>
        <div class="field"><label for="p-budget">Budget (optional)</label><input id="p-budget" class="input" inputmode="decimal" value=${f.budget} onInput=${(e) => set({ budget: e.target.value })} placeholder="$" autocomplete="off" /></div>
        <div class="field"><label for="p-spent">Spent so far</label><input id="p-spent" class="input" inputmode="decimal" value=${f.spent} onInput=${(e) => set({ spent: e.target.value })} placeholder="$" autocomplete="off" /></div>
      </div>
      ${badCash ? html`<span class="error-text" role="alert">Budget and spent should be plain numbers.</span>` : null}
      <div class="field"><label for="p-notes">Notes (optional)</label><textarea id="p-notes" class="input area" rows="3" maxlength="4000" value=${f.notes} onInput=${(e) => set({ notes: e.target.value })}></textarea></div>
      <button type="submit" class="btn btn-accent btn-block" disabled=${!f.title.trim() || badCash}>${was ? 'Save changes' : 'Add project'}</button>
    </form>
  <//>`;
}
