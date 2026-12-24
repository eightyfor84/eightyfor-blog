# UiRuntimes

A ui-runtime is a replaceable style package under `src/ui-runtime/<name>/` with a
`manifest.ts` (or `manifest.js`) exporting the ui-runtime manifest. The first
non-`aurora` ui-runtime directory is active; `aurora` is the default and fallback.

Components import ui-runtime-owned CSS through `@chronicle-ui-runtime/...`. The Vite
alias resolves it to the active ui-runtime directory, so core components never
import `ui-runtime/aurora` directly. A third-party ui-runtime can supply its own copy of
the required entries listed in `contract.ts`:

- `styles/global.css`, `styles/utilities.css`
- the critical CSS files declared by its `manifest.ts`
- `styles/components/*.css` and `styles/pages/*.css` used by core components
- `default-cover.html`
- optionally `components/UiInit.astro`, `UiVars.astro`, `UiRuntime.astro`;
  omitted components fall back to the Aurora implementation

## Color inputs

The engine owns these inline seed variables on `<html>`:

```css
--chr-seed-accent
--chr-seed-tint
--chr-seed-tint-strength-light
--chr-seed-tint-strength-dark
--chr-seed-surface-light   /* only when configured */
--chr-seed-surface-dark    /* only when configured */
```

The engine also owns `data-theme`, `data-color-scheme`, `data-featured-alt`,
`data-perf` and the reduced-preference attributes. A ui-runtime consumes these
inputs to build its own semantic tokens and material recipes; it should not
write the seeds or depend on Aurora's legacy aliases (`--accent-base`,
`--color-tint`, etc.). Those aliases remain while Aurora migrates.

Color semantics, preference handling and the public token contract live in
engine code. The default Aurora ui-runtime is the reference implementation: it
supplies palette values and state recipes (for example, the featured surface's
hover/active border and glow) using those semantic inputs.
