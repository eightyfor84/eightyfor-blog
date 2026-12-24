#!/usr/bin/env node

/**
 * Chronicle Gen CLI
 *
 * Content generation entry point. Can be called standalone or embedded
 * in the Electron desktop app.
 *
 * Usage:
 *   npx chronicle-gen build              Full SSG build
 *   npx chronicle-gen cdn purge|warm     CDN cache management
 */

import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')

const command = process.argv[2] || 'help'

switch (command) {
  case 'build':
  case 'b': {
    import('../src/builder/astro.mjs').then(({ buildCommand }) => {
      buildCommand(process.argv.slice(3));
    });
    break
  }
  case 'cdn':
  case 'c': {
    import('../src/commands/cdn.mjs').then(({ cdnCommand }) => {
      cdnCommand(process.argv.slice(3));
    });
    break;
  }
  case 'migrate':
  case 'm': {
    import('../src/commands/migrate.mjs').then(({ migrateCommand }) => {
      migrateCommand(process.argv.slice(3));
    });
    break
  }
  case 'appearance': {
    import('../src/commands/appearance.mjs').then(({ appearanceCommand }) => {
      appearanceCommand(process.argv.slice(3));
    });
    break
  }
  case 'plugin':
  case 'language': {
    import('../src/commands/packages.mjs').then(({ packageCommand }) => {
      packageCommand(command, process.argv.slice(3));
    });
    break
  }
  case 'help':
  case '--help':
  case '-h':
  default: {
    console.log(`Chronicle Gen — Content Generation

Usage: npx chronicle-gen <command> [options]

Commands:
  build, b     Run Astro SSG build
  migrate, m   Upgrade a data directory to the current content model
  appearance   Import design tokens from another Astro theme
  cdn, c       CDN cache management (purge, warm)
  plugin       Install or list plugin packages
  language     Install or list language pack packages

Build Options:
  --dataDir, -d   <path>   Path to data directory
  --codeDir, -c   <path>   Path to Astro project directory
  --targetDir, -t <path>   Where to place final build output
  --granularity, -g <full|posts|index>  Build granularity (default: full)
  --keep-astro-cache       Keep the .astro content cache between builds
  --profile                Time every build phase and hook; writes
                           .chronicle/build-profile.json and prints a table

Package Options:
  plugin add <package>     Install a plugin package (npm name or local .tgz)
  language add <package>   Install a language pack package
  plugin list              List installed external plugins
  language list            List built-in and installed language packs
  --registry, -r <url>     npm registry to use (default: npm's configured source)
  --force                  Replace an already installed package
  --json                   Print the result as JSON
  --codeDir, -c <path>     Template directory (default: packages/template-astro)

Migrate Options:
  --dataDir, -d   <path>   Path to data directory (default: data)
  --dry-run, -n            Print the plan without writing anything
  --json                   Print the report as JSON
`)
    break
  }
}
