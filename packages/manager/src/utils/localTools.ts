export const GALLERY_DEV_PORT = 8322

/** Dev-only Gallery URL on the same host as the manager window. */
export function galleryDevUrl(): string {
  const host = typeof window !== 'undefined' && window.location.hostname
    ? window.location.hostname
    : 'localhost'
  return `http://${host}:${GALLERY_DEV_PORT}/__gallery`
}
