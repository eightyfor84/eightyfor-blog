export const COLOR_TINT_STRENGTH_MIN = 1;
export const COLOR_TINT_STRENGTH_MAX = 100;
export const COLOR_TINT_STRENGTH_DEFAULT = 20;

/**
 * The appearance setting is a 1–100% multiplier, not a raw mix percentage.
 * 100% is the maximum relative wash: 12% light / 20% dark. The default
 * 20% gives 2.4% light / 4% dark.
 */
export function normalizeColorTintStrength(value: unknown): number {
  if (value === null || value === undefined || value === '') return COLOR_TINT_STRENGTH_DEFAULT;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return COLOR_TINT_STRENGTH_DEFAULT;
  return Math.min(
    COLOR_TINT_STRENGTH_MAX,
    Math.max(COLOR_TINT_STRENGTH_MIN, Math.round(parsed)),
  );
}

export function resolveColorTintStrength(value: unknown): {
  level: number;
  light: string;
  dark: string;
} {
  const level = normalizeColorTintStrength(value);
  const formatPercent = (percent: number) => `${Number(percent.toFixed(2))}%`;
  return {
    level,
    light: formatPercent((12 * level) / 100),
    dark: formatPercent((20 * level) / 100),
  };
}
