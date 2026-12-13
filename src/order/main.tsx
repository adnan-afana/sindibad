import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { initLiveImages } from '../lib/live-images'
import '../index.css'
import './order.css'
import OrderPage from './OrderPage'

initLiveImages()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <OrderPage />
  </StrictMode>,
)
