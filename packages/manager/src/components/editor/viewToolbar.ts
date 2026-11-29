import { Icons } from '../../utils/icons'

/** Shared view controls for every editor body module. */
export interface EditorViewTool {
  type: 'button'
  id: string
  label: string
  icon: string
  action: string
}

export function layoutTools(options: { slideshow?: boolean } = {}): EditorViewTool[] {
  const tools: EditorViewTool[] = []
  if (options.slideshow) {
    tools.push({ type: 'button', id: 'mode-slideshow', label: 'Slideshow', icon: Icons.slideshow, action: 'layout:slideshow' })
  }
  tools.push(
    { type: 'button', id: 'mode-split', label: 'Split', icon: Icons.columns, action: 'layout:split' },
    { type: 'button', id: 'mode-edit', label: 'Edit', icon: Icons.edit, action: 'layout:edit' },
  )
  if (!options.slideshow) {
    tools.push({ type: 'button', id: 'mode-preview', label: 'Preview', icon: Icons.eye, action: 'layout:preview' })
  }
  return tools
}

export function fontTools(): EditorViewTool[] {
  return [
    { type: 'button', id: 'font-sans', label: 'Sans', icon: Icons.fontSans, action: 'font:sans' },
    { type: 'button', id: 'font-serif', label: 'Serif', icon: Icons.fontSerif, action: 'font:serif' },
    { type: 'button', id: 'font-mono', label: 'Mono', icon: Icons.fontMono, action: 'font:mono' },
  ]
}

export function viewGroups(options: { slideshow?: boolean } = {}) {
  return [{ tools: layoutTools({ slideshow: options.slideshow }) }]
}
