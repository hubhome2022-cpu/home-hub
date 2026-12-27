// The dinner planner: seven days at a time. Tap a recipe then a day, or drag it there.
import { html, useState, useRef, useEffect } from '../vendor.js';
import * as store from '../store.js';
import { planFor, planTitle, planRecipe, setPlan, addExtra, extrasFor, extrasText, dishesFor, removeDish, clearDinner, restoreDishes, moveDinner, addDays, dateOf, overdueRecipes, addRecipe, onList, totalMinutes, minutesText, isIncomplete } from '../meals.js';
import { useApp, useNow, ymd, shortDate } from './hooks.js';
import { Icon } from './icons.js';
import { Sheet } from './sheets.js';
import { Photo, DinnerPicker, CourseSheet, recipeMeta } from './food-bits.js';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function PlannerScreen() {
  const app = useApp();
  const today = ymd(useNow());
  const [week, setWeek] = useState(0);
  const [picked, setPicked] = useState(null);   // recipe waiting for a day
  const [choosing, setChoosing] = useState('');  // date whose picker is open
  const [open, setOpen] = useState('');          // date whose dinner is open
  const [joining, setJoining] = useState(null);  // { date, recipe }: asking side, dessert or main
  const [drag, setDrag] = useState(null);        // { recipe, x, y, over }
  const suppress = useRef(false);
  const stop = useRef(() => {});                 // lets go of the window listeners of a drag

  const days = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(today, week * 7 + n));
  const ideas = overdueRecipes(today, 3);
  const name = (d) => (d === today ? 'tonight' : shortDate(dateOf(d)));

  const put = (date, what) => {
    const before = planFor(date);
    const old = before ? { recipe_id: before.recipe_id, label: before.label, servings: before.servings } : null;
    setPlan(date, what, app.memberId);
    const undo = () => (old ? setPlan(date, old, app.memberId) : removeDish(planFor(date), app.memberId));
    app.toast(planTitle(planFor(date)) + ' planned for ' + name(date), 'Undo', undo);
    setPicked(null); setChoosing(''); setOpen('');
  };
  // A recipe dropped on an open day is dinner; on a planned day, ask how it fits in.
  const place = (d, recipe) => {
    if (planFor(d)) setJoining({ date: d, recipe: recipe });
    else put(d, { recipe_id: recipe.id });
  };
  const tapDay = (d) => {
    if (picked) place(d, picked);
    else if (planFor(d)) setOpen(d);
    else setChoosing(d);
  };

  const planned = days.reduce((all, d) => all.concat(dishesFor(d)), []).filter((p) => p.recipe_id);
  const addWeek = () => {
    let added = 0;
    let dishes = 0;
    let already = 0;
    planned.forEach((p) => {
      const r = store.row('Recipes', p.recipe_id);
      if (!r || r.deleted || isIncomplete(r)) return;
      if (onList(r.id)) { already += 1; return; }
      const mult = Number(p.servings) && Number(r.servings) ? Number(p.servings) / Number(r.servings) : 1;
      added += addRecipe(r, mult, [], app.memberId).added;
      dishes += 1;
    });
    app.toast(dishes ? added + ' items from ' + dishes + (dishes === 1 ? ' recipe' : ' recipes') + ' added to the list'
      : already ? 'This week is already on the list' : 'No ingredients to add yet');
  };

  // Dragging: cards let the browser scroll sideways only, so moving up starts a drag.
  const dayAt = (x, y) => {
    const el = document.elementFromPoint(x, y);
    const row = el && el.closest ? el.closest('[data-day]') : null;
    return row ? row.getAttribute('data-day') : '';
  };
  const grab = (recipe) => (e) => {
    if (e.button) return;
    const id = e.pointerId;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let on = false;
    suppress.current = false;
    // On the window, because a quick drag leaves the card before its first move event.
    const move = (m) => {
      if (m.pointerId !== id) return;
      if (!on && Math.hypot(m.clientX - x0, m.clientY - y0) > 12) { on = true; suppress.current = true; }
      if (on) setDrag({ recipe: recipe, x: m.clientX, y: m.clientY, over: dayAt(m.clientX, m.clientY) });
    };
    const end = (m) => {
      if (m.pointerId !== id) return;
      stop.current();
      setDrag(null);
      setTimeout(() => { suppress.current = false; }, 50); // the click that follows a drag has been and gone
      const day = on && m.type === 'pointerup' ? dayAt(m.clientX, m.clientY) : '';
      if (day) place(day, recipe);
    };
    stop.current();
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    stop.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      stop.current = () => {};
    };
  };
  useEffect(() => () => stop.current(), []);

  return html`
    <div class="stack plan-head">
      <div class="title-row">
        <h1 class="h1">${week === 0 ? 'Dinners this week' : week === 1 ? 'Dinners next week' : 'Dinners from ' + shortDate(dateOf(days[0])).split(', ')[1]}</h1>
        <button class="btn btn-ink" disabled=${!planned.length} onClick=${addWeek}><${Icon} name="cart" />Add week to list</button>
      </div>
      <div class="row">
        <span class="muted spacer" aria-live="polite">${picked ? 'Now tap a day for ' + picked.title + '.' : app.mode === 'hub' && ideas.length ? 'Tap a recipe below, then tap a day. Or drag it.' : 'Tap a day to plan it.'}</span>
        <button class="icon-btn" aria-label="Earlier days" disabled=${week === 0} onClick=${() => setWeek(week - 1)}><${Icon} name="back" /></button>
        <button class="icon-btn" aria-label="Next 7 days" disabled=${week === 4} onClick=${() => setWeek(week + 1)}><${Icon} name="chevronRight" /></button>
      </div>
    </div>
    <div class="days">
      ${days.map((d) => html`<${Day} key=${d} date=${d} today=${today} picked=${picked || (drag && drag.recipe)} over=${drag && drag.over === d} onTap=${() => tapDay(d)} />`)}
    </div>
    ${ideas.length ? html`<div class="card-head"><h2 class="h2">Haven't made in a while</h2><a class="more" href="#/meals/recipes">All recipes</a></div>
      <div class="ideas">${ideas.map((r) => html`<button class="tile idea-card" key=${r.id} aria-pressed=${picked && picked.id === r.id ? 'true' : 'false'}
          onPointerDown=${grab(r)} onClick=${() => { if (suppress.current) return; setPicked(picked && picked.id === r.id ? null : r); }}>
        <span class="tile-photo"><${Photo} recipe=${r} /></span><span class="tile-title">${r.title}</span>
        <span class="tile-tags">${minutesText(totalMinutes(r)) || (r.last_cooked ? 'Last ' + shortDate(dateOf(r.last_cooked)) : 'Not made yet')}</span></button>`)}</div>` : null}
    ${drag ? html`<div class="drag-ghost" style=${'left:' + drag.x + 'px;top:' + drag.y + 'px'}><${Photo} recipe=${drag.recipe} class="photo-s" eager=${true} /><span class="clip">${drag.recipe.title}</span></div>` : null}
    ${choosing ? html`<${DinnerPicker} title=${'Dinner ' + (choosing === today ? 'tonight' : 'on ' + shortDate(dateOf(choosing)))} onPick=${(what) => put(choosing, what)} onClose=${() => setChoosing('')} />` : null}
    ${joining ? html`<${CourseSheet} recipe=${joining.recipe} date=${joining.date} when=${joining.date === today ? 'Tonight' : shortDate(dateOf(joining.date))}
      onDone=${(text, undo) => { setJoining(null); setPicked(null); app.toast(text, undo ? 'Undo' : undefined, undo); }} onClose=${() => setJoining(null)} />` : null}
    ${open && planFor(open) ? html`<${DinnerSheet} date=${open} today=${today} onChange=${() => { setChoosing(open); setOpen(''); }} onClose=${() => setOpen('')} />` : null}`;
}

