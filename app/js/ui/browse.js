// Recipe Box: search, filter and browse every recipe, or let the hub pick dinner.
import { html, useState, useEffect, useLayoutEffect } from '../vendor.js';
import { recipes, allTags, splitList, isDinner, isIncomplete, addDays, setPlan, planFor } from '../meals.js';
import { useApp, ymd } from './hooks.js';
import { Icon } from './icons.js';
import { Sheet } from './sheets.js';
import { Photo, recipeMeta, searchRecipes } from './food-bits.js';

const PAGE = 24;
// Remembered while the app is open, so coming back from a recipe lands where you left off.
const kept = { q: '', filter: 'all', count: PAGE, scroll: 0 };

export function BrowseScreen() {
  const app = useApp();
  const [q, setQ] = useState(kept.q);
  const [filter, setFilter] = useState(kept.filter);
  const [count, setCount] = useState(kept.count);
  const [picking, setPicking] = useState(false);
  const everything = recipes();
  const incomplete = everything.filter(isIncomplete).length;

  const inFilter = everything.filter((r) => (filter === 'all' ? true
    : filter === 'favorites' ? r.favorite === true
      : filter === 'incomplete' ? isIncomplete(r)
        : splitList(r.tags).indexOf(filter) !== -1));
  const sorted = inFilter.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || String(a.title).localeCompare(b.title));
  const list = searchRecipes(sorted, q);

  useEffect(() => { Object.assign(kept, { q: q, filter: filter, count: count }); }, [q, filter, count]);
  useLayoutEffect(() => {
    const main = document.getElementById('main');
    main.scrollTop = kept.scroll;
    const onScroll = () => {
      kept.scroll = main.scrollTop;
      if (main.scrollTop + main.clientHeight * 2 > main.scrollHeight) setCount((c) => (c < recipes().length ? c + PAGE : c));
    };
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => main.removeEventListener('scroll', onScroll);
  }, []);

  const choose = (f) => { setFilter(f); setCount(PAGE); };
  const chip = (id, label, icon) => html`<button class="chip" key=${id} aria-pressed=${filter === id ? 'true' : 'false'} onClick=${() => choose(filter === id ? 'all' : id)}>
    ${icon ? html`<${Icon} name=${icon} size="var(--icon-s)" />` : null}${label}</button>`;
  const heading = q.trim() ? list.length + (list.length === 1 ? ' match' : ' matches')
    : filter === 'all' ? 'Recently added' : filter === 'favorites' ? 'Favorites' : filter === 'incomplete' ? 'Need details' : filter;

  return html`
    <div class="title-row">
      <div class="stack" style="gap:0.6rem">
        <h1 class="h1">Recipe Box</h1>
        <span class="muted">${everything.length} ${everything.length === 1 ? 'recipe' : 'recipes'}</span>
      </div>
      <button class="btn btn-ink" onClick=${() => setPicking(true)} disabled=${!everything.length}><${Icon} name="dice" />What's for dinner?</button>
    </div>
    <div class="row">
      <div class="search spacer"><${Icon} name="search" />
        <input class="input" type="search" aria-label="Search recipes" placeholder="Search recipes or ingredients…" value=${q}
          onInput=${(e) => { setQ(e.target.value); setCount(PAGE); }} /></div>
      <a class="icon-btn" href="#/meals/add" aria-label="Add a recipe"><${Icon} name="plus" /></a>
    </div>
    <div class="chips chips-scroll" role="group" aria-label="Filter">
      ${chip('all', 'All')}
      ${chip('favorites', 'Favorites', 'star')}
      ${allTags().map((t) => chip(t.tag, t.tag))}
      ${incomplete ? chip('incomplete', 'Need details · ' + incomplete, 'edit') : null}
    </div>
    <h2 class="h2">${heading}</h2>
    ${list.length
      ? html`<div class="tiles">${list.slice(0, count).map((r) => html`<${Tile} key=${r.id} recipe=${r} />`)}</div>`
      : html`<${Nothing} filter=${filter} q=${q.trim()} total=${everything.length} onReset=${() => { setQ(''); choose('all'); }} />`}
    ${picking ? html`<${DinnerIdea} pool=${filter === 'all' ? everything.filter(isDinner) : inFilter} onClose=${() => setPicking(false)} app=${app} />` : null}`;
}

function Tile(props) {
  const r = props.recipe;
  return html`<a class="tile" href=${'#/meals/recipe/' + r.id}>
    <span class="tile-photo"><${Photo} recipe=${r} />
      ${r.favorite ? html`<span class="tile-star" aria-label="Favorite"><${Icon} name="star" fill=${true} size="var(--icon-s)" /></span>` : null}</span>
    <span class="tile-title">${r.title}</span>
    <span class="tile-tags">${isIncomplete(r) ? html`<span style="color:var(--amber-ink)">Needs details</span>` : splitList(r.tags).slice(0, 3).join(' · ')}</span>
  </a>`;
}

function Nothing(props) {
  if (!props.total) {
    return html`<div class="empty"><span class="empty-icon"><${Icon} name="meals" size="calc(var(--icon) * 1.5)" /></span>
      <h2 class="h2">Your recipe box is empty</h2>
      <p class="muted">Add one from a link, or type in a family favorite.</p>
      <a class="btn btn-accent" href="#/meals/add"><${Icon} name="plus" />Add a recipe</a></div>`;
  }
  const favorites = props.filter === 'favorites' && !props.q;
  return html`<div class="empty"><span class="empty-icon"><${Icon} name=${favorites ? 'star' : 'search'} size="calc(var(--icon) * 1.5)" /></span>
    <h2 class="h2">${favorites ? 'No favorites yet' : 'Nothing matches'}</h2>
    <p class="muted">${favorites ? 'Tap the star on a recipe you love and it shows up here.' : 'Try a different word, or an ingredient you have on hand.'}</p>
    <button class="btn" onClick=${props.onReset}>Show all recipes</button></div>`;
}

function DinnerIdea(props) {
  const app = props.app;
  const today = ymd(new Date());
  const recent = addDays(today, -10);
  const fresh = props.pool.filter((r) => !isIncomplete(r) && !(r.last_cooked && r.last_cooked > recent));
  const pool = fresh.length ? fresh : props.pool;
  const pick = (not) => {
    const others = pool.filter((r) => r.id !== not);
    const from = others.length ? others : pool;
    return from.length ? from[Math.floor(Math.random() * from.length)] : null;
  };
  const [r, setR] = useState(() => pick(''));
  const tonight = planFor(today);
  return html`<${Sheet} title="How about…" onClose=${props.onClose}>
    ${r ? html`
      <a class="idea" key=${r.id} href=${'#/meals/recipe/' + r.id} onClick=${props.onClose}>
        <${Photo} recipe=${r} class="photo-l" eager=${true} />
        <span class="h1">${r.title}</span>
        <span class="muted">${recipeMeta(r)}</span>
      </a>
      <div class="row wrap">
        <button class="btn spacer" onClick=${() => setR(pick(r.id))}><${Icon} name="dice" />Something else</button>
        <button class="btn btn-accent spacer" onClick=${() => { setPlan(today, { recipe_id: r.id }, app.memberId); app.toast(r.title + ' is tonight\'s dinner'); props.onClose(); }}>
          ${tonight ? 'Make it tonight instead' : 'Make it tonight'}</button>
      </div>` : html`<p class="muted">No recipes here to pick from.</p>`}
  <//>`;
}
