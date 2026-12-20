import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { takeLinkFromLocation } from './lib/phoneLink'

// Before anything renders: a phone link's token leaves the address bar and history at once.
const initialLink = takeLinkFromLocation()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App initialLink={initialLink} />
  </StrictMode>,
)
