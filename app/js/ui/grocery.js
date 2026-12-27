// The shared grocery list, grouped by aisle. Checked items stay put (crossed out)
// so nothing jumps under your thumb in the store.
import { html, useState } from '../vendor.js';
import * as store from '../store.js';
import { aisles, groceryAisle, addTyped, addItems, checkItem, clearChecked, putBack, suggestItems, remember, splitList } from '../meals.js';
import { useApp } from './hooks.js';
import { Icon } from './icons.js';
import { Sheet } from './sheets.js';

export function GroceryScreen() {
  const app = useApp();
  const hub = app.mode === 'hub';
  const [text, setText] = useState('');
  const [editing, setEditing] = useState('');
  const items = store.rows('Grocery');
  const left = items.filter((g) => !g.checked).length;
  const inCart = items.length - left;

  const known = aisles();
  const groups = known.map((a) => ({ aisle: a, items: [] }));
  const other = { aisle: { id: 'other', name: 'Everything else' }, items: [] };
  items.forEach((g) => {
    const id = groceryAisle(g);
    (groups.find((x) => x.aisle.id === id) || other).items.push(g);
  });
  const shown = groups.concat([other]).filter((g) => g.items.length);
  shown.forEach((g) => g.items.sort((a, b) => String(a.name).localeCompare(b.name)));

  const submit = (e) => {
    e.preventDefault();
    if (addTyped(text, app.memberId)) setText('');
  };
  const clear = () => {
    const done = clearChecked(app.memberId);
    app.toast(done.length + (done.length === 1 ? ' item' : ' items') + ' cleared', 'Undo', () => putBack(done, app.memberId));
  };
  const suggestions = suggestItems(text, 5);

  return html`
    <div class="title-row">
      <div class="stack" style="gap:0.6rem"><h1 class="h1">Grocery list</h1>
        <span class="muted">${left} to get${inCart ? ' · ' + inCart + ' in the cart' : ''}${hub ? ' · shared live with phones' : ' · grouped by aisle'}</span></div>
      ${inCart ? html`<button class="btn" onClick=${clear}>Clear checked</button>` : null}
    </div>
    <form class="row" onSubmit=${submit}>
      <input class="input spacer" aria-label="Add an item" placeholder="Add an item, e.g. 2 lb ground beef" autocomplete="off" enterkeyhint="done"
        value=${text} onInput=${(e) => setText(e.target.value)} />
      <button class="icon-btn add-btn" type="submit" aria-label="Add to the list" disabled=${!text.trim()}><${Icon} name="plus" /></button>
    </form>
    ${suggestions.length ? html`<div class="chips">${suggestions.map((c) => html`<button class="chip" key=${c.id} onClick=${() => {
      addItems([{ name: c.name.charAt(0).toUpperCase() + c.name.slice(1), quantity: '' }], '', app.memberId);
      setText('');
    }}><${Icon} name="plus" size="var(--icon-s)" />${c.name}</button>`)}</div>` : null}
    ${shown.length ? html`<div class="aisles">${shown.map((g) => html`<section class="card aisle" key=${g.aisle.id}>
        <h2 class="h3">${g.aisle.name}</h2>
        ${g.items.map((i) => html`<${Item} key=${i.id} item=${i} onEdit=${() => setEditing(i.id)} />`)}
      </section>`)}</div>`
      : html`<div class="empty"><span class="empty-icon"><${Icon} name="cart" size="calc(var(--icon) * 1.5)" /></span>
          <h2 class="h2">Nothing to buy</h2><p class="muted">Type an item above, or open a recipe and tap Add to list.</p>
          <a class="btn" href="#/meals/recipes">Browse recipes</a></div>`}
    ${editing && store.row('Grocery', editing) ? html`<${EditItem} item=${store.row('Grocery', editing)} aisles=${known} onClose=${() => setEditing('')} />` : null}`;
}

function Item(props) {
  const app = useApp();
  const g = props.item;
  const from = splitList(g.recipe_ids).map((id) => store.row('Recipes', id)).filter(Boolean).map((r) => r.title);
  const by = !from.length && g.updated_by ? store.row('Members', g.updated_by) : null;
  return html`<div class=${'item' + (g.checked ? ' item-done' : '')}>
    <button class="item-main" role="checkbox" aria-checked=${g.checked ? 'true' : 'false'} onClick=${() => checkItem(g, !g.checked, app.memberId)}>
      <span class="tick">${g.checked ? html`<${Icon} name="check" size="70%" stroke="3" />` : null}</span>
      <span class="stack spacer" style="gap:0.2rem;min-width:0">
        <span class="item-name">${g.name}${g.quantity ? html` <span class="muted item-qty">${g.quantity}</span>` : null}</span>
        ${from.length ? html`<span class="item-from clip" style="color:var(--green)">${from.join(', ')}</span>`
          : by && !g.checked ? html`<span class="item-from clip muted"><span class="by-dot" style=${'background:' + (by.color || 'var(--faint)')}></span>${by.name}</span>` : null}
      </span>
    </button>
    <button class="item-edit" aria-label=${'Edit ' + g.name} onClick=${props.onEdit}><${Icon} name="edit" size="var(--icon-s)" /></button>
  </div>`;
}

function EditItem(props) {
  const app = useApp();
  const g = props.item;
  const [name, setName] = useState(g.name);
  const [qty, setQty] = useState(g.quantity || '');
  const [aisle, setAisle] = useState(groceryAisle(g));
  const save = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    const next = { id: g.id, name: name.trim(), quantity: qty.trim(), aisle_id: aisle };
    store.save('Grocery', next, app.memberId);
    if (aisle !== groceryAisle(g)) remember(Object.assign({}, g, next), false, app.memberId);
    props.onClose();
  };
  const remove = () => {
    store.remove('Grocery', g.id, app.memberId);
    app.toast(g.name + ' removed', 'Undo', () => putBack([g], app.memberId));
    props.onClose();
  };
  return html`<${Sheet} title="Edit item" onClose=${props.onClose}>
    <form class="stack" style="gap:var(--gap)" onSubmit=${save}>
      <div class="field"><label for="i-name">Item</label><input id="i-name" class="input" value=${name} onInput=${(e) => setName(e.target.value)} autocomplete="off" required /></div>
      <div class="field"><label for="i-qty">How much</label><input id="i-qty" class="input" value=${qty} onInput=${(e) => setQty(e.target.value)} placeholder="2 lb" autocomplete="off" /></div>
      <div class="field"><label>Aisle (remembered for next time)</label>
        <div class="chips">${props.aisles.map((a) => html`<button type="button" class="chip" key=${a.id} aria-pressed=${aisle === a.id ? 'true' : 'false'} onClick=${() => setAisle(a.id)}>${a.name}</button>`)}</div></div>
      <div class="row"><button type="button" class="btn spacer" onClick=${remove}><${Icon} name="trash" />Remove</button>
        <button type="submit" class="btn btn-accent spacer" disabled=${!name.trim()}>Save</button></div>
    </form>
  <//>`;
}
