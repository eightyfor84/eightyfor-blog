import path from 'node:path'

/**
 * Astro's content store requires `filePath` to be relative to the site root;
 * an absolute path makes `astro check`/`astro sync` fail. The data directory
 * usually sits outside the Astro package (`../../data`), which is fine as long
 * as the stored path is relative.
 */
export function toContentFilePath(filePath: string): string {
  return path.relative(process.cwd(), filePath).split(path.sep).join('/')
}
