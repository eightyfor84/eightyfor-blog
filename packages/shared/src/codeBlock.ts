/**
 * Code block folding configuration, shared by the site renderer, the manager
 * renderers and the editor CodeChunk so the thresholds never drift apart.
 * The collapsed line count / line height are also exposed to CSS through
 * --code-fold-lines / --code-line-height on .code-chunk-container.
 */
export const CODE_BLOCK = {
  /** Blocks longer than this are folded. */
  foldAt: 15,
  /** Blocks longer than this use the file preview instead of inline expansion. */
  previewAt: 30,
  /** Lines visible while folded. */
  foldLines: 10,
  /** Code text line height in px (13.5px × 1.45). */
  lineHeightPx: 19.575,
} as const