function Day(props) {
  const d = dateOf(props.date);
  const p = planFor(props.date);
  const r = planRecipe(p);
  const title = planTitle(p);
  const withText = extrasText(props.date);
  const tonight = props.date === props.today;
  const meta = [r ? minutesText(totalMinutes(r)) : '', p && p.servings ? 'serves ' + p.servings : '', tonight ? 'tonight' : ''].filter(Boolean).join(' · ');
  return html`<button data-day=${props.date} class=${'day' + (title ? '' : ' day-open') + (props.picked ? ' day-ready' : '') + (props.over ? ' day-over' : '') + (tonight ? ' day-today' : '')} onClick=${props.onTap}>
    <span class="day-date"><span>${tonight ? 'Today' : DOW[d.getDay()]}</span><b class="num">${d.getDate()}</b></span>
    ${title ? html`${r ? html`<${Photo} recipe=${r} class="photo-day" icon="var(--icon)" />` : html`<span class="photo photo-day photo-label"><${Icon} name="meals" /></span>`}
        <span class="stack spacer" style="gap:0.3rem;min-width:0"><span class="day-title">${title}</span>${withText ? html`<span class="day-with">with ${withText}</span>` : null}${meta ? html`<span class="small muted">${meta}</span>` : null}</span>
        ${props.picked ? html`<span class="small day-hint">Add or replace</span>` : html`<${Icon} name="chevronRight" size="var(--icon-s)" />`}`
      : html`<span class="spacer day-hint">${props.picked ? 'Tap to put ' + props.picked.title + ' here' : 'Tap to plan dinner'}</span><${Icon} name="plus" />`}
  </button>`;
}

