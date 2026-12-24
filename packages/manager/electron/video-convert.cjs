'use strict';
/**
 * Chronicle — background video conversion (shared, Node-only)
 *
 * The CMS runs the same ffmpeg pipeline as `scripts/convert-video.mjs` when a
 * background VIDEO is selected: compress the source to a web-ready H.264 and
 * extract a fallback first-frame poster.
 *
 * Two output shapes are supported:
 *   - Default (legacy single-background callers):
 *       data/background/background.mp4
 *       data/background/background_alt.<ext>
 *   - Explicit layer (`outputBase` option):
 *       data/background/<outputBase>.mp4
 *       data/background/<outputBase>-poster.<ext>
 *     The layer callers derive `outputBase` from the source name + target max
 *     height, so the converted file has its own URL and never overwrites the
 *     author's original upload.
 *
 * ffmpeg is NOT a hard dependency — `convertBackgroundVideo` returns `null` when
 * it is absent, and callers fall back to a plain copy (browser-native first
 * frame still provides a poster).
 */

const { execFile } = require('node:child_process');
const { existsSync, unlinkSync, renameSync, mkdirSync } = require('node:fs');
const { basename, extname, join, resolve } = require('node:path');

// Default target directory: data/background/ (the template's canonical background
// dir). This module lives at packages/manager/electron/, so repo root is 3 up.
const REPO_ROOT = resolve(__dirname, '..', '..', '..');
const DEFAULT_BG_DIR = join(REPO_ROOT, 'data', 'background');

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message));
      else resolve(stdout);
    });
  });
}

async function has(cmd) {
  try { await run(cmd, ['-version']); return true; } catch { return false; }
}

/** ffmpeg arguments for the H.264 background encode (pure helper for tests). */
function buildVideoArgs(input, output, opts = {}) {
  const maxHeight = Math.max(144, Math.min(2160, Math.round(Number(opts.maxHeight) || 720)));
  return [
    '-y', '-i', input,
    '-vf', `scale=-2:'min(${maxHeight},ih)'`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', String(opts.crf ?? 26),
    '-an', '-movflags', '+faststart',
    output,
  ];
}

/** ffmpeg arguments for the first-frame poster (pure helper for tests). */
function buildPosterArgs(input, output, posterExt = 'jpg') {
  const args = ['-y', '-ss', '0', '-i', input, '-frames:v', '1'];
  if (posterExt === 'webp') args.push('-c:v', 'libwebp', '-q:v', '80');
  else if (posterExt === 'png') args.push('-c:v', 'png');
  else args.push('-q:v', '2'); // jpg/jpeg → mjpeg
  args.push(output);
  return args;
}

/** Keep outputBase a safe single path token; empty → use the legacy names. */
function safeOutputBase(value) {
  const cleaned = String(value || '').normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || '';
}

/** Resolve output paths/URLs for legacy or explicit-layer conversion. */
function resolveVideoOutputNames(targetDir, opts = {}) {
  const posterExt = String(opts.posterExt || 'jpg').replace(/^\./, '').toLowerCase();
  const outputBase = safeOutputBase(opts.outputBase);
  if (outputBase) {
    const videoName = `${outputBase}.mp4`;
    const posterName = `${outputBase}-poster.${posterExt}`;
    return {
      legacy: false,
      outputBase,
      posterExt,
      videoAbs: join(targetDir, videoName),
      tmpAbs: join(targetDir, `.${outputBase}.tmp.mp4`),
      posterAbs: join(targetDir, posterName),
      videoUrl: `/data/background/${videoName}`,
      posterUrl: `/data/background/${posterName}`,
    };
  }
  return {
    legacy: true,
    outputBase: '',
    posterExt,
    videoAbs: join(targetDir, 'background.mp4'),
    tmpAbs: join(targetDir, '.background.tmp.mp4'),
    posterAbs: join(targetDir, `background_alt.${posterExt}`),
    videoUrl: '/data/background/background.mp4',
    posterUrl: `/data/background/background_alt.${posterExt}`,
  };
}

/**
 * Convert `sourceAbs` into a compressed H.264 video + first-frame poster.
 *
 * Ordering is deliberate: the video is compressed FIRST (to a temp file), and the
 * fallback first-frame poster is extracted only after that succeeds. If the video
 * compression fails, nothing is written — the poster stays "in the belly" (烂在
 * 肚子里不输出) and the caller keeps the plain-copy fallback.
 *
 * @param {string} sourceAbs absolute path to the source video
 * @param {string} targetDir absolute path to data/background/
 * @param {{ posterExt?: string, crf?: number, maxHeight?: number, outputBase?: string }} opts
 * @returns {Promise<{ videoUrl: string, posterUrl: string } | null>}
 */
async function convertBackgroundVideo(sourceAbs, targetDir, opts = {}) {
  if (!sourceAbs || !existsSync(sourceAbs)) return null;
  if (!(await has('ffmpeg'))) {
    console.warn('[chronicle] ffmpeg not found — skipping video compression (plain copy fallback)');
    return null;
  }

  // Default output dir is data/background/ unless the caller specifies one.
  targetDir = targetDir || DEFAULT_BG_DIR;
  const names = resolveVideoOutputNames(targetDir, opts);

  try {
    if (!existsSync(targetDir)) mkdirSync(targetDir, { recursive: true });

    // 1. Compress the video first → temp file. If this fails, nothing is written
    //    (no poster, no replacement) and the plain-copy fallback stays in place.
    if (existsSync(names.tmpAbs)) unlinkSync(names.tmpAbs);
    await run('ffmpeg', buildVideoArgs(sourceAbs, names.tmpAbs, opts));

    // 2. Video compressed OK → extract the fallback first frame (best-effort).
    //    A poster failure must not throw away a good video, so we catch it here
    //    and continue with a video-only result.
    let posterUrl = '';
    try {
      if (existsSync(names.posterAbs)) unlinkSync(names.posterAbs);
      await run('ffmpeg', buildPosterArgs(sourceAbs, names.posterAbs, names.posterExt));
      posterUrl = names.posterUrl;
    } catch (e) {
      console.warn('[chronicle] poster extraction failed (continuing without poster):', e.message);
      try { if (existsSync(names.posterAbs)) unlinkSync(names.posterAbs); } catch {}
    }

    // 3. Replace the target video in place (ffmpeg can't edit in-place).
    if (existsSync(names.videoAbs)) unlinkSync(names.videoAbs);
    renameSync(names.tmpAbs, names.videoAbs);

    return { videoUrl: names.videoUrl, posterUrl };
  } catch (e) {
    try { if (existsSync(names.tmpAbs)) unlinkSync(names.tmpAbs); } catch {}
    console.error('[chronicle] convertBackgroundVideo failed:', e.message);
    return null;
  }
}

module.exports = {
  convertBackgroundVideo,
  buildVideoArgs,
  buildPosterArgs,
  resolveVideoOutputNames,
  safeOutputBase,
};
