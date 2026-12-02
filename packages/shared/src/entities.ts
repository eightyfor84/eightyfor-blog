/**
 * Entity registry — the interop layer for content that other CMSes may edit.
 *
 * An entity describes *data* (where it lives, how a list is shaped, what a
 * record looks like). It never names a Vue component: `ui.chronicle` is a
 * capability hint the Chronicle CMS may honour, while any other CMS can render
 * the same schema with its own form widgets.
 *
 * Keep this list data-only; the managers (pages/tags/profiles) still own their
 * editing experience and only read/write through these descriptors.
 */

export interface EntityCollection {
  /** File that stores the list (yaml/json). Mutually exclusive with `dir`. */
  file?: string
  format: 'yaml' | 'json' | 'markdown'
  /** Key holding the array in that file; omit when the file *is* the array. */
  rootKey?: string
  /** Directory holding one sub-directory per record (pages). */
  dir?: string
}

export interface EntityCapabilities {
  /** Component id the Chronicle CMS prefers; other CMSes ignore it. */
  chronicleEditor?: string
  /** Whether the record can be represented by a plain schema form. */
  genericForm: boolean
  /** Record body lives in its own file(s) rather than the list file. */
  filePerRecord?: boolean
}

export interface EntityDefinition {
  id: string
  /** JSON Schema $id describing one record (and, via x-entity, the list). */
  schemaId: string
  collection: EntityCollection
  capabilities: EntityCapabilities
}

export const ENTITIES: EntityDefinition[] = [
  {
    id: 'profiles',
    schemaId: 'chronicle:entity/profiles',
    collection: { file: 'data/profile.yml', format: 'yaml', rootKey: 'profiles' },
    capabilities: { chronicleEditor: 'profiles-settings', genericForm: true },
  },
  {
    id: 'tags',
    schemaId: 'chronicle:entity/tags',
    collection: { file: 'data/tags.yml', format: 'yaml', rootKey: 'tags' },
    capabilities: { chronicleEditor: 'tags-settings', genericForm: true },
  },
  {
    id: 'collections',
    schemaId: 'chronicle:entity/collections',
    collection: { file: 'data/plugins/collections/content.yml', format: 'yaml', rootKey: 'collections' },
    capabilities: { chronicleEditor: 'schema-settings', genericForm: true },
  },
  {
    id: 'friends',
    schemaId: 'chronicle:entity/friends',
    collection: { file: 'data/plugins/friends/content.yml', format: 'yaml', rootKey: 'cards' },
    capabilities: { chronicleEditor: 'schema-settings', genericForm: true },
  },
  {
    id: 'pages',
    schemaId: 'chronicle:entity/pages',
    collection: {
      dir: 'data/pages',
      format: 'markdown',
    },
    capabilities: { chronicleEditor: 'pages-manager', genericForm: true, filePerRecord: true },
  },
]

export function getEntity(id: string): EntityDefinition | undefined {
  return ENTITIES.find((entity) => entity.id === id)
}
