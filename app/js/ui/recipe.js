// One recipe: photo, scaled ingredients to tick off, steps with timers, and what we thought of it.
import { html, useState, useEffect } from '../vendor.js';
import * as store from '../store.js';
import * as kitchen from '../kitchen.js';
import { displayIngredient, findTimers, formatAmount, lines, clockText } from '../food.js';
import { totalMinutes, minutesText, sourceName, isIncomplete, markCooked, addRecipe, addItems, onList, setPlan, planFor, planTitle, addDays, dateOf } from '../meals.js';
import { useApp, ymd, shortDate } from './hooks.js';
import { Icon } from './icons.js';
import { Sheet } from './sheets.js';
import { Photo, Stars, CourseSheet } from './food-bits.js';
import { QrCode } from './qr.js';
import { useTimers } from './timers.js';

const SCALES = [0.5, 1, 2, 3];

/** This device's place in a recipe: scale, ticked ingredients, current step. */
export function useCooking(id) {
  const [, tick] = useState(0);
  useEffect(() => kitchen.subscribe(() => tick((n) => n + 1)), []);
  return [kitchen.cooking(id), (fields) => kitchen.setCooking(id, fields)];
}

/** Starts a timer for a step, or shows it counting down. */
export function TimerButton(props) {
  const t = props.timer;
  const running = useTimers().find((x) => x.recipeId === props.recipe.id && x.step === props.step && x.seconds === t.seconds && !kitchen.isDone(x));
  if (running) {
    return html`<a class="btn timer-btn timer-on num" href=${'#/meals/cook/' + props.recipe.id} onClick=${(e) => e.stopPropagation()}>
      <${Icon} name="timer" />${t.name || 'Timer'} ${clockText(kitchen.secondsLeft(running))}</a>`;
  }
  return html`<button class="btn timer-btn num" onClick=${(e) => {
    e.stopPropagation();
    kitchen.startTimer({ recipeId: props.recipe.id, title: props.recipe.title, step: props.step, name: t.name, seconds: t.seconds });
  }}><${Icon} name="timer" />Start ${clockText(t.seconds)} timer</button>`;
}

