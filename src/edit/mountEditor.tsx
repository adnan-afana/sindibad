import { createRoot } from 'react-dom/client'
import LiveEditor from './LiveEditor'
import './edit.css'

export function mountEditor(editKey: string) {
  if (document.getElementById('live-editor')) return
  const host = document.createElement('div')
  host.id = 'live-editor'
  document.body.appendChild(host)
  document.documentElement.setAttribute('data-live-edit', '')
  createRoot(host).render(<LiveEditor editKey={editKey} />)
}
