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
          if (
            id.includes('/src/world/ExamGrounds') ||
            id.includes('/src/world/ExamCourseData') ||
            id.includes('/src/car/PracticeSedanRig') ||
            id.includes('/src/car/LiveMirrors') ||
            id.includes('/src/ui/TrainingPanel') ||
            id.includes('/src/exam/')
          ) {
            return 'mode-exam'
          }
          if (
            id.includes('/src/world/WorldFoundation') ||
            id.includes('/src/world/Neighborhood') ||
            id.includes('/src/world/TownDistricts') ||
            id.includes('/src/world/Waterfowl') ||
            id.includes('/src/world/DioramaDetails') ||
            id.includes('/src/world/RainWeather') ||
            id.includes('/src/car/AutoCruise') ||
            id.includes('/src/car/DoorAssembly') ||
            id.includes('/src/car/DoorController') ||
            id.includes('/src/car/BodyPanelAssembly') ||
            id.includes('/src/car/BodyPanelController') ||
            id.includes('/src/car/CockpitControls') ||
            id.includes('/src/car/CockpitInteraction') ||
            id.includes('/src/car/ExteriorLights') ||
            id.includes('/src/car/WiperAssembly') ||
            id.includes('/src/car/WiperController') ||
            id.includes('/src/car/WindshieldRain') ||
            id.includes('/src/car/DashboardLighting') ||
            id.includes('/src/car/DashboardController') ||
            id.includes('/src/car/SteeringAssembly') ||
            id.includes('/src/car/SteeringController') ||
            id.includes('/src/car/NeedleAssembly') ||
            id.includes('/src/car/RoadWheelAssembly') ||
            id.includes('/src/car/VehicleRecovery') ||
            id.includes('/src/camera/WorldCameraClearance') ||
            id.includes('/src/debug/RouteMap')
          ) {
            return 'mode-scenic'
          }
          return undefined
        },
      },
    },
  },
})