/** One planned dinner: its dishes, and adding a side or dessert. */
function DinnerSheet(props) {
  const app = useApp();
  const [moving, setMoving] = useState(false);
  const [adding, setAdding] = useState(''); // '' | 'side' | 'dessert'
  const p = planFor(props.date);
  const extras = extrasFor(props.date);
  const undoable = (text, gone) => app.toast(text, 'Undo', () => restoreDishes(gone, app.memberId));
  const removeAll = () => {
    props.onClose();
    undoable('Taken off the plan', clearDinner(props.date, app.memberId));
  };
  const removeOne = (x) => {
    removeDish(x.plan, app.memberId);
    undoable(x.title + ' removed', [x.plan]);
  };
  if (adding) {
    return html`<${DinnerPicker} title=${adding === 'side' ? 'Add a side' : 'Add a dessert'} course=${adding} taken=${[p].concat(extras.map((x) => x.plan)).map((x) => x.recipe_id).filter(Boolean)}
      onPick=${(what) => { addExtra(props.date, what, adding, app.memberId); setAdding(''); }} onClose=${() => setAdding('')} />`;
  }
  if (moving) {
    const days = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => addDays(props.today, n)).filter((d) => d !== props.date);
    return html`<${Sheet} title="Move it to" onClose=${props.onClose}><div class="stack">
      ${days.map((d) => html`<button class="choice" key=${d} onClick=${() => { moveDinner(props.date, d, app.memberId); app.toast('Moved to ' + shortDate(dateOf(d))); props.onClose(); }}>
        <span class="spacer">${d === props.today ? 'Tonight' : shortDate(dateOf(d))}</span>
        <span class="small muted clip" style="font-weight:500">${planFor(d) ? 'Swaps with ' + planTitle(planFor(d)) : 'Open'}</span></button>`)}</div><//>`;
  }
  return html`<${Sheet} title=${props.date === props.today ? 'Tonight' : shortDate(dateOf(props.date))} onClose=${props.onClose}>
    <div class="stack">
      <${Dish} label="Main" title=${planTitle(p)} recipe=${planRecipe(p)} onClose=${props.onClose} />
      ${extras.map((x) => html`<${Dish} key=${x.plan.id} label=${x.course === 'side' ? 'Side' : 'Dessert'} title=${x.title} recipe=${x.recipe}
        onRemove=${() => removeOne(x)} onClose=${props.onClose} />`)}
    </div>
    <div class="row">
      <button class="btn btn-accent spacer" onClick=${() => setAdding('side')}><${Icon} name="plus" />Side</button>
      <button class="btn btn-accent spacer" onClick=${() => setAdding('dessert')}><${Icon} name="plus" />Dessert</button>
    </div>
    <div class="stack">
      <div class="row wrap">
        <button class="btn spacer" onClick=${props.onChange}>Change main</button>
        <button class="btn spacer" onClick=${() => setMoving(true)}>Move to another day</button>
      </div>
      <button class="btn btn-quiet btn-block" onClick=${removeAll}><${Icon} name="trash" />${extras.length ? 'Take the whole dinner off' : 'Take off the plan'}</button>
    </div>
  <//>`;
}

function Dish(props) {
  const r = props.recipe;
  const inside = html`
    ${r ? html`<${Photo} recipe=${r} class="photo-s" icon="var(--icon)" eager=${true} />` : html`<span class="photo photo-s photo-label"><${Icon} name="meals" /></span>`}
    <span class="stack spacer" style="gap:0.2rem;min-width:0"><span class="eyebrow">${props.label}</span><span class="day-title">${props.title}</span>
      ${r && recipeMeta(r) ? html`<span class="small muted clip" style="font-weight:500">${recipeMeta(r)}</span>` : null}</span>`;
  return html`<div class="dish">
    ${r ? html`<a class="dish-main" href=${'#/meals/recipe/' + r.id} onClick=${props.onClose}>${inside}<${Icon} name="chevronRight" size="var(--icon-s)" /></a>` : html`<div class="dish-main">${inside}</div>`}
    ${props.onRemove ? html`<button class="item-edit" aria-label=${'Remove ' + props.title} onClick=${props.onRemove}><${Icon} name="close" /></button>` : null}
  </div>`;
}
