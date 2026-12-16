import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { initLiveImages } from '../lib/live-images'
import '../index.css'
import './rewards.css'
import RewardsPage from './RewardsPage'

initLiveImages()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RewardsPage />
  </StrictMode>,
)
