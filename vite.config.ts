import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    chunkSizeWarningLimit: 3500,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-rapier', test: /node_modules[\\/]@dimforge[\\/]rapier3d-compat/ },
            { name: 'vendor-three', test: /node_modules[\\/]three/ },
            {
              name: 'mode-exam',
              test: /[\\/]src[\\/](world[\\/](ExamGrounds|ExamCourseData)|car[\\/](PracticeSedanRig|LiveMirrors)|ui[\\/]TrainingPanel|exam[\\/])/,
            },
            {
              name: 'mode-scenic',
              test: /[\\/]src[\\/](world[\\/](WorldFoundation|Neighborhood|TownDistricts|Waterfowl|DioramaDetails|RainWeather)|car[\\/](AutoCruise|DoorAssembly|DoorController|BodyPanelAssembly|BodyPanelController|CockpitControls|CockpitInteraction|ExteriorLights|WiperAssembly|WiperController|WindshieldRain|DashboardLighting|DashboardController|SteeringAssembly|SteeringController|NeedleAssembly|RoadWheelAssembly|VehicleRecovery)|camera[\\/]WorldCameraClearance|debug[\\/]RouteMap)/,
            },
          ],
        },
      },
    },
  },
})