export function RecipeScreen(props) {
  const app = useApp();
  const hub = app.mode === 'hub';
  const r = store.row('Recipes', props.id);
  const [cook, setCook] = useCooking(props.id);
  const [planning, setPlanning] = useState(false);
  const [basics, setBasics] = useState([]);

  if (!r || r.deleted) {
    return html`<${BackLink} /><div class="empty"><h1 class="h2">That recipe isn't in the box</h1>
      <p class="muted">It may have been removed, or it hasn't reached this device yet.</p>
      <a class="btn btn-ink" href="#/meals/recipes">All recipes</a></div>`;
  }

  const ingredients = lines(r.ingredients);
  const steps = lines(r.steps);
  const items = ingredients.filter((l) => !/:$/.test(l));
  const have = cook.have.filter((l) => items.indexOf(l) !== -1);
  const servings = Number(r.servings) || 0;
  const source = sourceName(r);
  const listed = onList(r.id);
  const favorite = () => store.save('Recipes', { id: r.id, favorite: !r.favorite }, app.memberId);
  const tickItem = (l) => setCook({ have: have.indexOf(l) === -1 ? have.concat([l]) : have.filter((x) => x !== l) });
  const addToList = () => {
    const res = addRecipe(r, cook.mult, have, app.memberId);
    setBasics(res.staples);
    app.toast(res.added ? res.added + (res.added === 1 ? ' item' : ' items') + ' added to the grocery list' : 'Nothing else to buy');
  };

  return html`
    <div class="row">
      <${BackLink} />
      <span class="spacer"></span>
      <a class="icon-btn" href=${'#/meals/edit/' + r.id} aria-label="Edit recipe"><${Icon} name="edit" /></a>
      <button class="icon-btn" aria-label="Favorite" aria-pressed=${r.favorite ? 'true' : 'false'} onClick=${favorite}
        style=${r.favorite ? 'color:var(--amber-mark)' : ''}><${Icon} name="star" fill=${!!r.favorite} /></button>
    </div>
    <${Photo} recipe=${r} class="photo-l" eager=${true} />
    <h1 class="h1 recipe-title">${r.title}</h1>
    <div class="facts">
      ${totalMinutes(r) ? html`<div><span class="eyebrow">Total</span><b>${minutesText(totalMinutes(r))}</b></div>` : null}
      ${servings ? html`<div><span class="eyebrow">Serves</span><b>${formatAmount(servings * cook.mult)}</b></div>` : null}
      ${r.times_cooked ? html`<div><span class="eyebrow">Cooked</span><b>${r.times_cooked}×${r.last_cooked ? ', last ' + shortDate(dateOf(r.last_cooked)) : ''}</b></div>` : null}
      ${source ? html`<div><span class="eyebrow">Source</span>${hub ? html`<b>${source}</b>` : html`<a href=${r.source_url} target="_blank" rel="noopener noreferrer"><b>${source}</b></a>`}</div>` : null}
    </div>

    ${isIncomplete(r) ? html`<div class="empty">
        <span class="empty-icon"><${Icon} name="edit" size="calc(var(--icon) * 1.5)" /></span>
        <h2 class="h2">This one still needs its details</h2>
        <p class="muted" style="max-width:32em">${source ? 'The original page wouldn\'t share its ingredients and steps. Open it on a phone, then copy them in.' : 'Add the ingredients and steps to cook from it here.'}</p>
        <a class="btn btn-accent" href=${'#/meals/edit/' + r.id}><${Icon} name="edit" />Fill it in</a>
      </div>` : html`
      <div class="row wrap">
        ${steps.length ? html`<a class="btn btn-accent spacer" href=${'#/meals/cook/' + r.id}><${Icon} name="play" fill=${true} />Cook Mode</a>` : null}
        <button class="btn spacer" onClick=${() => setPlanning(true)}><${Icon} name="calendar" />Plan it</button>
        ${items.length ? html`<button class="btn spacer" onClick=${addToList}><${Icon} name=${listed ? 'check' : 'cart'} />${listed ? 'On the list · add again' : 'Add to list'}</button>` : null}
      </div>
      ${basics.length ? html`<div class="card basics"><span style="font-weight:600">Need any of these basics too?</span>
        <div class="chips">${basics.map((b) => html`<button class="chip" key=${b.key} onClick=${() => {
          addItems([b], r.id, app.memberId);
          setBasics(basics.filter((x) => x !== b));
        }}><${Icon} name="plus" size="var(--icon-s)" />${b.name}</button>`)}</div></div>` : null}`}

    ${items.length ? html`<section class="card">
      <div class="card-head"><h2 class="h2">Ingredients</h2><span class="small muted">${have.length} of ${items.length} gathered</span></div>
      <div class="seg" role="group" aria-label="Scale the recipe">
        ${SCALES.map((k) => html`<button aria-selected=${cook.mult === k ? 'true' : 'false'} aria-pressed=${cook.mult === k ? 'true' : 'false'} onClick=${() => setCook({ mult: k })}>${formatAmount(k)}×</button>`)}
      </div>
      <div>
        ${ingredients.map((l, i) => {
          const d = displayIngredient(l, cook.mult);
          if (d.header) return html`<h3 class="h3 ing-head" key=${i}>${d.text}</h3>`;
          const on = have.indexOf(l) !== -1;
          return html`<button class="ing" key=${i} role="checkbox" aria-checked=${on ? 'true' : 'false'} onClick=${() => tickItem(l)}>
            <span class="tick">${on ? html`<${Icon} name="check" size="70%" stroke="3" />` : null}</span>
            <span>${d.qty ? html`<b class="num">${d.qty}</b> ` : null}${d.text}</span></button>`;
        })}
      </div>
    </section>` : null}

    ${steps.length ? html`<section class="card">
      <div class="card-head"><h2 class="h2">Steps</h2><span class="small muted">Tap a step to mark your place</span></div>
      ${cook.mult !== 1 ? html`<p class="small muted">Amounts written inside the steps are for the original recipe.</p>` : null}
      <ol class="steps">
        ${steps.map((s, i) => html`<li key=${i} class=${'step' + (i === cook.step ? ' step-now' : i < cook.step ? ' step-past' : '')}>
          <button class="step-text" aria-current=${i === cook.step ? 'step' : null} onClick=${() => setCook({ step: i })}>
            <span class="step-n num">${i + 1}</span><span>${s}</span></button>
          ${findTimers(s).length ? html`<div class="row wrap step-timers">${findTimers(s).map((t) => html`<${TimerButton} key=${t.seconds} recipe=${r} step=${i} timer=${t} />`)}</div>` : null}
        </li>`)}
      </ol>
    </section>` : null}

    ${hub && r.source_url ? html`<section class="card row" style="flex-direction:row;gap:var(--gap)">
      <${QrCode} text=${r.source_url} size="20rem" label=${'QR code for the original recipe at ' + source} />
      <div class="stack"><h2 class="h2">Open the original on your phone</h2><span class="muted">Point your camera at the code. ${source}</span></div>
    </section>` : null}

    <${WeMadeThis} recipe=${r} app=${app} />
    ${planning ? html`<${PlanSheet} recipe=${r} mult=${cook.mult} onClose=${() => setPlanning(false)} />` : null}
    <div class="fab-space"></div>`;
}

