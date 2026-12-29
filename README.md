# Shipmunk

Two static, browser-based sites for the Open Agentic Web Challenge.

- `planner/`: a student's dashboard, calendar, tasks, profile and class import, with a planner assistant.
- `opportunities/`: a public board of sample student events, with its own read-only assistant.
- `tooling/upstream/`: the public skill and conformance files from [agentic-web](https://github.com/cognizant-ai-labs/agentic-web), revision `c1083748806d7c1d84fea06e85142630c39f73cb`.

## Run locally

Install Node.js 22 or newer. Open two terminals in this folder.

```powershell
node tooling/upstream/skills/agentify-website/scripts/serve_site.mjs planner --host localhost --port 8080
```

```powershell
node tooling/upstream/skills/agentify-website/scripts/serve_site.mjs opportunities --host 127.0.0.1 --port 8081
```

Open the [planner](http://localhost:8080/) and the [board](http://127.0.0.1:8081/). Use these exact addresses: the planner expects the board at `127.0.0.1:8081`, and different host names keep the two sites apart. Stop a server with Ctrl+C.

Every page works without an AI key. To chat, open AI model settings, choose a provider and enter your own key there. Never put a key in a project file or a chat message. Use one with a low spending limit. On a local address the runtime also keeps the key in a cookie that other local pages can read, so delete the setup under Advanced settings when you finish.

## How it works

JavaScript does all date, overlap and free-time math. The model only chooses which action to call.

- **Planner assistant** answers questions and makes small changes: add or plan one task, add an event, edit a flexible item, undo. These run at once, and the page offers Undo.
- **Schedule changes assistant** deletes items, moves several items, or adds a sample event with preparation time. The browser always asks first. These changes can't be undone.
- **Opportunity board assistant** is on the other site. The planner's assistant asks it what events exist, after the student agrees on a card that shows the request.

Classes, exams and fixed items never move. If the schedule changes after a preview, the preview is refused. A task with an estimated length goes into free study time before its deadline, in up to four parts when no single window is long enough.

### What leaves the browser

- The planner is saved in browser storage only.
- Chat messages, and the schedule details an answer needs, go to the AI provider the student chose.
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

The browser test drives both sites in Chrome: pages, chat, the link between the agents, and import.

```powershell
npm install --prefix tooling/browser-test playwright
$env:CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
node tooling/browser-smoke.mjs
```

## Publish

Host the two sites at two different addresses, such as two Cloudflare Pages or Netlify projects. On one shared address, the runtime skips the consent card and the sites share storage. Neither needs a server or a build step.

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
- Public HTTPS hosting.
- Import of real timetable photos. The tests use clear generated ones.
