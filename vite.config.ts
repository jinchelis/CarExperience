import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    chunkSizeWarningLimit: 5000,
    rollupOptions: {
      output: {
        manualChunks(rawId) {
          const id = rawId.replace(/\\/g, '/')
          if (id.includes('node_modules/@dimforge/rapier3d-compat')) return 'vendor-rapier'
          if (id.includes('node_modules/three')) return 'vendor-three'
          if (id.includes('/src/world/ExamGrounds') || id.includes('/src/world/ExamCourseData') || id.includes('/src/car/PracticeSedanRig') || id.includes('/src/car/LiveMirrors') || id.includes('/src/ui/TrainingPanel')) {
            return 'mode-exam'
          }
          if (id.includes('/src/world/WorldFoundation') || id.includes('/src/world/Neighborhood') || id.includes('/src/world/TownDistricts') || id.includes('/src/world/Waterfowl') || id.includes('/src/world/DioramaDetails')) {
            return 'mode-scenic'
          }
          return undefined
        },
      },
    },
  },
})
