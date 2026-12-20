# Puppeteer Core evaluation

This directory contains a prototype for issue #321. It is deliberately not the
production renderer: it compares Puppeteer Core's page lifecycle and PDF API
with the current `html-pdf-chrome` integration while preserving an externally
installed Chrome.

Run it with Node 16 and the repository dependencies installed:

```sh
node evaluation/puppeteer-core-evaluation.js
```

By default the prototype reuses a browser already available at
`http://127.0.0.1:9222`, or discovers an installed browser at the standard
macOS/Linux Chrome and Chromium paths and on `PATH`. Use `BREEZY_CHROME_PATH`
for another installed browser. To test reuse of another browser, start Chrome
with remote debugging enabled and set
`BREEZY_BROWSER_URL=http://127.0.0.1:9222`.

The run writes `evaluation/artifacts/puppeteer-core-results.json` (ignored by
Git) and prints timings and PDF byte counts for callback, document-event,
nested-element, variable, and timer triggers, including an immediate callback
and a document event. It exercises page dimensions,
margins, CSS page size, background, header/footer, scale, landscape, and page
ranges. It also compares one matching fixture with the current renderer,
including elapsed time and Node RSS deltas, runs three concurrent renders, and
asserts that each generated PDF contains its own concurrent marker. The
deadline fixture interrupts an in-flight render by closing its page and records
the resulting timeout and cleanup. The option checks assert portrait versus
landscape media boxes, scale/margin/background output changes, headers and
footers, and selection of a second page by range. RSS deltas are directional
measurements in this single process, not a production capacity benchmark.
The run also connects a second Puppeteer client, disconnects it, and verifies
that the browser remains connected; reused-browser mode disconnects its client,
then reconnects a probe to verify the externally owned browser remains alive.

## Findings

Puppeteer Core provides the lower-level controls this service needs: page
creation and closure are explicit, `page.pdf()` exposes CSS page size, paper
dimensions, margins, backgrounds, headers, footers, ranges, landscape, and
scale, and `evaluateOnNewDocument` can install completion signals before page
scripts run. A nested element is naturally handled with a subtree
`MutationObserver`; the current locked renderer only watches direct body
children. These behaviors address the root causes described by #304–#306.

The compatibility cost is material. The current public behavior is implemented
through `html-pdf-chrome`'s `CreateResult`, completion-trigger classes, and CDP
response tracking. Puppeteer requires an adapter for all five triggers, request
failure reporting, metadata response compatibility, and the four-minute abort
path. `browser.close()` would also be unsafe when connected to a browser owned
by another process, so ownership must remain explicit. Page-level isolation is
straightforward, but browser-level reuse and disconnect handling need dedicated
tests. Puppeteer Core 19 also does not expose `ignoreInvalidPageRanges`, which
the current CDP options set; the migration adapter must either send that CDP
flag directly or preserve the current validation behavior.

## Recommendation

Do not replace `html-pdf-chrome` in the same change as this prototype. Adopt
Puppeteer Core behind a renderer adapter only after #317 adds real-browser CI
coverage and #303 settles browser discovery/reuse. The migration should first
land the adapter and contract tests, then compare latency and memory on the
same fixtures in CI, and finally remove `html-pdf-chrome` and `chrome-launcher`
only after the HTTP status, download filename, response metadata, completion
triggers, deadline cleanup, and ownership contracts are proven equivalent.