export function BackLink() {
  return html`<a class="btn back" href="#/meals/recipes"><${Icon} name="back" />All recipes</a>`;
}

function WeMadeThis(props) {
  const r = props.recipe;
  const app = props.app;
  const today = ymd(new Date());
  const [note, setNote] = useState(r.notes || '');
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (!dirty) setNote(r.notes || ''); }, [r.notes]);
  const save = () => {
    if (!dirty) return;
    setDirty(false);
    if (note.trim() !== String(r.notes || '')) { store.save('Recipes', { id: r.id, notes: note.trim() }, app.memberId); app.toast('Note saved'); }
  };
  return html`<section class="card" id="made">
    <div class="card-head"><h2 class="h2">We made this</h2>
      ${r.last_cooked === today
        ? html`<span class="small" style="color:var(--green);font-weight:700">Cooked today</span>`
        : html`<button class="btn btn-small" onClick=${() => { markCooked(r, today, app.memberId); app.toast('Marked as cooked today'); }}>We cooked it today</button>`}</div>
    <${Stars} value=${r.rating} onChange=${(n) => store.save('Recipes', { id: r.id, rating: n || '' }, app.memberId)} />
    <div class="field"><label for="r-note">Family note</label>
      <textarea id="r-note" class="input area" rows="2" placeholder="Next time, use less salt" value=${note}
        onInput=${(e) => { setNote(e.target.value); setDirty(true); }} onBlur=${save}></textarea></div>
  </section>`;
}

function PlanSheet(props) {
  const app = useApp();
  const r = props.recipe;
  const today = ymd(new Date());
  const days = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => addDays(today, n));
  const servings = props.mult !== 1 && Number(r.servings) ? Number(r.servings) * props.mult : '';
  const [joining, setJoining] = useState('');
  if (joining) {
    return html`<${CourseSheet} recipe=${r} date=${joining} servings=${servings} when=${joining === today ? 'Tonight' : shortDate(dateOf(joining))}
      onDone=${(text, undo) => { app.toast(text, undo ? 'Undo' : undefined, undo); props.onClose(); }} onClose=${props.onClose} />`;
  }
  return html`<${Sheet} title="Which night?" onClose=${props.onClose}>
    <div class="stack">${days.map((d, i) => {
      const there = planTitle(planFor(d));
      return html`<button class="choice" key=${d} onClick=${() => {
        if (there) { setJoining(d); return; }
        setPlan(d, { recipe_id: r.id, servings: servings }, app.memberId);
        app.toast('Planned for ' + (i === 0 ? 'tonight' : shortDate(dateOf(d))));
        props.onClose();
      }}><span class="spacer">${i === 0 ? 'Tonight' : i === 1 ? 'Tomorrow' : shortDate(dateOf(d))}</span>
        <span class="small muted clip" style="font-weight:500">${there ? 'With ' + there : 'Open'}</span></button>`;
    })}</div>
  <//>`;
}
