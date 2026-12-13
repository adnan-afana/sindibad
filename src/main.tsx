import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { initLiveImages } from './lib/live-images'
import './index.css'
import App from './App'

initLiveImages()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
