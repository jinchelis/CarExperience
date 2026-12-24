import './styles/main.css'
import { Experience } from './core/Experience'

const app = document.querySelector<HTMLDivElement>('#app')!
try {
  const experience = new Experience(app)
  if (typeof window !== 'undefined') (window as unknown as { experience: Experience }).experience = experience
  void experience.start()
  import.meta.hot?.dispose(() => experience.dispose())
} catch (error) {
  console.error(error)
  app.textContent = 'Unable to start Car Experience. Please enable WebGL 2 in your browser.'
}

// Photo Mode toggle (Shift+H): cleanly hides all HUD overlays for pure 3D screenshots!
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', e => {
    if (e.shiftKey && e.code === 'KeyH' && !e.repeat) {
      e.preventDefault()
      e.stopImmediatePropagation()
      document.documentElement.classList.toggle('photo-mode')
    }
  }, true)
}

// Register lightweight static-asset caching Service Worker for PWA & faster repeat loads
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const isSecureContext = window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
  if (isSecureContext) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(`${import.meta.env.BASE_URL}service-worker.js`).catch(() => {
        /* ignore SW registration failure in restricted environments */
      })
    })
  }
}
