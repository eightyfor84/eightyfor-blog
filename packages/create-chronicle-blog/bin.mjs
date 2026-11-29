#!/usr/bin/env node
/**
 * create-chronicle-blog — scaffold a Chronicle site.
 *
 *   npm create chronicle-blog my-site
 *   npx create-chronicle-blog my-site --from /path/to/chronicle --no-install
 *
 * The scaffolder copies a Chronicle checkout (or a GitHub tarball), replaces
 * `data/` with the bundled starter content and rewrites package.json for a
 * standalone site. It never installs into an existing checkout.
 */
import { main } from './lib.mjs'

main(process.argv.slice(2)).catch((error) => {
  console.error(`\n[create-chronicle-blog] ${error?.message || error}`)
  process.exit(1)
})
