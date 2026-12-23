# Performance and regression checks

The checked-in 4.1 audit is available as
[`reports/performance/4.1.0-performance.html`](../reports/performance/4.1.0-performance.html)
with the raw machine-readable JSON next to it. It records 3 build runs per
variant and 2 isolated runtime runs per page/viewport on the canonical demo.

Chronicle ships a dependency-free developer tool for measuring how long a
production build takes and what a real visitor sees while the homepage and
article pages load.

It uses Node.js built-ins and a local Chrome/Edge through the DevTools Protocol. No Playwright, Puppeteer or
Lighthouse package is required.

## Full suite

```bash
npm run test:all
```

This runs, in order:

1. unit tests (`packages/gen` and `packages/create-chronicle-blog`)
2. the production-build and runtime Web Vitals benchmark (`test:performance`)
3. the encoding check

Arguments after `--` are forwarded to the performance step:

```bash
npm run test:all -- --baseline HEAD~1 --build-runs 3 --runtime-runs 2 \
  --json reports/performance/latest.json \
  --html reports/performance/latest.html
```

`npm test` remains the fast unit-test entry point. `npm run test:performance`
and `npm run check:encoding` can also be run individually. Carousel-specific
behavior checks are intentionally not part of `test:all`; the performance run
still measures the canonical demo as a whole.

## Build benchmark

`npm run test:performance` copies the data directory (default `demo`) to a
scratch fixture and runs the real `chronicle-gen build` CLI against it. It
measures wall time for complete builds with a fresh Astro cache and the normal
persistent image cache. The tool warms both variants first, alternates their
order, and reports every run plus the median, mean and output-size breakdown.

To compare code on the same fixture, pass any Git reference:

```bash
npm run test:performance -- --baseline HEAD --build-runs 3
```

The baseline is checked out into a detached temporary `git worktree`. Existing
dependency directories are linked into that worktree, so no install is needed.
The worktree and fixture are removed afterwards unless `--keep` is used. The
current worktree is never stashed, reset or overwritten.

Build timing reports both raw wall-clock delta and **milliseconds per emitted
HTML page**. The regression gate uses the normalized per-page delta (with a
+15% allowance): a release that intentionally emits extra localized/alias
routes should show the raw cost, but should not be mistaken for a slower
compiler. The report also records output files, pages and byte counts.

Useful options:

| Option | Default | Meaning |
|---|---|---|
| `--baseline <ref>` | none | also build and measure this Git revision |
| `--data <dir>` | `demo` | fixture data copied for both variants |
| `--build-runs <n>` | `2` | measured clean builds per variant |
| `--runtime-runs <n>` | `1` | measured loads per page/profile |
| `--only build\|runtime\|all` | `all` | restrict the benchmark phases |
| `--no-warmup` | off | skip the unpriced warm-up build |
| `--keep` | off | keep the temporary scratch directory |
| `--json <file>` | none | write the complete machine-readable report |
| `--html <file>` | none | write a self-contained human-readable report |

## Runtime benchmark

The runtime phase serves the actual built output with `scripts/serve-dist.mjs`
and opens a fresh headless Chrome profile for every page/profile measurement
through `scripts/lib/chrome-cdp.mjs` (so memory caches and warmed code cannot
leak from one sample to the next).
Representative routes for the demo are measured on desktop (`1440×900`) and
mobile (`390×844`) viewports. Missing routes are skipped, so the tool still
works on a smaller data set or with `--pages /,/blogs/,/post/my-story/`.

By default it emulates **Slow 4G + 4× CPU slowdown**, clears the browser cache
before every page and records:

- **CLS** — the largest session window (1 s gap, 5 s cap) of non-input layout
  shifts; raw shift sources and previous/current rectangles are kept in JSON
- **LCP** — largest-contentful-paint time, element and URL
- **FCP**, **TTFB**, DOMContentLoaded and load timing
- **TBT** — sum of long-task time over 50 ms, plus long-task count/duration
- resource count, transfer/decoded bytes, horizontal overflow and page errors

The report includes median values across runs. `--throttle none` measures an
unthrottled local desktop, useful for checking pure JavaScript work. `--settle-ms`
controls the quiet period after `load` before metrics are read.

CLS above `0.1` and a CLS regression above `0.02` fail the performance check;
build regression is checked per emitted page (allowing +15%). LCP/TBT
regressions are reported as warnings with the measured baseline and current
values so a noisy single run is visible rather than hidden. Shared CI machines
can be noisy for TBT, so the JSON keeps every run and the report shows medians.

For the carousel homepage, a regression here already caught a real issue: the
plugin-owned deck geometry was not part of first paint, so the hero stage
changed height several times while deferred CSS arrived (CLS 2.07 on Slow 4G).
The carousel manifest now contributes its stylesheet to homepage critical CSS;
the same measurement is around 0.005 after the fix.

The canonical demo's longer article list and its new cover article exposed two
more deferred-CSS shifts: cover thumbnails changed the month-row height on
`/blogs/` (desktop CLS 0.152), and the article `figure.post-cover` arrived at
zero height before component CSS (CLS 1.45). Both geometry blocks now live in
the corresponding critical sheets; the measured values are 0.0035 and 0.017.
The article cover's preload hint and shared 960px backdrop source are declared
in the post page head.

