import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import './story.css'
import StoryPage from './StoryPage'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoryPage />
  </StrictMode>,
)
