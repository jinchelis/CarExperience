import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export const CAR_PATH = `${import.meta.env.BASE_URL}models/cars/2010_mercedes-benz_sls_amg.glb`
export const PRACTICE_SEDAN_PATH = `${import.meta.env.BASE_URL}models/cars/practice_sedan.glb`

export class AssetManager {
  loadCar(onProgress: (event: ProgressEvent) => void) {
    return new GLTFLoader().loadAsync(CAR_PATH, onProgress)
  }

  loadPracticeSedan(onProgress: (event: ProgressEvent) => void) {
    return new GLTFLoader().loadAsync(PRACTICE_SEDAN_PATH, onProgress)
  }
}
