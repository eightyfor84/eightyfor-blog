import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  main,
  packageNameFor,
  parseArgs,
  resolveLocalCheckout,
  validateTarget,
} from '../lib.mjs'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

test('parseArgs: defaults and flags', () => {
  assert.deepEqual(parseArgs([]), {
    target: 'my-chronicle-blog',
    from: '',
    ref: 'main',
    repo: 'https://github.com/vanvanhasnophi/chronicle',
    install: true,
    git: true,
    force: false,
    dryRun: false,
    help: false,
  })
  const parsed = parseArgs(['site', '--from', './x', '--no-install', '--no-git', '--force'])
  assert.equal(parsed.target, 'site')
  assert.equal(parsed.from, './x')
  assert.equal(parsed.install, false)
  assert.equal(parsed.git, false)
  assert.equal(parsed.force, true)
})

test('parseArgs: rejects unknown or incomplete options', () => {
  assert.throws(() => parseArgs(['--nope']), /Unknown option/)
  assert.throws(() => parseArgs(['--from']), /needs a value/)
  assert.throws(() => parseArgs(['a', 'b']), /Unexpected argument/)
})

test('packageNameFor normalises the directory name', () => {
  assert.equal(packageNameFor('/tmp/My Blog!'), 'my-blog')
  assert.equal(packageNameFor('/tmp/站点'), 'my-chronicle-blog')
})

test('validateTarget refuses unsafe targets', () => {
  assert.throws(() => validateTarget(process.cwd(), { force: false }), /current directory/)
  assert.throws(() => validateTarget(path.parse(process.cwd()).root, { force: false }), /drive root/)
  const file = path.join(os.tmpdir(), `chronicle-file-${Date.now()}`)
  fs.writeFileSync(file, 'x')
  try {
    assert.throws(() => validateTarget(file, { force: false }), /not a directory/)
  } finally {
    fs.rmSync(file, { force: true })
  }
})

test('resolveLocalCheckout validates the source', () => {
  assert.equal(resolveLocalCheckout(repoRoot), repoRoot)
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-bad-'))
  fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify({ name: 'other' }))
  try {
    assert.throws(() => resolveLocalCheckout(temp), /not a Chronicle checkout/)
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
})

test('main scaffolds a standalone site from a local checkout', async (t) => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-site-'))
  fs.rmSync(target, { recursive: true, force: true })
  t.after(() => fs.rmSync(target, { recursive: true, force: true }))

  const originalLog = console.log
  console.log = () => {}
  try {
    await main([target, '--from', repoRoot, '--no-install', '--no-git', '--force'])
  } finally {
    console.log = originalLog
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf8'))
  assert.equal(pkg.private, true)
  assert.equal(pkg.repository, undefined)
  assert.equal(pkg.scripts['demo:fetch'], undefined)
  assert.equal(pkg.scripts.dev, 'npm run dev:astro')

  assert.ok(fs.existsSync(path.join(target, 'packages/template-astro/astro.config.mjs')))
  assert.ok(!fs.existsSync(path.join(target, 'node_modules')), 'node_modules must not be copied')
  assert.ok(!fs.existsSync(path.join(target, '.git')), 'git history must not be copied')

  const site = fs.readFileSync(path.join(target, 'data/site.yml'), 'utf8')
  assert.match(site, /^contentModel: 1$/m)
  assert.ok(fs.existsSync(path.join(target, 'data/posts/hello-world/index.md')))
  assert.ok(fs.existsSync(path.join(target, 'data/pages/about/index.md')))
  assert.ok(!fs.existsSync(path.join(target, 'data/collections.yml.orig')))
  assert.match(fs.readFileSync(path.join(target, 'README.md'), 'utf8'), /^# My Chronicle blog/)
})
