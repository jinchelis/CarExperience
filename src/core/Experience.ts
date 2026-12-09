import { CabinRadio } from './CabinRadio'
import { RainWeather } from '../world/RainWeather'
import { WindshieldRain } from '../car/WindshieldRain'
import { WorldFoundation } from '../world/WorldFoundation'
import { WorldDiagnostics } from '../debug/WorldDiagnostics'
import { MiniatureCalibration } from '../debug/MiniatureCalibration'
import { DrivingDiagnostics } from '../debug/DrivingDiagnostics'
import { VehiclePhysics } from '../car/VehiclePhysics'
import { findRecoveryPose } from '../car/VehicleRecovery'
import { DrivingInput } from '../car/DrivingInput'
import { AutoCruise } from '../car/AutoCruise'
import { createRoadWheels } from '../car/RoadWheelAssembly'
import { createBodyPanelAssembly, type BodyPanelAssembly } from '../car/BodyPanelAssembly'
import { BodyPanelController } from '../car/BodyPanelController'
import { BodyPanelCalibration } from '../debug/BodyPanelCalibration'
import { createCockpitControls } from '../car/CockpitControls'
import { CockpitInteraction } from '../car/CockpitInteraction'
import { CockpitHotspotInspector } from '../debug/CockpitHotspotInspector'
import { getVehicleActions } from '../car/VehicleActions'
import { createDoorAssembly, type DoorAssembly } from '../car/DoorAssembly'
import { DoorController } from '../car/DoorController'
import { DoorCalibration } from '../debug/DoorCalibration'
import { HeadlightCalibration } from '../debug/HeadlightCalibration'
import { ExteriorLights } from '../car/ExteriorLights'
import { createWiperAssembly, type WiperAssembly } from '../car/WiperAssembly'
import { WiperController } from '../car/WiperController'
import { VehicleInput } from '../car/VehicleInput'
import { VehicleDiagnostics } from '../debug/VehicleDiagnostics'
import { createNeedleAssembly, type NeedleAssembly } from '../car/NeedleAssembly'
import { DashboardController } from '../car/DashboardController'
import { GaugeCalibration } from '../debug/GaugeCalibration'
import { CarState } from '../car/CarState'
import { EngineInput } from '../car/EngineInput'
import { EngineAudioController } from '../car/EngineAudioController'
import { WebAudioEngineVoice } from '../car/WebAudioEngineVoice'
import { EngineAudioDiagnostics } from '../debug/EngineAudioDiagnostics'
import { DashboardLighting } from '../car/DashboardLighting'
import { Box3, Mesh, PerspectiveCamera, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { AssetManager } from './AssetManager'
import { createRenderer } from './Renderer'
import { SceneManager } from './SceneManager'
import { inspectModel } from '../debug/ModelInspector'
import { Overlay } from '../debug/Overlay'
import { RouteMap } from '../debug/RouteMap'
import { VisualMeshInspector } from '../debug/VisualMeshInspector'
import { createSteeringAssembly, type SteeringAssembly } from '../car/SteeringAssembly'
import { SteeringController } from '../car/SteeringController'
import { CameraManager } from '../camera/CameraManager'
import { MiniatureCamera } from '../camera/MiniatureCamera'
import { WorldCameraClearance } from '../camera/WorldCameraClearance'
import { CockpitCalibration } from '../debug/CockpitCalibration'
import { PreStartDirector } from '../ui/PreStartDirector'
import { detectLanguage, type Language } from '../ui/i18n'

export class Experience {
  private world?: WorldFoundation
  private weather?: RainWeather
  private windshieldRain?: WindshieldRain
  private worldDiagnostics?: WorldDiagnostics
  private drivingDiagnostics?: DrivingDiagnostics
  private physics?: VehiclePhysics
  private poseRevision = 0
  private drivingInput?: DrivingInput
  private cruise?: AutoCruise
  private roadWheels?: ReturnType<typeof createRoadWheels>
  private miniatureCalibration?: MiniatureCalibration
  private bodyAssembly?: BodyPanelAssembly
  private bodyPanels?: BodyPanelController
  private bodyCalibration?: BodyPanelCalibration
  private interaction?: CockpitInteraction
  private hotspotInspector?: CockpitHotspotInspector
  private doorAssembly?: DoorAssembly
  private doors?: DoorController
  private doorCalibration?: DoorCalibration
  private headlightCalibration?: HeadlightCalibration
  private exteriorLights?: ExteriorLights
  private wiperAssembly?: WiperAssembly
  private wipers?: WiperController
  private vehicleInput?: VehicleInput
  private vehicleDiagnostics?: VehicleDiagnostics
  readonly carState = new CarState()
  private engineInput?: EngineInput
  private audioVoice = new WebAudioEngineVoice(undefined, import.meta.env.BASE_URL)
  private engineAudio = new EngineAudioController(this.audioVoice)
  private radio = new CabinRadio(import.meta.env.BASE_URL)
  private audioDiagnostics?: EngineAudioDiagnostics
  private needleAssembly?: NeedleAssembly
  private gauges?: DashboardController
  private gaugeCalibration?: GaugeCalibration
  private dashboard?: DashboardLighting
  private renderer
  private studio
  private camera = new PerspectiveCamera(40, 1, 0.01, 1000)
  private controls
  private language: Language = detectLanguage()
  private preStart: PreStartDirector
  private overlay: Overlay
  private routeMap?: RouteMap
  private inspector?: VisualMeshInspector
  private steering?: SteeringController
  private steeringAssembly?: SteeringAssembly
  private cameras?: CameraManager
  private calibration?: CockpitCalibration
  private previousTime = 0
  private disposed = false
  private radius = 1
  private container: HTMLElement
  private lastHudVisible = false

  constructor(container: HTMLElement) {
    this.container = container
    this.renderer = createRenderer(container)
    this.studio = new SceneManager(this.renderer)

    this.overlay = new Overlay(container, this.language, {
      recover: () => this.drivingInput?.recoverHere(),
      cruise: () => this.drivingInput?.toggleCruise(),
      route: route => { if (this.cruise) this.cruise.preference = route },
      timeOfDay: time => { this.studio.timeOfDay = time; this.preStart.setTimeOfDay(time) },
      weather: condition => { this.weather?.setCondition(condition, true) },
      autoWeather: active => { this.weather?.setAutoWeather(active) },
      headlights: mode => { this.carState.headlightMode = mode },
      wipers: mode => { this.carState.wiperControl = mode },
      music: this.radio.toggle,
      track: this.radio.select,
      camera: mode => { this.cameras?.setPlayerMode(mode) },
      engine: () => { this.carState.toggleEngine() },
      door: side => { this.carState.toggleDoor(side) },
      hood: () => { this.carState.toggleHood() },
      trunk: () => { this.carState.toggleTrunk() },
      signal: side => { this.carState.toggleIndicator(side) },
      hazards: () => { this.carState.toggleHazards() },
      language: lang => this.setLanguage(lang),
      replayIntro: () => {
        this.cameras?.setPlayerMode('miniature')
        this.preStart.replay()
      },
    })

    this.preStart = new PreStartDirector(container, this.language, {
      onStart: () => {
        // Warm up WebAudio context cleanly on first user gesture
        this.audioVoice.unlock()
      },
      onOpenControls: () => this.overlay.openHelp(),
      onLanguageChange: lang => this.setLanguage(lang),
      onTimePreview: time => {
        this.studio.timeOfDay = time
        this.preStart.setTimeOfDay(time)
      },
    })

    this.camera.position.set(6, 3, 6)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.07
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02
    window.addEventListener('resize', this.resize)
    this.resize()
  }

  private setLanguage(lang: Language) {
    this.language = lang
    this.preStart.setLanguage(lang)
    this.overlay.setLanguage(lang)
    this.routeMap?.setLanguage(lang)
    this.cameras?.setLanguage(lang)
    this.interaction?.setLanguage(lang)
  }

  async start() {
    this.renderer.setAnimationLoop(this.animate)
    try {
      const gltf = await new AssetManager().loadCar(event => this.preStart.setProgress(event))
      this.studio.vehicle.add(gltf.scene)
      if (this.disposed) { this.studio.dispose(); return }
      const summary = inspectModel(gltf.scene)
      const bounds = new Box3().setFromObject(gltf.scene, true)
      const size = bounds.getSize(new Vector3())
      if (bounds.isEmpty() || !size.toArray().every(Number.isFinite) || size.length() === 0) throw new Error('Model has no finite bounding box.')
      const center = bounds.getCenter(new Vector3())
      // Only the placement wrapper moves; imported mesh transforms/materials stay intact.
      this.studio.vehicle.position.set(-center.x, -bounds.min.y, -center.z)
      gltf.scene.traverse(node => {
        if (node instanceof Mesh) { node.castShadow = true; node.receiveShadow = true }
      })
      this.studio.fit(size)
      this.radius = size.length() / 2
      this.controls.target.set(0, size.y / 2, 0)
      this.camera.near = this.radius / 100
      this.controls.minDistance = this.radius * 0.15
      this.camera.far = this.radius * 100
      this.frameModel()
      this.exteriorLights = new ExteriorLights(gltf.scene)
      this.exteriorLights.update(this.carState)
      this.wiperAssembly = createWiperAssembly(gltf.scene)
      this.wipers = new WiperController(this.wiperAssembly)
      this.windshieldRain = WindshieldRain.create(gltf.scene, this.wiperAssembly)
      this.vehicleInput = new VehicleInput(this.carState)
      this.dashboard = new DashboardLighting(gltf.scene)
      this.dashboard.update(this.carState)
      this.steeringAssembly = createSteeringAssembly(gltf.scene)
      this.needleAssembly = createNeedleAssembly(gltf.scene, this.steeringAssembly.movedTriangles)
      this.gauges = new DashboardController(this.needleAssembly)
      this.gauges.update(this.carState)
      this.doorAssembly = createDoorAssembly(gltf.scene)
      this.exteriorLights.attachMirrors(this.doorAssembly)
      this.doors = new DoorController(this.doorAssembly)
      this.bodyAssembly = createBodyPanelAssembly(gltf.scene)
      this.bodyPanels = new BodyPanelController(this.bodyAssembly)
      this.preStart.setWorldStage()
      this.physics = await VehiclePhysics.create()
      if (this.disposed) { this.physics.dispose(); return }
      this.world = new WorldFoundation()
      await this.world.loadAssets(import.meta.env.BASE_URL)
      if (this.disposed) { this.world.dispose(); return }
      this.weather = new RainWeather(this.world.materials.road)
      this.studio.scene.add(this.world.root, this.weather.mesh)
      this.controls.maxDistance = 320
      this.camera.far = 700; this.camera.updateProjectionMatrix()
      this.world.installPhysics(this.physics)
      this.physics.reset(this.carState)
      this.carState.driving = true
      this.roadWheels = createRoadWheels(gltf.scene)
      this.roadWheels.update(this.physics.render(this.studio.vehicle))
      this.studio.captureEnvironment(this.renderer, this.studio.vehicle.position)
      this.cruise = new AutoCruise(this.world.network, this.physics, this.carState, this.world.wildlife)
      this.drivingInput = new DrivingInput(this.carState, this.recoverHere, this.cruise)
      this.engineInput = new EngineInput(this.carState)
      this.steering = new SteeringController(this.steeringAssembly)
      const miniature = new MiniatureCamera()
      const roadBounds = this.world.roadGeometry
      roadBounds.computeBoundingBox()
      miniature.frameWorld(this.world.dioramaBounds, roadBounds.boundingBox!, this.radius)
      miniature.resolveObstruction = new WorldCameraClearance(this.physics, this.radius).resolve
      this.cameras = new CameraManager(this.container, this.renderer.domElement, this.camera, this.controls, this.steeringAssembly, this.studio.vehicle, miniature)
      this.cameras.inputBlocked = () => this.preStart.blocksDrivingInput
      this.cameras.setLanguage(this.language)
      this.interaction = new CockpitInteraction(this.container, this.renderer.domElement, gltf.scene, createCockpitControls(gltf.scene, getVehicleActions(this.carState), this.carState), () => this.cameras!.camera, () => this.cameras!.mode === 'cockpit', active => this.cameras!.setInteractionMode(active))
      this.interaction.setLanguage(this.language)
      if (import.meta.env.DEV) this.inspector = new VisualMeshInspector(this.container, this.renderer.domElement, this.camera, gltf.scene)
      if (this.inspector) this.worldDiagnostics = new WorldDiagnostics(this.inspector.element, this.world, this.renderer, pose => this.physics!.reset(this.carState, pose))
      if (this.inspector) this.miniatureCalibration = new MiniatureCalibration(this.inspector.element, this.cameras)
      if (this.inspector) this.calibration = new CockpitCalibration(this.inspector.element, this.cameras)
      if (this.inspector && this.gauges) this.gaugeCalibration = new GaugeCalibration(this.inspector.element, this.gauges)
      if (this.inspector) this.vehicleDiagnostics = new VehicleDiagnostics(this.inspector.element, this.carState)
      if (this.inspector && this.physics) this.drivingDiagnostics = new DrivingDiagnostics(this.inspector.element, this.studio.vehicle, this.physics, this.carState, () => this.physics!.reset(this.carState))
      if (this.inspector) this.audioDiagnostics = new EngineAudioDiagnostics(this.inspector.element, this.audioVoice)
      if (this.inspector) this.headlightCalibration = new HeadlightCalibration(this.inspector.element, this.exteriorLights, this.carState, this.studio)
      if (this.inspector && this.doorAssembly && this.doors) this.doorCalibration = new DoorCalibration(this.inspector.element, this.doorAssembly, this.doors, this.carState)
      if (this.inspector && this.bodyAssembly && this.bodyPanels) this.bodyCalibration = new BodyPanelCalibration(this.inspector.element, this.bodyAssembly, this.bodyPanels, getVehicleActions(this.carState))
      if (this.inspector && this.interaction) this.hotspotInspector = new CockpitHotspotInspector(this.inspector.element, this.interaction)
      this.routeMap = new RouteMap(this.container, this.world.network, this.language)
      this.overlay.ready(size, summary.nodeCount, summary.meshCount)
      this.preStart.setReady()
      if (new URLSearchParams(window.location.search).has('skipIntro')) {
        this.preStart.completeImmediately()
      }
      console.info('SLS AMG dimensions (model units, X/Y/Z):', size.toArray())
    } catch (error) {
      if (this.disposed) return
      console.error('SLS AMG loading/initialization failed:', error)
      this.preStart.setError()
    }
  }

  private recoverHere = () => {
    if (!this.physics || !this.world) return
    const pose = findRecoveryPose(this.world.network, this.physics, this.world.wildlife)
    this.physics.reset(this.carState, pose)
    this.overlay.recovered(!!pose)
  }

  private frameModel() {
    const vertical = this.camera.fov * Math.PI / 360
    const horizontal = Math.atan(Math.tan(vertical) * this.camera.aspect)
    const distance = this.radius / Math.sin(Math.min(vertical, horizontal)) * 1.12
    this.controls.maxDistance = Math.max(this.radius * 12, distance * 2)
    this.camera.far = Math.max(this.radius * 100, distance * 3)
    this.camera.position.copy(this.controls.target).add(new Vector3(1.25, 0.65, 1.5).normalize().multiplyScalar(distance))
    this.camera.updateProjectionMatrix()
    this.controls.update()
  }

  private resize = () => {
    const width = Math.max(1, this.container.clientWidth)
    const height = Math.max(1, this.container.clientHeight)
    const aspect = width / height
    this.camera.aspect = aspect
    this.camera.updateProjectionMatrix()
    this.preStart.resize(aspect)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(width, height)
    this.cameras?.resize(aspect)
  }

  private animate = (time: number) => {
    const delta = this.previousTime ? (time - this.previousTime) / 1000 : 0
    this.previousTime = time
    if (this.physics) {
      this.physics.update(delta, this.carState, this.cruise?.update)
      this.roadWheels?.update(this.physics.render(this.studio.vehicle))
      if (this.poseRevision !== this.physics.poseRevision) {
        this.poseRevision = this.physics.poseRevision
        this.cameras?.reseed(false)
      }
    }
    this.world?.update(delta)
    if (this.cameras) this.cameras.update(delta)
    else this.controls.update(Math.min(delta, 0.1))

    if (this.cameras && this.preStart.controlsCamera) {
      this.preStart.update(delta, this.cameras.miniature.perspective, this.cameras.miniature.target)
    }

    const hudVisible = this.preStart.phase === 'active'
    if (hudVisible !== this.lastHudVisible) {
      this.lastHudVisible = hudVisible
      this.overlay.setHudVisible(hudVisible)
      this.routeMap?.setVisible(hudVisible)
      this.cameras?.setHudVisible(hudVisible)
      this.interaction?.setHudVisible(hudVisible)
    }

    const activeCamera = this.cameras && this.preStart.controlsCamera
      ? this.preStart.camera
      : (this.cameras?.camera ?? this.camera)

    const miniature = this.cameras?.mode === 'miniature' && !this.preStart.controlsCamera ? this.cameras.miniature : undefined
    const cockpit = this.cameras?.mode === 'cockpit' && !this.preStart.controlsCamera
    this.weather?.update(delta, activeCamera, cockpit)
    const overviewDist = this.preStart.controlsCamera
      ? activeCamera.position.distanceTo(this.studio.vehicle.position)
      : miniature?.camera.position.distanceTo(miniature.target)
    this.studio.update(this.studio.vehicle.position, overviewDist, delta, this.weather?.amount ?? 0, this.weather?.cloudAmount ?? 0)
    this.world?.setNightLighting(this.studio.nightBlend, this.studio.duskBlend, this.weather?.amount ?? 0)
    this.carState.setEnvironmentHeadlights(this.studio.headlightsRequested)
    this.carState.setEnvironmentWipers(this.weather?.wipersRequested ? 'LOW' : 'OFF')
    this.overlay.environment(this.studio.timeOfDay, this.weather?.condition ?? 'sunny', this.weather?.autoWeather ?? false, this.carState)
    this.overlay.vehicle(this.carState, this.cameras?.mode ?? 'miniature', this.weather?.autoWeather ?? false)
    if (this.cameras && this.inspector) this.inspector.setCamera(this.cameras.camera)
    if (!this.physics) this.carState.update(delta)
    this.exteriorLights?.update(this.carState)
    this.wipers?.update(delta, this.carState)
    this.windshieldRain?.update(delta, this.weather?.amount ?? 0, cockpit)
    this.doors?.update(delta, this.carState)
    this.bodyPanels?.update(delta, this.carState)
    this.interaction?.update(delta)
    this.hotspotInspector?.update()
    this.gauges?.update(this.carState)
    this.dashboard?.update(this.carState)
    this.engineAudio.update(this.carState, cockpit ? 'cockpit' : 'exterior')
    this.radio.update(delta, this.carState.engineLoad)
    this.overlay.music(this.radio.playing, this.radio.unavailable, this.radio.track)
    this.audioDiagnostics?.update()
    this.drivingDiagnostics?.update()
    this.worldDiagnostics?.update(this.studio.vehicle.position)
    this.headlightCalibration?.update()
    this.calibration?.update()
    this.steering?.update(delta, this.physics ? this.carState.steering : undefined)
    if (this.inspector && this.steering) this.inspector.setSteeringInfo(`${this.steering.debugText}\n\nE start/stop · W throttle · S brake/reverse\nIgnition: ${this.carState.ignition} · ${Math.round(this.carState.rpm)} RPM\nThrottle: ${this.carState.throttle} · Speed: ${this.carState.speed}\nAudio: ${this.engineAudio.available ? 'SLS acceleration recordings and synthesized V8 idle' : 'locked/loading or unavailable; see Audio diagnostics'}\nDashboard: ${this.dashboard?.status}\n${this.gauges?.debugText}\n\nHeadlights: ${this.carState.headlights ? 'ON' : 'OFF'} · Left: ${this.carState.leftIndicator} · Right: ${this.carState.rightIndicator}\nHazards: ${this.carState.hazardLights} · Blink: ${this.carState.blinkOn ? 'ON' : 'OFF'}\nBrake: ${this.carState.brakeLights} · Reverse: ${this.carState.reverseLights} · Wipers: ${this.carState.wiperMode}\n${this.wipers?.debugText}\n${this.exteriorLights?.debugText}\n\nDoors Z/V · left target ${this.carState.leftDoor.targetOpen ? 'OPEN' : 'CLOSED'}: ${(this.carState.leftDoor.openness * 100).toFixed(1)}% · right target ${this.carState.rightDoor.targetOpen ? 'OPEN' : 'CLOSED'}: ${(this.carState.rightDoor.openness * 100).toFixed(1)}%\n${this.doors?.debugText}\nHood B: ${this.carState.hood.targetOpen ? 'OPEN' : 'CLOSED'} ${(this.carState.hood.openness * 100).toFixed(1)}% · Trunk N: ${this.carState.trunk.targetOpen ? 'OPEN' : 'CLOSED'} ${(this.carState.trunk.openness * 100).toFixed(1)}%\n${this.bodyPanels?.debugText}`)
    if (this.physics && this.routeMap) {
      this.routeMap.update(time, this.studio.vehicle.position, this.studio.vehicle.quaternion,
        this.carState.speed, this.physics.poseRevision, this.cruise)
      this.overlay.setUpcoming(this.routeMap.upcomingLabel, this.routeMap.upcomingDistance)
    }
    if (this.cruise) this.overlay.cruise(this.cruise, this.carState.speed)
    this.overlay.update(delta)
    this.renderer.render(this.studio.scene, activeCamera)
  }

  dispose() {
    this.disposed = true
    this.renderer.setAnimationLoop(null)
    window.removeEventListener('resize', this.resize)
    this.preStart.dispose()
    this.overlay.dispose()
    this.hotspotInspector?.dispose()
    this.interaction?.dispose()
    this.bodyCalibration?.dispose()
    this.doorCalibration?.dispose()
    this.headlightCalibration?.dispose()
    this.vehicleDiagnostics?.dispose()
    this.audioDiagnostics?.dispose()
    this.drivingDiagnostics?.dispose()
    this.gaugeCalibration?.dispose()
    this.miniatureCalibration?.dispose()
    this.calibration?.dispose()
    this.cameras?.dispose()
    this.controls.dispose()
    this.inspector?.dispose()
    this.drivingInput?.dispose()
    this.cruise?.stop()
    this.roadWheels?.dispose()
    this.routeMap?.dispose()
    this.physics?.dispose()
    this.vehicleInput?.dispose()
    this.bodyAssembly?.dispose()
    this.doorAssembly?.dispose()
    this.windshieldRain?.dispose()
    this.weather?.dispose()
    this.wiperAssembly?.dispose()
    this.exteriorLights?.dispose()
    this.engineInput?.dispose()
    this.engineAudio.dispose()
    this.radio.dispose()
    this.needleAssembly?.dispose()
    this.dashboard?.dispose()
    this.steering?.dispose()
    this.steeringAssembly?.dispose()
    this.worldDiagnostics?.dispose()
    this.world?.dispose()
    this.studio.dispose()
    this.renderer.dispose()
    this.container.replaceChildren()
  }
}
