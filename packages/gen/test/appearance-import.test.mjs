import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import { extractAppearanceFromCss, importAppearance } from '../src/appearance/import.mjs'

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-appearance-import-'))
  const source = path.join(root, 'source-theme')
  const data = path.join(root, 'data')
  fs.mkdirSync(path.join(source, 'src', 'styles'), { recursive: true })
  fs.mkdirSync(data, { recursive: true })
  fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({ name: 'example-astro-theme', version: '1.2.3', license: 'MIT' }))
  fs.writeFileSync(path.join(source, 'src', 'styles', 'theme.css'), `
    :root {
      --background: #0e1116;
      --foreground: #e6edf3;
      --primary: rgb(97, 175, 239);
      --font-sans: Inter, system-ui, sans-serif;
    }
    @media (prefers-color-scheme: light) {
      :root { --background: #f6f8fa; }
    }
  `)
  fs.writeFileSync(path.join(data, 'site.yml'), `appearance:\n  font: sans\n\nhomepage:\n  siteName: Example\n`)
  return { root, source, data }
}

test('appearance importer extracts semantic colour tokens and persists a design profile', () => {
  const { root, source, data } = fixture()
  try {
    const extracted = extractAppearanceFromCss(source)
    assert.equal(extracted.tokens.accent, '#61afef')
    assert.equal(extracted.tokens.baseColorLight, '#f6f8fa')
    assert.equal(extracted.tokens.baseColorDark, '#0e1116')
    assert.equal(extracted.tokens.colorScheme, 'dark')
    assert.equal(extracted.tokens.font, 'sans')

    const result = importAppearance({ sourceDir: source, dataDir: data })
    assert.equal(result.profile.schemaVersion, 1)
    assert.equal(result.profile.id, 'example-astro-theme')
    assert.equal(result.profile.source.version, '1.2.3')
    assert.equal(result.profile.source.license, 'MIT')
    assert.match(result.profile.generatedBy.extractor, /^appearance-import@1$/)
    assert.ok(fs.existsSync(result.profileFile))
    const profile = JSON.parse(fs.readFileSync(result.profileFile, 'utf8'))
    assert.equal(profile.tokens.accent, '#61afef')
    assert.equal(profile.tokens.baseColorDark, '#0e1116')
    assert.equal(profile.tokens.baseColorLight, '#f6f8fa')

    const site = YAML.parse(fs.readFileSync(path.join(data, 'site.yml'), 'utf8'))
    assert.equal(site.appearance.accent, '#61afef')
    assert.equal(site.appearance.colorScheme, 'dark')
    assert.equal(site.appearance.baseColorLight, '#f6f8fa')
    assert.equal(site.appearance.baseColorDark, '#0e1116')
    assert.equal(site.appearance.font, 'sans')
    assert.equal(site.homepage.siteName, 'Example')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('appearance importer dry-run and no-apply do not touch site configuration', () => {
  const { root, source, data } = fixture()
  try {
    const siteFile = path.join(data, 'site.yml')
    const before = fs.readFileSync(siteFile, 'utf8')
    const dry = importAppearance({ sourceDir: source, dataDir: data, dryRun: true })
    assert.equal(dry.profileFile, '')
    assert.equal(dry.applied, false)
    assert.equal(fs.readFileSync(siteFile, 'utf8'), before)
    assert.equal(fs.existsSync(path.join(data, 'appearance')), false)

    const saved = importAppearance({ sourceDir: source, dataDir: data, apply: false })
    assert.ok(fs.existsSync(saved.profileFile))
    assert.equal(fs.readFileSync(siteFile, 'utf8'), before)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('appearance importer maps only supported fields from the source theme', () => {
  const { root, source, data } = fixture()
  try {
    const result = importAppearance({ sourceDir: source, dataDir: data })
    assert.deepEqual(Object.keys(result.profile.tokens).sort(), ['accent', 'baseColorDark', 'baseColorLight', 'colorScheme', 'font'])
    assert.ok(!('foreground' in result.profile.tokens))
    assert.ok(!('primary' in result.profile.tokens))
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
