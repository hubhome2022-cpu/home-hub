// Running timers wherever you are in the app: a pill in the status bar, and a
// full alert when one finishes.
import { html, useState, useEffect } from '../vendor.js';
import * as kitchen from '../kitchen.js';
import { clockText } from '../food.js';
import { Icon } from './icons.js';

/** Re-renders when timers change, and four times a second while any are running. */
export function useTimers() {
  const [, tick] = useState(0);
  useEffect(() => {
    const go = () => tick((n) => n + 1);
    const off = kitchen.subscribe(go);
    const t = setInterval(() => { if (kitchen.anyRunning()) go(); }, 250);
    return () => { off(); clearInterval(t); };
  }, []);
  return kitchen.allTimers();
}

export function TimerPill() {
  const timers = useTimers().filter((t) => !kitchen.isDone(t)).sort((a, b) => kitchen.secondsLeft(a) - kitchen.secondsLeft(b));
  const t = timers[0];
  if (!t) return null;
  const inside = html`<${Icon} name=${t.endsAt ? 'timer' : 'pause'} size="var(--icon-s)" />
    <span class="num">${clockText(kitchen.secondsLeft(t))}</span>${timers.length > 1 ? html`<span>+${timers.length - 1}</span>` : null}`;
  const label = (t.name || 'Timer') + ', ' + clockText(kitchen.secondsLeft(t)) + ' left. Open Cook Mode.';
  return html`<a class="pill timer-pill" aria-label=${label} href=${'#/meals/cook/' + t.recipeId}>${inside}</a>`;
}

export function TimerAlert() {
  const done = useTimers().filter(kitchen.isDone);
  if (!done.length) return null;
  return html`<div class="timer-alert" role="alertdialog" aria-label="Timer finished">
    ${done.map((t) => html`<div class="timer-alert-row" key=${t.id}>
      <span class="timer-alert-icon"><${Icon} name="timer" size="calc(var(--icon) * 1.3)" /></span>
      <div class="stack spacer" style="gap:0.4rem;min-width:0">
        <span class="h2">${t.name || 'Timer'} is done</span>
        ${t.title ? html`<span class="small clip" style="opacity:0.85">${t.title}</span>` : null}
      </div>
      <button class="btn timer-alert-btn" onClick=${() => kitchen.addMinute(t.id)}>+1 min</button>
      <button class="btn timer-alert-stop" onClick=${() => kitchen.stopTimer(t.id)}>Stop</button>
    </div>`)}
  </div>`;
}
