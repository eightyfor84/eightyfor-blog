import { Icons } from '../../utils/icons'
import { fontTools, viewGroups } from './viewToolbar'

export function getSourceToolbarConfig() {
  return {
    tabs: [
      {
        id: 'start', label: 'Start', icon: Icons.edit,
        groups: [
          {
            tools: [
              { type: 'button', id: 'media', label: 'Media', icon: Icons.media, action: 'openMediaModal' },
              { type: 'button', id: 'link', label: 'Link', icon: Icons.link, action: 'openLinkModal' },
              { type: 'button', id: 'table', label: 'Table', icon: Icons.table, action: 'openTableModal' },
            ]
          },
          {
            tools: [
              { type: 'button', id: 'columns-new', label: 'New view', icon: Icons.plus, action: 'columns:new' },
            ]
          },
          {
            tools: fontTools(),
          },
          {
            tools: [
              { type: 'spacer' },
              { type: 'button', id: 'wordcount', label: '', icon: '', isStats: true },
            ]
          },
        ]
      },
      {
        id: 'insert', label: 'Insert', icon: Icons.plus,
        groups: [
          {
            tools: [
              { type: 'button', id: 'media-lg', label: 'Media', icon: Icons.media, action: 'openMediaModal' },
              { type: 'button', id: 'link-lg', label: 'Link', icon: Icons.link, action: 'openLinkModal' },
              { type: 'button', id: 'table-lg', label: 'Table', icon: Icons.table, action: 'openTableModal' },
            ]
          },
          {
            tools: [
              { type: 'button', id: 'code', label: 'Code', icon: Icons.codeTag, action: 'insertCode' },
              { type: 'button', id: 'math', label: 'Formula', icon: Icons.formula, action: 'openMathModal' },
              { type: 'button', id: 'todo', label: 'Todo', icon: Icons.todo, action: 'insertTodo' },
              { type: 'button', id: 'footnote', label: 'Footnote', icon: Icons.hash, action: 'insertFootnote' },
              { type: 'button', id: 'quote', label: 'Quote', icon: Icons.quote, action: 'insertQuote' },
              { type: 'button', id: 'details', label: 'Collapsible', icon: Icons.chevron, action: 'insertDetails' },
              { type: 'button', id: 'profile-card', label: 'Profile Card', icon: Icons.person, action: 'insertProfileCard' },
            ]
          }
        ]
      },
      {
        id: 'view', label: 'View', icon: Icons.eye,
        groups: [
          ...viewGroups(),
          {
            tools: [
              { type: 'button', id: 'columns-new', label: 'New view', icon: Icons.plus, action: 'columns:new' },
              { type: 'button', id: 'columns-close', label: 'Close all views', icon: Icons.close, action: 'columns:close' },
            ]
          }
        ]
      },
      {
        id: 'multilingual', label: 'Multilingual', icon: Icons.globe,
        groups: [
          {
            tools: [
              { type: 'button', id: 'columns-new', label: 'New view', icon: Icons.plus, action: 'columns:new' },
            ]
          },
          {
            tools: [
              { type: 'button', id: 'languages-manage', label: 'Languages', icon: Icons.globe, action: 'languages:manage' },
            ]
          }
        ]
      },
    ]
  }
}

