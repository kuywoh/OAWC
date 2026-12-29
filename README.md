# Shipmunk

Two static, browser-based sites for the Open Agentic Web Challenge.

- `planner/` contains the student dashboard, calendar, profile, tasks, assistant and class import.
- `opportunities/` contains the searchable sample event board and its read-only assistant.
- `tooling/upstream/` contains the selected public skill and conformance files from revision `c1083748806d7c1d84fea06e85142630c39f73cb`. No repository was cloned.

## Run locally

Install Node.js 22 or newer. Open two PowerShell windows in this project folder.

In the first window

```powershell
node tooling/upstream/skills/agentify-website/scripts/serve_site.mjs planner --host localhost --port 8080
```

In the second window

```powershell
node tooling/upstream/skills/agentify-website/scripts/serve_site.mjs opportunities --host 127.0.0.1 --port 8081
```

Open [Planner](http://localhost:8080/) and [Opportunity Board](http://127.0.0.1:8081/). Stop each server with Ctrl+C. The planner detects these local addresses automatically. The different host names keep the runtime's local settings separate.

Manual planning works without a model key. To use chat, open Assistant, expand AI model settings, select a provider and enter your own key there. Never put a key in a project file or chat message. Use a key with a low spending limit for local testing. The supplied runtime can save keys in a local cookie readable by other local sites. Delete the saved setup in the runtime settings and close the tab after testing.

## How planning works

The planner stores its records in browser storage. Chat messages and the tool results used by the assistant are sent to the selected model provider. The app explains this before chat. The board receives a fixed request for its public manifest, with no student information in the request. Matching and schedule calculations run locally in JavaScript.

Classes, exams and fixed items cannot be moved. Small requested changes can be undone during the current session. Deletions and multi-item changes show a preview and require confirmation. A changed schedule invalidates an old preview. Sample opportunities can be added to the local plan with preparation blocks. This never registers the student.

The board publishes its event data in `events.json` and a generated `sample_events` field in `agent-manifest.json`. The planner reads the public manifest directly to keep student information out of partner requests. The board also publishes a read-only agent bridge. The planner does not send free-text requests to the board's agent.

## Import

Choose a JPEG, PNG, WebP or PDF up to 15 MB. PDF import supports up to 12 pages. PDF.js reads text-based PDFs and Tesseract performs English OCR on images and scanned pages. The libraries and English data are bundled locally in `planner/vendor/`. Import files are processed in the browser and are not sent to the model.

Choose the term dates for weekly classes. Review and correct every extracted name, date and time, then save. The parser recognizes ISO dates, weekday names and time ranges. Unrecognized details need manual correction. Busy or complex layouts may require substantial editing.

## Build and test

The generated network and discovery files are already included. To rebuild both networks after editing their HOCON or manifests

```powershell
$skill = "tooling/upstream/skills/agentify-website/scripts"
node "$skill/build_network.mjs" planner/shipmunk_planner.hocon --manifest planner/agent-manifest.json
node "$skill/build_network.mjs" opportunities/shipmunk_opportunities.hocon --manifest opportunities/agent-manifest.json
node "$skill/build_network.mjs" planner/shipmunk_planner.hocon --manifest planner/agent-manifest.json --check
node "$skill/build_network.mjs" opportunities/shipmunk_opportunities.hocon --manifest opportunities/agent-manifest.json --check
node --test planner/tests/*.test.mjs opportunities/tests/*.test.mjs
```

After changing `opportunities/events.json`, run `node tooling/configure.mjs` to refresh the public manifest, then rebuild both networks. This configuration script also regenerates the manifests and HOCON from its settings. Preserve any manual changes by updating the script first.

For a local partner and scripted browser conformance check, install Chrome or Chromium and pass its executable path

```powershell
node tooling/verify-local.mjs "C:\Program Files\Google\Chrome\Application\chrome.exe"
```

The script starts both sites, runs `check_partner.mjs` and `conformance/check_site.mjs`, and writes `tooling/reports/local-checks.json`. Scripted checks do not verify a live model. The included report records the checks performed during development.

The optional browser smoke test uses Playwright. Install it with `npm install --prefix tooling/browser-test playwright`, install Chromium with `node tooling/browser-test/node_modules/playwright/cli.js install chromium`, then run `node tooling/browser-smoke.mjs`. Set `CHROME_PATH` to use an existing browser.

## Publish over HTTPS

Publish the complete contents of `planner/` and `opportunities/` as two static sites on an HTTPS host. Include the runtime, vendor files, bridge, discovery files and the hidden `.well-known/` folders. No server-side application or build step is required at the host.

For two folders on the same host, publish them as `/planner/` and `/opportunities/`. For separate hosts, set `PUBLIC_BOARD_URL` in `planner/matching.js` to the board's full HTTPS folder URL, including its trailing slash. Republish the planner after changing it.

The public manifest, network, links, MCP metadata and discovery files must be readable by other origins for Open Agentic Web interoperability. The runtime also needs its worker and bridge served as described in `tooling/upstream/skills/agentify-website/references/bundle_and_hosting.md`. Use the host-specific instructions there. Ensure JavaScript modules and the bundled OCR data are served as files. Run the partner and conformance checks against the public HTTPS URLs before submitting.

## Verification limits

Local automated tests and a phone-sized browser smoke test cover the planner, matching, image OCR, text and scanned PDF import, review and board filters. The skill's local partner check and scripted conformance checks passed. Live provider responses require a visitor's key and were not tested. Public HTTPS hosting has not been deployed or verified.
