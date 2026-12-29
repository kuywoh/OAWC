# Shipmunk

Two static, browser-based sites for the Open Agentic Web Challenge.

- `planner/`: a student's dashboard, calendar, tasks, profile and class import, with a planner assistant.
- `opportunities/`: a public board of sample student events, with its own read-only assistant.
- `tooling/upstream/`: the public skill and conformance files from [agentic-web](https://github.com/cognizant-ai-labs/agentic-web), revision `c1083748806d7c1d84fea06e85142630c39f73cb`.

## Run locally

Install Node.js 22 or newer. In a terminal in this folder:

```powershell
npm start
```

Open the [planner](http://localhost:8080/) and the [board](http://127.0.0.1:8081/). Use these exact addresses: the planner expects the board at `127.0.0.1:8081`, and different host names keep the two sites apart. Press Ctrl+C to stop both. Nothing needs installing first.

Every page works without an AI key. To chat, open AI model settings and paste your own key. Select Load models, pick a model from the list, then select Save and start. Most keys show their provider by themselves; otherwise choose it from the list. The key goes only to that provider. Never put a key in a project file or a chat message. Use one with a low spending limit. On a local address the runtime also keeps the key in a cookie that other local pages can read, so delete the setup under Advanced settings when you finish.

### Use a Cloudflare key

1. In the Cloudflare dashboard, open Workers AI and choose Use REST API. Create the Workers AI token it offers, and copy the token and your account ID.
2. In AI model settings, paste the token, add the account ID, then select Load models.

Don't use your Global API Key. It opens your whole Cloudflare account, and the site refuses it.

Cloudflare blocks calls made straight from a web page, so these calls go through a small relay on the site's own address (`_worker.js`). It passes on the token and the chat to Workers AI only, and stores and logs nothing. The list shows the models that can use the planner's tools. Other providers don't use the relay.

## How it works

JavaScript does all date, overlap and free-time math. The model only chooses which action to call.

- **Planner assistant** answers questions and makes small changes: add or plan one task, add an event, edit a flexible item, undo. These run at once, and the page offers Undo.
- **Schedule changes assistant** deletes items, moves several items, or adds a sample event with preparation time. The browser always asks first. These changes can't be undone.
- **Opportunity board assistant** is on the other site. The planner's assistant asks it what events exist, after the student agrees on a card that shows the request.

Classes, exams and fixed items never move. If the schedule changes after a preview, the preview is refused. A task with an estimated length goes into free study time before its deadline, in up to four parts when no single window is long enough.

### What leaves the browser

- The planner is saved in browser storage only.
- Chat messages, and the schedule details an answer needs, go to the AI provider the student chose. With Cloudflare, they pass through the site's own relay.
- The board receives no student details. Matching events to a course, interests and free time runs in the browser. Before a request goes to the board's assistant, the planner blocks it if it has the student's course, interests or item titles, or is too long to show in full. Other personal words typed into chat aren't detected, so the student still reads each request on the card.
- All events are samples. Nothing registers a student.

## Files to edit

| To change | Edit | Then |
| --- | --- | --- |
| Colors and fonts | `theme.css` in both sites (keep the copies the same) | Reload |
| Layout | `styles.css` in both sites (keep the copies the same) | Reload |
| Planner pages | `planner/views.js` (HTML), `planner/app.js` (clicks and forms) | Reload |
| Planning rules | `planner/scheduling.js`, `operations.js`, `state.js`, `matching.js` | Run the tests |
| Assistant actions | `site-actions.js` in each site | Run the tests |
| Key, provider and model list | `model-picker.js` in both sites (keep the copies the same) | Run the tests |
| Cloudflare relay | `_worker.js` in both sites (keep the copies the same) | Run the tests, then restart `npm start` |
| Agents' instructions | the `.hocon` file in each site | `node tooling/configure.mjs` |
| Sample events | `opportunities/events.json` | `node tooling/configure.mjs` |

Don't edit `runtime/`, `bridge/`, `.well-known/`, `*.network.json` or `agent-mcp.json` by hand.

The logo and mascot are dashed placeholders with the class `placeholder` in each `index.html`.

Headings use Nunito and text uses Geist, both under the SIL Open Font License. The font files and licences are in `fonts/`. On Apple devices, headings use the built-in rounded system font.

## Import

Choose a JPEG, PNG, WebP or PDF of up to 15 MB and 12 pages. PDF.js reads text PDFs, and Tesseract reads photos and scanned pages in English. Both run on the device from `planner/vendor/`. The student reviews every class before it is saved. ISO dates, weekday names and time ranges are recognized. Timetable grids and handwriting need correcting by hand.

## Test

```powershell
npm test
node tooling/configure.mjs --check
node tooling/verify-local.mjs "C:\Program Files\Google\Chrome\Application\chrome.exe"
```

`verify-local.mjs` starts both sites, runs `check_partner.mjs` and `conformance/check_site.mjs`, and writes `tooling/reports/local-checks.json`.

The browser test drives both sites in Chrome: pages, chat, the model list, the link between the agents, and import.

```powershell
npm install --prefix tooling/browser-test playwright
$env:CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
node tooling/browser-smoke.mjs
```

## Publish

Host the two sites at two different addresses, such as two Cloudflare Pages or Netlify projects. On one shared address, the runtime skips the consent card and the sites share storage. Neither needs a build step. The Cloudflare relay runs only on Cloudflare Pages, from `_worker.js` and `_routes.json`. On other hosts the sites work with every other provider.

1. Publish everything in `opportunities/`, including the hidden `.well-known/` folder and `_headers`.
2. Run `node tooling/configure.mjs --board https://your-board-address/` to point the planner at it.
3. Publish everything in `planner/`, with the same hidden files.
4. Run the checks against the public addresses, without `--local-site` or `--scripted-only`:

```powershell
node tooling/upstream/skills/agentify-website/scripts/check_partner.mjs https://your-board-address/shipmunk_opportunities --origin https://your-planner-address
node tooling/upstream/conformance/check_site.mjs https://your-planner-address/
node tooling/upstream/conformance/check_site.mjs https://your-board-address/
```

`_headers` works on Cloudflare Pages and Netlify. For other hosts, see `tooling/upstream/skills/agentify-website/references/bundle_and_hosting.md`.

## Not tested yet

- Chat with a live AI model. The chat tests use a scripted model with the real sites.
- Cloudflare Workers AI with a real token. The tests use the real relay with scripted Cloudflare replies.
- Public HTTPS hosting.
- Import of real timetable photos. The tests use clear generated ones.
