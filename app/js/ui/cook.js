// Cook Mode: one step at a time in very large type, with its ingredients and timers.
// Always dark, fills the screen, and keeps it awake.
import { html, useState, useEffect, useRef } from '../vendor.js';
import * as store from '../store.js';
import * as kitchen from '../kitchen.js';
import { keepAwake } from '../device.js';
import { displayIngredient, findTimers, stepIngredients, shoppingName, parseIngredient, groceryKey, lines, clockText } from '../food.js';
import { markCooked, dishesFor, planRecipe } from '../meals.js';
import { useApp, ymd } from './hooks.js';
import { Icon } from './icons.js';
import { useCooking } from './recipe.js';
import { useTimers } from './timers.js';

const PRESETS = [1, 3, 5, 10, 15, 20, 30, 45, 60];

export function CookMode(props) {
  const app = useApp();
  const r = store.row('Recipes', props.id);
  const steps = r && !r.deleted ? lines(r.steps) : [];
  const [cook, setCook] = useCooking(props.id);
  const [awake, setAwake] = useState(false);
  const [adding, setAdding] = useState(false);
  const body = useRef(null);
  const timers = useTimers().filter((t) => !kitchen.isDone(t));
  const at = Math.min(cook.step, Math.max(0, steps.length - 1));
  const last = at === steps.length - 1;
  const exit = '#/meals/recipe/' + props.id;

  useEffect(() => {
    let on = true;
    keepAwake(true).then((ok) => { if (on) setAwake(ok); });
    return () => { on = false; if (app.mode !== 'hub') keepAwake(false); };
  }, []);

  const go = (n) => {
    setCook({ step: Math.max(0, Math.min(steps.length - 1, n)) });
    setAdding(false);
    if (body.current) body.current.scrollTop = 0;
  };
  const finish = () => {
    markCooked(r, ymd(new Date()), app.memberId);
    kitchen.setCooking(props.id, null);
    app.toast('Enjoy! How was it?');
    location.hash = exit;
    setTimeout(() => { const el = document.getElementById('made'); if (el) el.scrollIntoView({ block: 'center' }); }, 60);
  };
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight' && !last) go(at + 1);
      if (e.key === 'ArrowLeft') go(at - 1);
      if (e.key === 'Escape') location.hash = exit;
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [at, last]);

  if (!steps.length) {
    return html`<div class="cook"><div class="cook-body" style="justify-content:center;align-items:center;text-align:center">
      <h1 class="h1">No steps to cook from</h1><a class="btn" href=${r ? exit : '#/meals/recipes'}>Go back</a></div></div>`;
  }

  const text = steps[at];
  const all = lines(r.ingredients);
  const chips = stepChips(text, all, cook.mult);
  const found = findTimers(text);
  const mine = timers.filter((t) => t.recipeId === r.id && t.step === at);
  const waiting = found.filter((f) => !mine.some((t) => t.seconds === f.seconds));
  const elsewhere = timers.filter((t) => mine.indexOf(t) === -1);
  // The rest of tonight's dinner, to hop between while everything cooks.
  const tonight = dishesFor(ymd(new Date())).map(planRecipe).filter((x) => x && lines(x.steps).length);
  const others = tonight.some((x) => x.id === r.id) ? tonight.filter((x) => x.id !== r.id) : [];
  const start = (seconds, name) => {
    kitchen.startTimer({ recipeId: r.id, title: r.title, step: at, name: name, seconds: seconds });
    setAdding(false);
  };
  const size = text.length > 420 ? 'cook-xs' : text.length > 240 ? 'cook-s' : text.length > 130 ? 'cook-m' : '';

  return html`<div class="cook">
    <header class="cook-head">
      <a class="btn cook-btn" href=${exit}><${Icon} name="close" />Exit</a>
      <span class="cook-title clip">${r.title}</span>
      ${awake ? html`<span class="cook-awake"><${Icon} name="sun" size="var(--icon-s)" />Screen on</span>` : null}
    </header>
    <div class="cook-progress" aria-hidden="true">${steps.map((_, i) => html`<span class=${i < at ? 'past' : i === at ? 'now' : ''}></span>`)}</div>
    <div class="cook-body" ref=${body}>
      <span class="cook-count" aria-live="polite">Step ${at + 1} of ${steps.length}</span>
      <p class=${'cook-text ' + size}>${text}</p>
      ${chips.length ? html`<div class="stack"><span class="cook-label">For this step</span>
        <div class="chips">${chips.map((c) => html`<span class="cook-chip" key=${c.name}>${c.qty ? html`<b class="num">${c.qty}</b> ` : null}${c.name}</span>`)}</div>
        ${cook.mult !== 1 ? html`<span class="cook-label">Amounts here are scaled. Any written in the step are for the original recipe.</span>` : null}</div>` : null}
      ${mine.map((t) => html`<div class="cook-timer" key=${t.id}>
        <div class="stack" style="gap:0.4rem"><span class="cook-label">${t.name || 'Timer'}</span><span class="cook-clock num" role="timer">${clockText(kitchen.secondsLeft(t))}</span></div>
        <div class="stack cook-controls">
          ${t.endsAt
            ? html`<button class="btn cook-btn" onClick=${() => kitchen.pauseTimer(t.id)}><${Icon} name="pause" />Pause</button>`
            : html`<button class="btn cook-start" onClick=${() => kitchen.resumeTimer(t.id)}><${Icon} name="play" fill=${true} />Resume</button>`}
          <div class="row"><button class="btn cook-btn spacer" onClick=${() => kitchen.addMinute(t.id)}>+1 min</button>
            <button class="btn cook-btn" aria-label="Remove timer" onClick=${() => kitchen.stopTimer(t.id)}><${Icon} name="trash" /></button></div>
        </div></div>`)}
      ${waiting.map((f) => html`<div class="cook-timer" key=${f.seconds}>
        <div class="stack" style="gap:0.4rem"><span class="cook-label">${f.name || 'Timer'} · ${f.label}</span><span class="cook-clock num">${clockText(f.seconds)}</span></div>
        <button class="btn cook-start" onClick=${() => start(f.seconds, f.name)}><${Icon} name="play" fill=${true} />Start</button></div>`)}
      ${adding
        ? html`<div class="chips">${PRESETS.map((m) => html`<button class="chip cook-preset" onClick=${() => start(m * 60, m + ' min timer')}>${m} min</button>`)}</div>`
        : html`<button class="btn cook-btn cook-add" onClick=${() => setAdding(true)}><${Icon} name="timer" />${found.length ? 'Another timer' : 'Set a timer'}</button>`}
      ${others.length ? html`<div class="stack"><span class="cook-label">Also for tonight</span><div class="chips">
        ${others.map((x) => html`<a class="chip cook-preset" style="text-decoration:none" key=${x.id} href=${'#/meals/cook/' + x.id}><${Icon} name="meals" size="var(--icon-s)" />${x.title}</a>`)}</div></div>` : null}
      ${elsewhere.length ? html`<div class="stack"><span class="cook-label">Also running</span><div class="chips">
        ${elsewhere.map((t) => html`<button class="chip cook-preset num" key=${t.id} onClick=${() => { if (t.recipeId === r.id) go(t.step); else location.hash = '#/meals/cook/' + t.recipeId; }}>
          <${Icon} name="timer" size="var(--icon-s)" />${t.name || 'Timer'} ${clockText(kitchen.secondsLeft(t))}</button>`)}</div></div>` : null}
    </div>
    <footer class="cook-foot">
      <button class="btn cook-btn" disabled=${at === 0} onClick=${() => go(at - 1)}><${Icon} name="back" />Back</button>
      ${last ? html`<button class="btn cook-next" onClick=${finish}><${Icon} name="check" stroke="3" />Finish</button>`
        : html`<button class="btn cook-next" onClick=${() => go(at + 1)}>Next step<${Icon} name="chevronRight" /></button>`}
    </footer>
  </div>`;
}

/** The step's ingredients as chips. One used in several places is shown once, without an amount. */
function stepChips(text, all, mult) {
  const out = [];
  stepIngredients(text, all).forEach((i) => {
    const name = shoppingName(parseIngredient(all[i]));
    const key = groceryKey(name);
    const twin = out.find((c) => c.key === key);
    if (twin) { twin.qty = ''; return; }
    out.push({ key: key, name: name, qty: displayIngredient(all[i], mult).qty });
  });
  return out;
}
