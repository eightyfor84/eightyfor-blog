#!/usr/bin/env node
/**
 * Set or refresh a translation's `sourceHash` from the current source body.
 *
 * Hand-written translations do not need a sourceHash (no staleness tracking),
 * but running this after the source is final enables the "translation may be
 * out of date" notice when the source body changes later.
 *
 * Usage:
 *   npm run translation:hash -- <post-id> [locale] [--dataDir <dir>]
 *
 * Defaults: locale zh-CN, dataDir data.
 */
import fs from 'node:fs'
import path from 'node:path'
import { hashTranslationSource } from '../packages/shared/src/translations.ts'

const argv = process.argv.slice(2)
const dataDirFlag = argv.indexOf('--dataDir')
const dataDir = dataDirFlag !== -1 ? argv.splice(dataDirFlag, 2)[1] : 'data'
const [id, locale = 'zh-CN'] = argv.filter((arg) => !arg.startsWith('--'))

if (!id) {
  console.error('Usage: npm run translation:hash -- <post-id> [locale] [--dataDir <dir>]')
  process.exit(1)
}

const postsDir = path.join(dataDir, 'posts')
const folderSource = path.join(postsDir, id, 'index.md')
const flatSource = path.join(postsDir, `${id}.md`)
const sourceFile = fs.existsSync(folderSource) ? folderSource : fs.existsSync(flatSource) ? flatSource : ''
if (!sourceFile) {
  console.error(`[translation:hash] source not found for "${id}" under ${postsDir}`)
  process.exit(1)
}

const folderTranslation = path.join(postsDir, id, `index.${locale}.md`)
const flatTranslation = path.join(postsDir, `${id}.${locale}.md`)
const translationFile = fs.existsSync(folderTranslation)
  ? folderTranslation
  : fs.existsSync(flatTranslation) ? flatTranslation : ''
if (!translationFile) {
  console.error(`[translation:hash] no ${locale} translation for "${id}"`)
  process.exit(1)
}

const sourceRaw = fs.readFileSync(sourceFile, 'utf8')
const hash = hashTranslationSource(sourceRaw)
let text = fs.readFileSync(translationFile, 'utf8')
const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
if (bom) text = text.slice(1)

const match = /^---(\r?\n)([\s\S]*?)\r?\n---/.exec(text)
if (!match) {
  console.error(`[translation:hash] ${translationFile} has no YAML frontmatter`)
  process.exit(1)
}

const eol = match[1]
let frontmatter = match[2]
const previous = /^sourceHash:\s*(\S*)\s*$/m.exec(frontmatter)?.[1]
if (previous !== undefined) {
  frontmatter = frontmatter.replace(/^sourceHash:.*$/m, `sourceHash: ${hash}`)
} else {
  frontmatter = `${frontmatter}${eol}sourceHash: ${hash}`
}

const output = `${bom}---${eol}${frontmatter}${eol}---` + text.slice(match[0].length)
fs.writeFileSync(translationFile, output)

if (previous === hash) {
  console.log(`[translation:hash] ${translationFile}: unchanged (${hash})`)
} else if (previous) {
  console.log(`[translation:hash] ${translationFile}: ${previous} → ${hash}`)
} else {
  console.log(`[translation:hash] ${translationFile}: added ${hash}`)
}
