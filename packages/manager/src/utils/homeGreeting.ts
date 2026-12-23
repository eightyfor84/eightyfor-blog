export type HomeGreetingPeriod = 'morning' | 'afternoon' | 'evening' | 'lateNight' | 'fallback'

/** Local-clock greeting buckets. Invalid values use the welcoming fallback. */
export function resolveHomeGreetingPeriod(hour: unknown): HomeGreetingPeriod {
  if (typeof hour !== 'number' || !Number.isFinite(hour) || hour < 0 || hour >= 24) return 'fallback'
  const h = Math.floor(hour)
  if (h >= 5 && h < 12) return 'morning'
  if (h >= 12 && h < 18) return 'afternoon'
  if (h >= 18 && h < 23) return 'evening'
  return 'lateNight'
}

/** Pick one non-empty line; accepts an injected RNG so selection is testable. */
export function pickGreetingLine(lines: readonly unknown[], random = Math.random): string {
  const choices = lines
    .map((line) => typeof line === 'string' ? line.trim() : '')
    .filter(Boolean)
  if (!choices.length) return ''
  const index = Math.min(choices.length - 1, Math.max(0, Math.floor(random() * choices.length)))
  return choices[index]
}
