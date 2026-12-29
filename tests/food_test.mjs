// Tests for the recipe reader (app/js/food.js) and "Add by link" (apps-script/Recipes.gs).
// Run: node tests/food_test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as F from '../app/js/food.js';

const show = (line, k) => { const d = F.displayIngredient(line, k || 1); return (d.qty + ' | ' + d.text).trim(); };
const buy = (line, k) => { const i = F.shoppingItems(line, k || 1)[0]; return i ? i.quantity + ' | ' + i.key : null; };

test('amounts and scaling', () => {
  const cases = [
    ['1 ½ pounds russet potatoes', 1, '1½ pounds | russet potatoes'],
    ['1 ½ pounds russet potatoes', 0.5, '¾ pound | russet potatoes'],
    ['1/2 cup milk', 3, '1½ cups | milk'],
    ['0.25 tsp salt', 2, '½ tsp | salt'],
    ['4-6 sheets phyllo dough', 2, '8–12 sheets | phyllo dough'],
    ['1 (6 ounce) can black olives', 2, '2 (6 oz) cans | black olives'],
    ['2 15-ounce cans cannellini beans, (drained)', 1, '2 (15 oz) cans | cannellini beans (drained)'],
    ['1 (10- to 12-ounce) bag frozen peas', 1, '1 (10 to 12 oz) bag | frozen peas'],
    ['1/4 cup plus 2 tbsp ketchup', 2, '½ cup plus 4 tbsp | ketchup'],
    ['1 stick (1/2 cup) butter, melted', 2, '2 sticks | (1 cup) butter, melted'],
    ['5.3 oz. Boursin', 2, '10.6 oz. | Boursin'],
    ['1/2 cup breadcrumbs (I like 4C)', 2, '1 cup | breadcrumbs (I like 4C)'],
    ['4 salmon fillets (about 6 ounces each)', 2, '8 | salmon fillets (about 6 ounces each)'],
    ['Kosher salt', 3, '| Kosher salt'],
    ['1 fresh ginger (1-inch knob, grated)', 2, '2 | fresh ginger (1-inch knob, grated)']
  ];
  cases.forEach((c) => assert.equal(show(c[0], c[1]), c[2]));
  assert.equal(F.displayIngredient('For serving:', 1).header, true);
});

test('shopping names and quantities', () => {
  const cases = [
    ['2 garlic cloves (minced)', '2 | garlic'],
    ['Juice of 1/2 lemon', '½ | lemon'],
    ['Juice of 2 lemons', '2 | lemon'],
    ['2 cups chopped fresh parsley (optional)', '2 cups | parsley'],
    ['1 pound boneless skinless chicken breast (cut into 1-inch cubes)', '1 lb | chicken breast'],
    ['salt and pepper, to taste', '| salt and pepper'],
    ['½ cup pickled sliced banana peppers (drained and chopped)', '½ cup | pickled sliced banana pepper'],
    ['4 1 lb thin boneless chicken cutlets', '4 (1 lb) | chicken cutlet']
  ];
  cases.forEach((c) => assert.equal(String(buy(c[0])).trim(), c[1]));
  assert.equal(buy('4 tablespoons water (divided)'), null);
  assert.equal(F.shoppingItems('1 tbsp olive oil\n2 tablespoons extra virgin olive oil\nOlive oil', 1).length, 1);
});

test('combining quantities', () => {
  const cases = [['1 lb', '8 oz', '1½ lb'], ['2 tbsp', '1 cup', '1⅛ cups'], ['1 can (15 oz)', '2 cans (15 oz)', '3 cans (15 oz)'], ['2 cups', '1 can', '2 cups + 1 can'],
    ['', '2', '2'], ['3', '', '3'], ['a few', 'a few', 'a few'], ['1 bunch', '1 bunch', '2 bunches'], ['1 tsp', '2 tsp', '1 tbsp']];
  cases.forEach((c) => assert.equal(F.addQuantities(c[0], c[1]), c[2]));
});

test('typed items', () => {
  assert.deepEqual(F.parseTyped('2 lb ground beef'), { name: 'Ground beef', quantity: '2 lb' });
  assert.deepEqual(F.parseTyped('paper towels'), { name: 'Paper towels', quantity: '' });
  assert.deepEqual(F.parseTyped('12 eggs'), { name: 'Eggs', quantity: '12' });
});

test('aisles', () => {
  const cases = { Lemons: 'produce', 'Ground beef': 'meat_seafood', 'Chicken broth': 'pantry', Parmesan: 'dairy_eggs', 'Peanut butter': 'pantry', 'Paper towels': 'household', "Ziggy's kibble": 'pet',
    'Frozen peas': 'frozen', 'Garlic powder': 'pantry', Garlic: 'produce', 'Hamburger buns': 'bakery', 'Jalapeño': 'produce', 'Green beans': 'produce', 'Egg noodles': 'pantry', Batteries: 'household', Widget: 'other' };
  Object.keys(cases).forEach((k) => assert.equal(F.guessAisle(k), 'ais_' + cases[k], k));
});

test('timers', () => {
  const t = (s) => F.findTimers(s).map((x) => x.name + ' ' + x.seconds).join(', ');
  assert.equal(t('Simmer about 12 to 16 minutes.'), 'Simmer 720');
  assert.equal(t('Bake for 1 hour and 15 minutes'), 'Bake 4500');
  assert.equal(t('Stir for 30 seconds, then simmer for 1 1/2 hours'), 'Stir 30, Simmer 5400');
  assert.equal(t('After 8 hours, drain the chicken.'), '');
  assert.equal(t('Refrigerate for up to 8 hours.'), '');
  assert.equal(t('Chill for 1 hour before serving.'), 'Chill 3600');
  assert.equal(t('Heat the oven to 425.'), '');
});

test('ingredients in a step', () => {
  const list = ['1 lb chicken breasts', '1 cup chicken broth', '2 tbsp butter', '1 tsp salt', '1 lemon'];
  assert.deepEqual(F.stepIngredients('Pour in the broth and simmer.', list), [1]);
  assert.deepEqual(F.stepIngredients('Return the chicken to the pan with the lemon.', list), [0, 4]);
});

test('reading a recipe page', () => {
  const src = fs.readFileSync(new URL('../apps-script/Recipes.gs', import.meta.url), 'utf8');
  const read = new Function(src + '\nreturn readRecipePage_;')();
  const ld = { '@graph': [{ '@type': 'WebPage' }, { '@type': ['Recipe'], name: 'Mac &amp; Cheese', image: [{ url: 'https://x.test/a.jpg' }], recipeYield: ['4', '4 servings'], prepTime: 'PT10M', totalTime: 'PT1H',
    recipeIngredient: ['1 lb&nbsp;pasta', '2 cups <b>cheddar</b>'], recipeInstructions: [{ '@type': 'HowToSection', name: 'Sauce', itemListElement: [{ '@type': 'HowToStep', text: 'Melt it.' }] }, { '@type': 'HowToStep', text: 'Bake.' }] }] };
  const r = read('<html><script type="application/ld+json">' + JSON.stringify(ld) + '</script></html>');
  assert.deepEqual(r, { title: 'Mac & Cheese', image_url: 'https://x.test/a.jpg', servings: 4, prep_min: 10, cook_min: 50, tags: '', ingredients: '1 lb pasta\n2 cups cheddar', steps: 'Melt it.\nBake.' });
  assert.equal(read('<html>No recipe</html>'), null);
});
