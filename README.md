# Home Hub

A family home hub for a Samsung Family Hub fridge screen and our phones: calendar, meals and recipes, chores and projects, fitness, and smart-home devices. It's built to feel like a commercial smart display: instant, calm, glanceable across the kitchen, and it keeps working offline.

| Folder | What's in it |
|---|---|
| `app/` | The app: a no-build web app (Preact + htm), published to GitHub Pages |
| `apps-script/` | The backend: a Google Sheet plus Apps Script web API ([setup guide](apps-script/README.md)) |
| `tests/` | Chore scheduling (`cscript //nologo //E:jscript tests\chores_test.js`), recipe reading (`node tests\food_test.mjs`), dinners (`node tests\dinner_test.mjs`), calendars and weather (`node tests\calendar_test.mjs`) and QR codes (`node tests\qr_test.mjs`) |
| `tools/` | A local test server and the icon generator |

- [SHEET_SCHEMA.md](SHEET_SCHEMA.md): every tab and column in the Sheet
- [DEPLOY.md](DEPLOY.md): putting the app on the fridge and phones

## Home and Calendar

- **Google Calendar holds the events.** The hub reads each person's calendar plus the Family one, and adds, changes and deletes events there. Each device keeps the weeks around today, so the calendar opens instantly and works offline; changes made offline are sent later.
- **Views:** Day, 3-Day, Week, Month and Agenda. The chips hide a person, planned meals or chores on that device only. Tap an open hour in Day or 3-Day to add an event there.
- **Repeating events:** change or delete one, or all of them. Moving a whole series to a new time, or moving a repeating event to another calendar, is done in Google Calendar.
- **Add a calendar:** share it with the hub's Google account, then put its ID in the Sheet: `calendar_id` in **Members** for a person, or `extra_calendar_ids` in **Settings** for a view-only one such as holidays. **Home Hub › Check calendars** in the Sheet, or **Settings › Google calendars** in the app, shows whether each is connected.
- **Add a person:** add a row to **Members** with a name, `color`, `chip_color` and `calendar_id`.
- **Weather:** pick your town in the app under **Settings › Weather**. The forecast comes from [Open-Meteo](https://open-meteo.com/), which needs no account. The hub goes dark at sunset.
- **Deploying:** the calendar needs `Calendar.gs` and a new permission in the Sheet's script. Follow "When the code changes later" in [apps-script/README.md](apps-script/README.md).

## Meals

- **Plan:** seven days of dinners. Tap a recipe then a day, or drag it. Tap a planned dinner to add a side or dessert to it. **Add week to list** puts every planned dish's ingredients on the grocery list.
- **Recipes:** search by name or ingredient, filter by tag, or tap **What's for dinner?** for a suggestion. Add one from a link, by typing it in, or (Android) by sharing a page to Home Hub.
- **Cook Mode:** one large step at a time with that step's ingredients and timers. Timers keep running on every screen of the device that started them, as long as the app stays open.
- **Grocery:** grouped by aisle. The same item from two recipes becomes one line, and staples such as salt and oil are offered instead of added. Correct an item's aisle once and the hub remembers it.

A planned dinner counts as cooked once its day has passed, which is what "Haven't made in a while" goes by.

**Try it locally:** run `powershell -ExecutionPolicy Bypass -File tools\serve.ps1`, then open `http://localhost:8137/?demo`.

No household data or keys live in this repository. Data lives in the Google Sheet; each device holds the household key it was given at setup.
