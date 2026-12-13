import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { initLiveImages } from '../lib/live-images'
import '../index.css'
import './story.css'
import StoryPage from './StoryPage'

initLiveImages()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoryPage />
  </StrictMode>,
)
