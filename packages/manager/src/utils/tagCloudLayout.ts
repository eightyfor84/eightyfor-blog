export interface TagCloudInput {
  name: string
  count: number
}

export interface TagCloudWord extends TagCloudInput {
  x: number
  y: number
  fontSize: number
  tone: 0 | 1 | 2
}

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/**
 * Deterministic, dependency-free word-cloud layout.
 * Words are placed largest-first on a golden-angle spiral and checked against
 * already occupied rectangles, so the result is stable between renders.
 */
export function buildTagCloud(
  input: TagCloudInput[],
  options: { width?: number; height?: number; maxWords?: number; minFont?: number; maxFont?: number } = {},
): TagCloudWord[] {
  const width = options.width ?? 520
  const height = options.height ?? 300
  const maxWords = options.maxWords ?? 20
  const minFont = options.minFont ?? 16
  const maxFont = options.maxFont ?? 52

  const tags = input
    .filter((tag) => tag.name && Number(tag.count) > 0)
    .map((tag) => ({ name: String(tag.name), count: Number(tag.count) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, maxWords)

  if (tags.length === 0) return []

  const maxCount = tags[0].count
  const minCount = tags[tags.length - 1].count
  const rootMin = Math.sqrt(minCount)
  const rootRange = Math.sqrt(maxCount) - rootMin
  const boxes: Box[] = []
  const placed: TagCloudWord[] = []
  const centerX = width / 2
  const centerY = height / 2
  // A small area-aware gutter spreads sparse clouds across the card instead of
  // crowding every word around the centre. Dense tag sets still pack tightly.
  const gutter = Math.max(5, Math.min(14, Math.sqrt((width * height) / Math.max(tags.length, 1)) * 0.12))

  const overlaps = (a: Box, b: Box) =>
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

  for (let index = 0; index < tags.length; index++) {
    const tag = tags[index]
    const ratio = rootRange > 0 ? (Math.sqrt(tag.count) - rootMin) / rootRange : 1
    const baseFont = Math.round(minFont + (maxFont - minFont) * ratio)
    let result: TagCloudWord | null = null

    for (let shrink = 0; shrink < 5 && !result; shrink++) {
      const fontSize = Math.max(11, Math.round(baseFont * Math.pow(0.9, shrink)))
      const estimatedWidth = estimateTagTextWidth(tag.name, fontSize) + 8 + 2 * gutter
      const estimatedHeight = fontSize * 1.25 + 3 + 2 * gutter

      for (let step = 0; step < 1800; step++) {
        const angle = step * 0.48 + index * 0.83
        const radius = Math.sqrt(step) * 4.3
        const x = centerX + Math.cos(angle) * radius * 1.2
        const y = centerY + Math.sin(angle) * radius * 0.8
        const box: Box = {
          left: x - estimatedWidth / 2,
          right: x + estimatedWidth / 2,
          top: y - estimatedHeight / 2,
          bottom: y + estimatedHeight / 2,
        }
        if (box.left < 0 || box.right > width || box.top < 0 || box.bottom > height) continue
        if (boxes.some((other) => overlaps(other, box))) continue
        boxes.push(box)
        result = {
          ...tag,
          x: Number(x.toFixed(2)),
          y: Number(y.toFixed(2)),
          fontSize,
          tone: index === 0 ? 0 : index % 5 === 0 ? 1 : index % 3 === 0 ? 0 : 2,
        }
        break
      }
    }

    if (result) placed.push(result)
  }

  return placed
}

function estimateTagTextWidth(text: string, fontSize: number): number {
  let units = 0
  for (const char of text) {
    if (/[\u2e80-\u9fff\uf900-\ufaff]/.test(char)) units += 1
    else if (/[A-Z0-9]/.test(char)) units += 0.66
    else if (/\s/.test(char)) units += 0.32
    else units += 0.56
  }
  return units * fontSize
}
