# Entities — the interop contract

Chronicle keeps its own editors (Tags, Profiles, Pages). **Entities** are the
layer beneath them: a description of *what the data is* and *where it lives*, so
any schema-driven CMS can read and write the same content without knowing
Chronicle's UI.

Three files matter, and they never overlap:

| File | Answers | Never contains |
|---|---|---|
| `packages/shared/entities/entity-<id>.schema.json` | What does one record look like? | File paths, storage flags |
| `packages/shared/entities/entities.json` | Which entities exist, where do they live? | Record shape, UI hints beyond `capabilities` |
| `packages/shared/src/entities.ts` | Registry (source of truth for the manifest) | Record shape |

Regenerate the manifest with:

```bash
npm run entities:json
```

The generator fails (exit 1) when a registry entry has no schema, when a schema
`$id` does not match the registry, or when a schema grows an `x-entity` block
(storage details belong to the manifest, not the contract).

## Manifest shape

```json
{
  "entities": [
    {
      "id": "pages",
      "schemaId": "chronicle:entity/pages",
      "collection": { "dir": "data/pages", "format": "markdown" },
      "capabilities": { "chronicleEditor": "pages-manager", "genericForm": true, "filePerRecord": true },
      "schema": "packages/shared/entities/entity-pages.schema.json"
    }
  ]
}
```

- `collection` — one of two storage forms:
  - `{ file, format, rootKey? }`: the list lives in one YAML/JSON file, `rootKey`
    is the array/map key (`tags` → `data/tags.yml`, `profiles` →
    `data/profile.yml`).
  - `{ dir, format: "markdown" }`: one record per sub-directory (pages).
- `capabilities.chronicleEditor` — a hint for the Chronicle CMS only. Other
  editors ignore it and use `capabilities.genericForm`.
- `capabilities.filePerRecord` — the record body is a file of its own.

## Conventions you must follow

These are **not** in the manifest: they are conventions of the data, documented
here so any editor produces byte-compatible output.

**Directory records (`filePerRecord: true`)**

```
data/pages/<id>/index.md            source body  (frontmatter + Markdown)
data/pages/<id>/index.<lang>.md     translation  (e.g. index.zh-CN.md)
data/pages/<id>/<asset files>       attachments, kept next to the body
```

- the record id is the directory name;
- frontmatter is delimited by `---` on its own line, YAML between, blank line
  before the body;
- deletions must leave attachments alone unless the caller explicitly asks to
  remove the whole record directory.

**List records (`file` + `rootKey`)**

- the file holds `{ "<rootKey>": … }`; tags use an array, profiles use a map
  keyed by profile id;
- writing replaces the whole list; there is no per-record file.

## i18n pairing

There is no locale column and no separate translations table: a translation is a
**sibling file whose name carries the locale**.

| Record kind | Source | Translation | Locale key |
|---|---|---|---|
| pages (dir) | `data/pages/<id>/index.md` | `data/pages/<id>/index.<lang>.md` | `<lang>` from the file name (`index.zh-CN.md` → `zh-CN`) |
| posts (dir) | `data/posts/<id>/index.md` | `data/posts/<id>/index.<lang>.md` | same rule |
| profiles / tags (list) | `data/profile.yml`, `data/tags.yml` | inline `i18n.<lang>` / `localizedNames` map | field marked `x-i18n` |

Rules an importer must follow:

- the source file is the record; every sibling is a translation **of that same
  record id** — never a record of its own;
- a translation may override only frontmatter fields and body; anything missing
  falls back to the source;
- BCP 47 tags, canonical casing (`zh-CN`, `pt-BR`); `en` and `zh-CN` are what the
  demo ships;
- when a translation is removed, delete the sibling file, not the directory.

## URLs and asset references

Generated routes (locale prefix is the site language, `en` / `zh-CN`):

| Entity | Route |
|---|---|
| post | `/<lang>/post/<id>/` |
| page | `/<lang>/p/<id>/` (the `about` page is also linked from the footer) |
| collection | `/<lang>/collection/<slug>/` |
| tags index | `/<lang>/search/?tags=<name>` |

Reference forms inside Markdown, in the order the renderer resolves them:

| Written as | Resolves to |
|---|---|
| `asset://<file>` | `/<base>/data/assets/<file>` (site-shared asset) |
| `/<path>` | prefixed with the deploy base path |
| `./x.png`, `x.png` | relative to the record directory (page/post attachment) |
| `../collection/x` inside a **page** | relative to the page's **route**, not the content directory |
| `post://<slug>` / `page://<id>` | the generated route above |

An importer that rewrites assets (WordPress media library, for example) should
map `asset://` and record-relative paths to its own storage, and rewrite
`src`/`href` accordingly; leaving them untouched keeps the files working when the
content is exported back to git.

## Consuming the contract from another CMS

1. Fetch `packages/shared/entities/entities.json` (or read it from the repo).
2. For each entity, load its `schema` and render a form from `properties`;
   `x-i18n` marks localizable fields, `x-format: markdown` marks a body field.
3. Read/write with your own YAML/Markdown layer, following the conventions
   above. Chronicle is not involved.

Chronicle itself keeps using its own pages: the entity layer is a seam, not a
replacement UI.
