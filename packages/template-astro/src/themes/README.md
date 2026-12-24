# Themes

A theme is a replaceable style package under `src/themes/<name>/` with a
`manifest.ts` (or `manifest.js`) exporting the theme manifest. The first
non-`aurora` theme directory is active; `aurora` is the default and fallback.

Components import theme-owned CSS through `@chronicle-theme/...`. The Vite
alias resolves it to the active theme directory, so core components never
import `themes/aurora` directly. A third-party theme can supply its own copy of
the required entries listed in `contract.ts`:

- `styles/global.css`, `styles/utilities.css`
- the critical CSS files declared by its `manifest.ts`
- `styles/components/*.css` and `styles/pages/*.css` used by core components
- `default-cover.html`
- optionally `components/ThemeInit.astro`, `ThemeVars.astro`, `ThemeRuntime.astro`;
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
`data-perf` and the reduced-preference attributes. A theme consumes these
inputs to build its own semantic tokens and material recipes; it should not
write the seeds or depend on Aurora's legacy aliases (`--accent-base`,
`--color-tint`, etc.). Those aliases remain while Aurora migrates.

Color semantics, preference handling and the public token contract live in
engine code. The default Aurora theme is the reference implementation: it
supplies palette values and state recipes (for example, the featured surface's
hover/active border and glow) using those semantic inputs.
