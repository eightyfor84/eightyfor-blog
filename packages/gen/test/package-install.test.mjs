import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as tar from 'tar'
import {
  installPackage,
  listInstalledPlugins,
  listLanguagePacks,
  normalizeRegistry,
  parsePackageSpec,
} from '../src/packages/index.mjs'

function makeCodeDir(root) {
  const codeDir = path.join(root, 'template')
  const registry = path.join(codeDir, 'src', 'locales', 'registry')
  fs.mkdirSync(registry, { recursive: true })
  fs.mkdirSync(path.join(codeDir, 'src', 'plugins'), { recursive: true })
  fs.writeFileSync(
    path.join(registry, 'builtin.json'),
    JSON.stringify([{ code: 'en', segment: 'en', label: 'English', builtin: true }]),
  )
  fs.writeFileSync(path.join(registry, 'installed.json'), '[]\n')
  return codeDir
}

async function makeTarball(root, name, files) {
  const stage = path.join(root, `stage-${name}`)
  const pkg = path.join(stage, 'package')
  fs.mkdirSync(pkg, { recursive: true })
  for (const [relative, contents] of Object.entries(files)) {
    const target = path.join(pkg, relative)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, typeof contents === 'string' ? contents : JSON.stringify(contents, null, 2))
  }
  const tarball = path.join(root, `${name}.tgz`)
  await tar.c({ cwd: stage, gzip: true, file: tarball }, ['package'])
  return tarball
}

test('package specs accept npm names and local tarballs', () => {
  assert.deepEqual(parsePackageSpec('chronicle-language-ja'), {
    type: 'registry',
    spec: 'chronicle-language-ja',
    name: 'chronicle-language-ja',
  })
  assert.deepEqual(parsePackageSpec('@scope/chronicle-plugin-x@^1.2.3'), {
    type: 'registry',
    spec: '@scope/chronicle-plugin-x@^1.2.3',
    name: '@scope/chronicle-plugin-x',
    version: '^1.2.3',
  })
  assert.throws(() => parsePackageSpec('https://example.com/pkg.tgz'), { code: 'invalid-spec' })
  assert.throws(() => parsePackageSpec('file:relative.tgz', { allowLocal: false }), { code: 'invalid-spec' })
  assert.equal(normalizeRegistry('https://registry.npmmirror.com/'), 'https://registry.npmmirror.com/')
  assert.equal(normalizeRegistry(''), undefined)
  assert.throws(() => normalizeRegistry('ftp://registry.example.com'), { code: 'invalid-registry' })
  assert.throws(() => normalizeRegistry('https://user:pass@registry.example.com'), { code: 'invalid-registry' })
})

test('installing a language pack updates the dictionary and installed registry', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-language-test-'))
  try {
    const codeDir = makeCodeDir(root)
    const tarball = await makeTarball(root, 'ja-pack', {
      'package.json': {
        name: 'chronicle-language-ja-test',
        version: '1.0.0',
        chronicle: { type: 'language', code: 'ja', segment: 'ja', label: '日本語' },
      },
      'ja.json': { hello: 'こんにちは' },
    })

    const result = await installPackage({ spec: tarball, kind: 'language', codeDir })
    assert.equal(result.ok, true)
    assert.equal(result.code, 'ja')
    assert.equal(result.packageName, 'chronicle-language-ja-test')
    assert.deepEqual(
      JSON.parse(fs.readFileSync(path.join(codeDir, 'src/locales/ja.json'), 'utf8')),
      { hello: 'こんにちは' },
    )
    assert.deepEqual(
      listLanguagePacks(codeDir).map((pack) => pack.code),
      ['en', 'ja'],
    )
    await assert.rejects(
      () => installPackage({ spec: tarball, kind: 'language', codeDir }),
      { code: 'already-installed' },
    )
    await assert.rejects(
      () => installPackage({ spec: tarball, kind: 'plugin', codeDir }),
      { code: 'wrong-kind' },
    )
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('installing a plugin copies its manifest and lists it as an external plugin', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-plugin-test-'))
  try {
    const codeDir = makeCodeDir(root)
    const tarball = await makeTarball(root, 'demo-plugin', {
      'package.json': {
        name: 'chronicle-plugin-demo-test',
        version: '2.0.0',
        chronicle: { type: 'plugin', key: 'demo', name: 'Demo Plugin', featureFlag: 'enabled' },
      },
      'manifest.ts': 'export default { id: "demo", featureFlag: "enabled" };\n',
      'schema.json': { $id: 'chronicle:demo', type: 'object', properties: {} },
    })

    const result = await installPackage({ spec: tarball, kind: 'plugin', codeDir })
    assert.equal(result.ok, true)
    assert.equal(result.key, 'demo')
    assert.equal(result.schemaId, 'chronicle:demo')
    assert.ok(fs.existsSync(path.join(codeDir, 'src/plugins/demo/manifest.ts')))
    const plugins = listInstalledPlugins(codeDir)
    assert.equal(plugins.length, 1)
    assert.equal(plugins[0].key, 'demo')
    assert.equal(plugins[0].packageName, 'chronicle-plugin-demo-test')
    assert.equal(plugins[0].version, '2.0.0')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
