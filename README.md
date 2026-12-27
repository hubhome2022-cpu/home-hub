# Home Hub

A family home hub for a Samsung Family Hub fridge screen and our phones: calendar, meals and recipes, chores and projects, fitness, and smart-home devices. It's built to feel like a commercial smart display: instant, calm, glanceable across the kitchen, and it keeps working offline.

| Folder | What's in it |
|---|---|
| `app/` | The app: a no-build web app (Preact + htm), published to GitHub Pages |
| `apps-script/` | The backend: a Google Sheet plus Apps Script web API ([setup guide](apps-script/README.md)) |
| `tests/` | Chore scheduling (`cscript //nologo //E:jscript tests\chores_test.js`), recipe reading (`node tests\food_test.mjs`) and QR codes (`node tests\qr_test.mjs`) |
| `tools/` | A local test server and the icon generator |

- [SHEET_SCHEMA.md](SHEET_SCHEMA.md): every tab and column in the Sheet
- [DEPLOY.md](DEPLOY.md): putting the app on the fridge and phones

## Meals

- **Plan:** seven days of dinners. Tap a recipe then a day, or drag it. **Add week to list** puts every planned dinner's ingredients on the grocery list.
- **Recipes:** search by name or ingredient, filter by tag, or tap **What's for dinner?** for a suggestion. Add one from a link, by typing it in, or (Android) by sharing a page to Home Hub.
- **Cook Mode:** one large step at a time with that step's ingredients and timers. Timers keep running on every screen of the device that started them, as long as the app stays open.
- **Grocery:** grouped by aisle. The same item from two recipes becomes one line, and staples such as salt and oil are offered instead of added. Correct an item's aisle once and the hub remembers it.

A planned dinner counts as cooked once its day has passed, which is what "Haven't made in a while" goes by.

**Try it locally:** run `powershell -ExecutionPolicy Bypass -File tools\serve.ps1`, then open `http://localhost:8137/?demo`.

No household data or keys live in this repository. Data lives in the Google Sheet; each device holds the household key it was given at setup.
