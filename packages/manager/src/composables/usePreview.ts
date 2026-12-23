import { reactive } from 'vue'

export interface PreviewFile {
  name: string
  path: string
  type: string
}

const state = reactive({
  visible: false,
  file: null as PreviewFile | null,
  // Image mode
  mode: 'file' as 'file' | 'image',
  imageSrc: '',
  imageTitle: '',
  directText: '',
  directHtml: '',
})

// Image zoom/pan state
const imgState = reactive({
  scale: 1,
  x: 0,
  y: 0,
  isDragging: false,
  startX: 0,
  startY: 0,
})

function resetImgState() {
  imgState.scale = 1
  imgState.x = 0
  imgState.y = 0
  imgState.isDragging = false
}

export function usePreview() {
  function openPreview(file: PreviewFile) {
    state.file = file
    state.mode = 'file'
    state.imageSrc = ''
    state.imageTitle = ''
    state.directText = ''
    state.visible = true
  }

  function openImagePreview(src: string, title = '') {
    state.imageSrc = src
    state.imageTitle = title
    state.mode = 'image'
    state.file = null
    state.directText = ''
    state.visible = true
    resetImgState()
  }

  // Code snapshots (long code blocks) aren't files on disk: render the text
  // directly, with a blob URL as the download target.
  function openTextPreview(name: string, text: string, html = '') {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    state.file = { name, path: url, type: 'Code/Text' }
    state.mode = 'file'
    state.imageSrc = ''
    state.imageTitle = ''
    state.directText = text
    state.directHtml = html
    state.visible = true
  }

  function closePreview() {
    state.visible = false
    state.file = null
    state.imageSrc = ''
    state.imageTitle = ''
    state.directText = ''
    state.directHtml = ''
    state.mode = 'file'
    resetImgState()
  }

  return {
    state,
    imgState,
    openPreview,
    openImagePreview,
    openTextPreview,
    closePreview,
    resetImgState,
  }
}
