// What the fridge shows when nobody's touched it for a while.
// The content drifts slowly so nothing burns into the screen; any touch wakes it.
import { html } from '../vendor.js';
import * as store from '../store.js';
import { planFor, planTitle, extrasText, addDays } from '../meals.js';
import { eventsOn, isAhead, timeOn } from '../calendar.js';
import { weather } from '../weather.js';
import { Icon } from './icons.js';
import { useNow, timeParts, longDate, ymd } from './hooks.js';

export function Ambient(props) {
  const now = useNow();
  const t = timeParts(now);
  const today = ymd(now);
  const extra = extrasText(today);
  const dinner = planTitle(planFor(today)) + (extra ? ' with ' + extra : '');
  const w = weather(now);
  // The next thing with a time today, else an all-day one, else tomorrow's first.
  const left = eventsOn(today).filter((e) => isAhead(e, now));
  const soon = left.filter((e) => !e.all_day)[0] || left[0];
  const next = soon || eventsOn(addDays(today, 1))[0];
  const nextDay = soon ? today : addDays(today, 1);
  const choresLeft = store.rows('Chores').filter((c) => c.active !== false && c.next_due && c.next_due <= today).length;
  return html`<button class="ambient" onClick=${props.onWake} aria-label="Wake the screen">
    <div class="ambient-inner">
      <div class="stack" style="gap:1rem">
        <span class="ambient-clock num">${t.time}</span>
        <span class="ambient-sub">${longDate(now)}</span>
        ${w && w.now ? html`<span class="ambient-sub row num"><${Icon} name=${w.now.icon} size="5rem" />${w.now.temp}° ${w.now.sky}</span>` : null}
      </div>
      ${next ? html`<div class="stack" style="gap:0.4rem">
        <span style="font-size:var(--fs-small);font-weight:600;color:#A9AEAB">${[soon ? 'Next' : 'Tomorrow', timeOn(next, nextDay) || 'all day'].join(', ')}</span>
        <span style="font-size:var(--fs-h2);font-weight:600">${next.title || 'Busy'}</span>
      </div>` : null}
      ${dinner ? html`<div class="stack" style="gap:0.4rem">
        <span style="font-size:var(--fs-small);font-weight:600;color:#A9AEAB">Tonight</span>
        <span style="font-size:var(--fs-h2);font-weight:600">${dinner}</span>
      </div>` : null}
      ${choresLeft ? html`<span style="font-size:var(--fs-h3);font-weight:600;color:#A9AEAB">${choresLeft} ${choresLeft === 1 ? 'chore' : 'chores'} left today</span>` : null}
    </div>
    <span class="ambient-hint">Touch anywhere to wake</span>
  </button>`;
}

export function Night(props) {
  const now = useNow();
  const t = timeParts(now);
  return html`<button class="night" onClick=${props.onWake} aria-label="Wake the screen">
    <div class="night-inner">
      <span class="night-clock num">${t.time}</span>
      <span class="night-sub">${longDate(now)}</span>
    </div>
  </button>`;
}
