// Meals: the section tabs, and which screen each address shows.
//   #/meals                 dinner planner
//   #/meals/recipes         recipe box
//   #/meals/recipe/<id>     one recipe
//   #/meals/cook/<id>       Cook Mode (fills the screen; drawn by shell.js)
//   #/meals/add             add a recipe from a link or by hand
//   #/meals/edit/<id>       change a recipe
//   #/meals/grocery         grocery list
import { html } from '../vendor.js';
import * as store from '../store.js';
import { PlannerScreen } from './planner.js';
import { BrowseScreen } from './browse.js';
import { RecipeScreen } from './recipe.js';
import { AddRecipeScreen, EditRecipeScreen } from './recipe-edit.js';
import { GroceryScreen } from './grocery.js';

export function isCookRoute(route) { return /^meals\/cook\/./.test(route); }

export function MealsScreen(props) {
  const parts = props.route.split('/');
  const page = parts[1] || 'plan';
  if (page === 'recipe') return html`<${RecipeScreen} id=${parts[2]} />`;
  if (page === 'edit') return html`<${EditRecipeScreen} id=${parts[2]} />`;
  if (page === 'add') return html`<${AddRecipeScreen} />`;
  const left = store.rows('Grocery').filter((g) => !g.checked).length;
  const tab = (id, href, label) => html`<a href=${href} aria-current=${page === id ? 'page' : null}>${label}</a>`;
  return html`
    <nav class="seg" aria-label="Meals">
      ${tab('plan', '#/meals', 'Plan')}
      ${tab('recipes', '#/meals/recipes', 'Recipes')}
      ${tab('grocery', '#/meals/grocery', 'Grocery' + (left ? ' · ' + left : ''))}
    </nav>
    ${page === 'recipes' ? html`<${BrowseScreen} />` : page === 'grocery' ? html`<${GroceryScreen} />` : html`<${PlannerScreen} />`}
    <div class="fab-space"></div>`;
}
