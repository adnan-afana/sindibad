import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import './order.css'
import OrderPage from './OrderPage'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <OrderPage />
  </StrictMode>,
)
