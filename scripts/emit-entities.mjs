#!/usr/bin/env node
/**
 * Emit `data/entities.json` — the discovery file other CMSes can read.
 *
 * It is generated from `packages/shared/src/entities.ts` plus the JSON schemas
 * shipped in `packages/manager/schemas/`, so the registry stays the single
 * source of truth. Run with `npm run entities:json`; the file is meant to be
 * committed so an external editor can find the data without running Node.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const schemaDir = path.join(root, 'packages', 'shared', 'entities')
const registryFile = path.join(root, 'packages', 'shared', 'src', 'entities.ts')
const source = readFileSync(registryFile, 'utf-8')

// The registry is TypeScript; extracting the literal array keeps this script
// dependency-free (no ts-node in the build). Entries are plain object literals.
const entries = []
const entryRe = /id:\s*'([^']+)',\s*schemaId:\s*'([^']+)',\s*collection:\s*\{([\s\S]*?)\},\s*capabilities:\s*\{([\s\S]*?)\},\s*\}/g
function parseLiteralKeys(block) {
  const out = {}
  // Nested groups are parsed separately; drop them from the flat scan first.
  const flat = block.replace(/record:\s*\{[^}]*\}/g, '')
  for (const m of flat.matchAll(/([A-Za-z][A-Za-z0-9]*):\s*'([^']*)'/g)) out[m[1]] = m[2]
  for (const m of flat.matchAll(/([A-Za-z][A-Za-z0-9]*):\s*(true|false)/g)) out[m[1]] = m[2] === 'true'
  const record = block.match(/record:\s*\{([^}]*)\}/)
  if (record) out.record = parseLiteralKeys(record[1])
  return out
}
for (const match of source.matchAll(entryRe)) {
  entries.push({
    id: match[1],
    schemaId: match[2],
    collection: parseLiteralKeys(match[3]),
    capabilities: parseLiteralKeys(match[4]),
  })
}

const schemaFiles = new Map()
for (const name of readdirSync(schemaDir).filter((name) => /^entity-.*\.schema\.json$/.test(name))) {
  const abs = path.join(schemaDir, name)
  const json = JSON.parse(readFileSync(abs, 'utf-8'))
  if (json.$id) schemaFiles.set(json.$id, path.relative(root, abs).split(path.sep).join('/'))
}

// Consistency gate: the registry and every shipped schema must describe the same
// collection. A mismatch means one of them was updated without the other, and
// an external CMS would read a lie.
const missing = entries.filter((entity) => !schemaFiles.has(entity.schemaId))
if (missing.length) {
  console.error('[entities] no schema file for: ' + missing.map((e) => e.schemaId).join(', '))
  process.exit(1)
}
for (const entity of entries) {
  const schema = JSON.parse(readFileSync(path.join(root, schemaFiles.get(entity.schemaId)), 'utf-8'))
  if (schema.$id !== entity.schemaId) {
    console.error(`[entities] ${entity.id}: schema $id ${schema.$id} != ${entity.schemaId}`)
    process.exit(1)
  }
  if (schema['x-entity']) {
    console.error(`[entities] ${entity.id}: schema must stay contract-only (drop x-entity)`)
    process.exit(1)
  }
}

// Importers need to know which data layout they are looking at before they parse
// a single file: `contentModel` is the migration marker from site.yml, `version`
// the framework release that produced this manifest.
const rootPkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf-8'))
let contentModel = null
try {
  const YAML = (await import('yaml')).default
  const site = YAML.parse(readFileSync(path.join(root, 'data', 'site.yml'), 'utf-8')) || {}
  contentModel = site.contentModel ?? null
} catch {
  contentModel = null
}

const payload = {
  contentModel,
  version: rootPkg.version || null,
  generatedBy: 'npm run entities:json',
  note: 'Entity registry for schema-driven CMSes. Chronicle keeps its own editors; the schemas below are the interop contract.',
  entities: entries.map((entity) => ({
    ...entity,
    schema: schemaFiles.get(entity.schemaId) || null,
  })),
}

const out = path.join(schemaDir, 'entities.json')
writeFileSync(out, JSON.stringify(payload, null, 2) + '\n', 'utf-8')
console.log(`[entities] wrote ${path.relative(root, out)} (${entries.length} entities)`)
