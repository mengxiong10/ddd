import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './index.css'
import { PwaGate } from './ui/pwa/pwa-gate'
import { SHANHE_ART } from './ui/assets/registry'

document.documentElement.style.setProperty('--shanhe-scroll-image', `url("${SHANHE_ART.scroll}")`)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PwaGate>
      <App />
    </PwaGate>
  </StrictMode>
)
