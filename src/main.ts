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
  app.textContent = 'Unable to start the studio. Please enable WebGL 2 in your browser.'
}
