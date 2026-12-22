import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { takeLinkFromLocation } from './lib/phoneLink'
import { askToKeepStorage } from './lib/storage'

// Before anything renders: a phone link's token leaves the address bar and history at once.
const initialLink = takeLinkFromLocation()

// Once, quietly, in the installed app: ask the browser to keep local recipes when space runs low.
void askToKeepStorage()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App initialLink={initialLink} />
  </StrictMode>,
)
