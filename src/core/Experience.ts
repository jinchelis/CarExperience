import { Box3, Euler, Mesh, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { AssetManager } from './AssetManager'
import { CabinRadio } from './CabinRadio'
import {
  GRAPHICS_PROFILES,
  requiresReloadForPresetChange,
  resolveInitialGraphics,
  saveGraphicsPreset,
  type GraphicsPreset,
  type GraphicsProfile,
} from './GraphicsSettings'
import { createRenderer } from './Renderer'
import { SceneManager } from './SceneManager'
import { CarState } from '../car/CarState'
import { slsSpec, viosSpec } from '../car/DrivingConfig'
import { DrivingInput } from '../car/DrivingInput'
import { EngineAudioController } from '../car/EngineAudioController'
import { EngineInput } from '../car/EngineInput'
import { GamepadInput } from '../car/GamepadInput'
import { getVehicleActions } from '../car/VehicleActions'
import { VehicleInput } from '../car/VehicleInput'
import { VehiclePhysics } from '../car/VehiclePhysics'
import { WebAudioEngineVoice } from '../car/WebAudioEngineVoice'
import { CameraManager } from '../camera/CameraManager'
import { MiniatureCamera } from '../camera/MiniatureCamera'
import { inspectModel } from '../debug/ModelInspector'
import { Overlay } from '../debug/Overlay'
import { OnboardingModal } from '../ui/OnboardingModal'
import { PreStartDirector, type ExperienceMode } from '../ui/PreStartDirector'
import { detectLanguage, type Language } from '../ui/i18n'

// Type-only imports for lazy-loaded mode modules (keeps Exam vs Scenic bundles 100% isolated!)
import type { RainWeather } from '../world/RainWeather'
import type { AutoCruise } from '../car/AutoCruise'
import type { BodyPanelAssembly } from '../car/BodyPanelAssembly'
import type { BodyPanelController } from '../car/BodyPanelController'
import type { CockpitInteraction } from '../car/CockpitInteraction'
import type { DashboardController } from '../car/DashboardController'
import type { DashboardLighting } from '../car/DashboardLighting'
import type { DoorAssembly } from '../car/DoorAssembly'
import type { DoorController } from '../car/DoorController'
import type { ExteriorLights } from '../car/ExteriorLights'
import type { NeedleAssembly } from '../car/NeedleAssembly'
import type { PracticeSedanRig } from '../car/PracticeSedanRig'
import type { SteeringAssembly } from '../car/SteeringAssembly'
import type { SteeringController } from '../car/SteeringController'
import type { WindshieldRain } from '../car/WindshieldRain'
import type { WiperAssembly } from '../car/WiperAssembly'
import type { WiperController } from '../car/WiperController'
import type { RouteMap } from '../debug/RouteMap'
import type { VisualMeshInspector } from '../debug/VisualMeshInspector'
import type { ExamDemoDriver } from '../exam/ExamDemoDriver'
import type { ExamScoring } from '../exam/ExamScoring'
import type { ExamTrafficCars } from '../exam/ExamTrafficCars'
import type { ExamVoice } from '../exam/ExamVoice'
import type { TrainingPanel } from '../ui/TrainingPanel'
import type { ExamStationId } from '../world/ExamCourseData'
import type { ExamGrounds } from '../world/ExamGrounds'
import type { WorldFoundation } from '../world/WorldFoundation'

function resolveInitialMode(): ExperienceMode {
  if (typeof window === 'undefined') return 'exam'
  const param = new URLSearchParams(window.location.search).get('mode')
  return param === 'scenic' ? 'scenic' : 'exam'
}

export class Experience {
  readonly mode: ExperienceMode = resolveInitialMode()
  readonly carState = new CarState()

  // Lazy-loaded world & vehicle instances
  private world?: WorldFoundation
  private examGrounds?: ExamGrounds
  private practiceRig?: PracticeSedanRig
  private trainingPanel?: TrainingPanel
  private examVoice?: ExamVoice
  private examScoring?: ExamScoring
  private examDemo?: ExamDemoDriver
  private examTraffic?: ExamTrafficCars
  private evaluateBay?: typeof import('../world/ExamCourseData').evaluateNearestBay
  private inSpeedZone?: typeof import('../world/ExamCourseData').isInSpeedChangeZone

  private weather?: RainWeather
  private windshieldRain?: WindshieldRain
  private physics?: VehiclePhysics
  private poseRevision = 0
  private drivingInput?: DrivingInput
  private gamepadInput?: GamepadInput
  private cruise?: AutoCruise
  private roadWheels?: ReturnType<typeof import('../car/RoadWheelAssembly').createRoadWheels>
  private bodyAssembly?: BodyPanelAssembly
  private bodyPanels?: BodyPanelController
  private interaction?: CockpitInteraction
  private doorAssembly?: DoorAssembly
  private doors?: DoorController
  private exteriorLights?: ExteriorLights
  private wiperAssembly?: WiperAssembly
  private wipers?: WiperController
  private vehicleInput?: VehicleInput
  private engineInput?: EngineInput
  private audioVoice = new WebAudioEngineVoice(undefined, import.meta.env.BASE_URL)
  private engineAudio = new EngineAudioController(this.audioVoice)
  private radio = new CabinRadio(import.meta.env.BASE_URL)
  private needleAssembly?: NeedleAssembly
  private gauges?: DashboardController
  private dashboard?: DashboardLighting
  private steering?: SteeringController
  private steeringAssembly?: SteeringAssembly

  private renderer
  private studio
  private graphics: GraphicsProfile
  private gpuLabel: string
  private autoOptimizedGraphics: boolean
  private lastRenderTime = 0
  private camera = new PerspectiveCamera(40, 1, 0.01, 1000)
  private controls
  private language: Language = detectLanguage()
  private preStart: PreStartDirector
  private onboarding: OnboardingModal
  private overlay: Overlay
  private routeMap?: RouteMap
  private inspector?: VisualMeshInspector
  private devDisposables: { dispose(): void; update?: (...args: never[]) => void }[] = []
  private cameras?: CameraManager
  private previousTime = 0
  private disposed = false
  private radius = 1
  private container: HTMLElement
  private lastHudVisible = false
  private currentStation: ExamStationId = 'start'
  private readonly tmpEuler = new Euler(0, 0, 0, 'YXZ')
  private readonly tmpDemoPos = new Vector3()
  private lastHapticCompleted = 0
  private lastHapticDeductions = 0
  private lastHapticEmergency = 'idle'

  constructor(container: HTMLElement) {
    this.container = container
    const gfxInit = resolveInitialGraphics()
    this.graphics = gfxInit.profile
    this.gpuLabel = gfxInit.gpuLabel
    this.autoOptimizedGraphics = gfxInit.autoOptimized

    this.renderer = createRenderer(container, this.graphics)
    this.studio = new SceneManager(this.renderer)
    this.studio.applyGraphicsProfile(this.graphics)

    if (this.mode === 'exam') {
      document.title = 'Car Experience — Sân Sát Hạch Hạng B'
      this.carState.trainingMode = true
      this.carState.steeringHoldMode = true
      this.carState.transmission = 'B1'
      this.carState.setGear('D')
      this.carState.headlightMode = 'OFF'
      this.carState.wiperControl = 'OFF'
      this.carState.handbrake = true
      this.carState.speedLimitKmh = 15
    } else {
      document.title = 'Mercedes-Benz SLS AMG — Sakura Canal Diorama'
    }

    this.overlay = new Overlay(container, this.language, {
      recover: () => this.drivingInput?.recoverHere(),
      cruise: () => this.drivingInput?.toggleCruise(),
      route: route => { if (this.cruise) this.cruise.preference = route },
      timeOfDay: time => { this.studio.timeOfDay = time; this.preStart.setTimeOfDay(time) },
      weather: condition => { this.weather?.setCondition(condition, true) },
      autoWeather: active => { this.weather?.setAutoWeather(active) },
      headlights: mode => { if (this.mode !== 'exam') this.carState.headlightMode = mode },
      wipers: mode => { if (this.mode !== 'exam') this.carState.wiperControl = mode },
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
        if (this.examDemo?.active) this.examDemo.stop(this.carState)
        this.cameras?.setPlayerMode(this.mode === 'exam' ? 'chase' : 'miniature')
        this.preStart.replay()
      },
      switchMode: () => this.navigateToMode(this.mode === 'exam' ? 'scenic' : 'exam'),
      toggleHandbrake: () => { this.carState.toggleHandbrake() },
      toggleMirrorDip: () => this.toggleExamMirrorDip(),
      setGraphicsPreset: preset => this.applyGraphicsPreset(preset),
    })
    this.overlay.setExperienceMode(this.mode)
    this.overlay.setGraphicsState(this.graphics.preset, this.gpuLabel)
    if (this.autoOptimizedGraphics) {
      this.overlay.showAutoGraphicsBanner()
    }

    this.preStart = new PreStartDirector(container, this.language, this.mode, {
      onStart: () => {
        this.audioVoice.unlock()
        this.examVoice?.unlock()
        // In exam mode, start the engine automatically when entering the grounds so the learner can drive right away
        if (this.mode === 'exam' && this.carState.ignition === 'OFF') {
          this.carState.toggleEngine()
        }
      },
      onOpenControls: device => this.overlay.openHelp(device),
      onOpenSettings: () => this.overlay.openSettings(),
      onOpenGuidePolicy: () => this.onboarding.open(true, 2),
      onLanguageChange: lang => this.setLanguage(lang),
      onTimePreview: time => {
        this.studio.timeOfDay = time
        this.preStart.setTimeOfDay(time)
      },
      onModeChange: nextMode => this.navigateToMode(nextMode),
    })
    this.onboarding = new OnboardingModal(container, this.language)

    this.camera.position.set(6, 3, 6)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.07
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02
    window.addEventListener('resize', this.resize)
    this.preStart.setSkipFlyin(this.graphics.preset === 'ultra-low')
    if (this.cameras) this.cameras.instantSwitch = this.graphics.preset === 'ultra-low'
    this.resize()
  }

  private navigateToMode(nextMode: ExperienceMode) {
    const url = new URL(window.location.href)
    url.searchParams.set('mode', nextMode)
    url.searchParams.delete('skipIntro')
    window.location.assign(url.toString())
  }

  private setLanguage(lang: Language) {
    this.language = lang
    this.preStart.setLanguage(lang)
    this.onboarding.setLanguage(lang)
    this.overlay.setLanguage(lang)
    this.overlay.setExperienceMode(this.mode)
    this.trainingPanel?.setLanguage(lang)
    this.examVoice?.setLanguage(lang)
    this.routeMap?.setLanguage(lang)
    this.cameras?.setLanguage(lang)
    this.interaction?.setLanguage(lang)
  }

  async start() {
    this.renderer.setAnimationLoop(this.animate)
    try {
      if (this.mode === 'exam') {
        await this.startExamMode()
      } else {
        await this.startScenicMode()
      }
      if (this.disposed) return
      this.preStart.setReady()
      const restored = this.restoreReloadResumeState()
      const skipIntro = new URLSearchParams(window.location.search).has('skipIntro')
      if (restored || skipIntro) {
        this.preStart.completeImmediately()
        if (this.mode === 'exam' && this.carState.ignition === 'OFF') this.carState.toggleEngine()
      }
      this.onboarding.initOnLaunch(restored || skipIntro)
    } catch (error) {
      if (this.disposed) return
      console.error('Vehicle experience loading/initialization failed:', error)
      this.preStart.setError()
    }
  }

  /** Lightweight Vietnam B-Class Driving Exam Grounds + Toyota Corolla E180 (zero SLS / Japanese suburb loaded!). */
  private async startExamMode() {
    this.studio.setPerformanceProfile('exam')
    const [gltf, { PracticeSedanRig }, { ExamGrounds }, examData, { TrainingPanel }, { ExamVoice }, { ExamScoring }, { ExamDemoDriver }, { ExamTrafficCars }] = await Promise.all([
      new AssetManager().loadPracticeSedan(event => this.preStart.setProgress(event)),
      import('../car/PracticeSedanRig'),
      import('../world/ExamGrounds'),
      import('../world/ExamCourseData'),
      import('../ui/TrainingPanel'),
      import('../exam/ExamVoice'),
      import('../exam/ExamScoring'),
      import('../exam/ExamDemoDriver'),
      import('../exam/ExamTrafficCars'),
    ])
    if (this.disposed) { this.studio.dispose(); return }

    this.evaluateBay = examData.evaluateNearestBay
    this.inSpeedZone = examData.isInSpeedChangeZone
    this.examVoice = new ExamVoice(this.language)
    this.examScoring = new ExamScoring(this.examVoice)
    this.examDemo = new ExamDemoDriver()
    window.addEventListener('keydown', this.cancelDemoOnManualKey)
    const summary = inspectModel(gltf.scene)
    // Clone untouched Corolla model BEFORE PracticeSedanRig hides its combined wheel node!
    const trafficSource = gltf.scene.clone(true)
    this.practiceRig = new PracticeSedanRig(gltf.scene)
    this.studio.vehicle.add(this.practiceRig.root)

    const bounds = new Box3().setFromObject(this.practiceRig.root, true)
    const size = bounds.getSize(new Vector3())
    this.studio.fit(size)
    this.radius = size.length() / 2
    this.controls.target.set(0, size.y / 2, 0)
    this.camera.near = 0.05
    this.camera.far = 550
    this.frameModel()

    this.preStart.setWorldStage()
    this.physics = await VehiclePhysics.create(viosSpec)
    if (this.disposed) { this.physics.dispose(); return }

    this.examGrounds = new ExamGrounds()
    this.studio.scene.add(this.examGrounds.root)
    this.examGrounds.installPhysics(this.physics)

    this.examTraffic = new ExamTrafficCars(trafficSource)
    this.studio.scene.add(this.examTraffic.root)

    this.physics.reset(this.carState, this.examGrounds.getStationPose('start'))
    this.carState.driving = true
    this.practiceRig.update(this.carState, this.physics.render(this.studio.vehicle))
    if (!this.graphics.simplifyMaterials) {
      this.studio.captureEnvironment(this.renderer, this.studio.vehicle.position)
    }
    this.applyGraphicsToLoadedScene()

    this.vehicleInput = new VehicleInput(this.carState)
    this.engineInput = new EngineInput(this.carState)
    this.drivingInput = new DrivingInput(this.carState, this.recoverExamHere)
    this.drivingInput.onQuickLook = preset => this.cameras?.setCockpitLook(preset)
    this.drivingInput.onSeatAdjust = (axis, delta) => this.adjustExamSeat(axis, delta)
    this.drivingInput.onExitSeatAdjust = () => this.setExamSeatAdjustMode(false)
    this.drivingInput.onShiftBlocked = () => {
      this.overlay.showToast(
        this.language === 'vi'
          ? 'Đạp côn (Ctrl) trước khi lên/xuống số!'
          : 'Press Clutch (Ctrl) before shifting gears!',
      )
    }
    this.gamepadInput = new GamepadInput(this.carState, {
      onConnect: (kind, name) => {
        const short = name.split('(')[0]?.trim() || name
        this.overlay.setHelpDevice(kind === 'wheel' ? 'wheel' : 'xbox')
        this.overlay.showToast(
          this.language === 'vi'
            ? (kind === 'wheel' ? `🛞 Đã kết nối vô lăng & bàn đạp: ${short}` : `🎮 Đã kết nối tay cầm: ${short}`)
            : (kind === 'wheel' ? `🛞 Steering Wheel connected: ${short}` : `🎮 Gamepad connected: ${short}`),
        )
      },
      onDisconnect: () => {
        this.overlay.showToast(this.language === 'vi' ? 'Đã ngắt kết nối tay cầm / vô lăng' : 'Controller disconnected')
      },
      onShiftGear: delta => this.drivingInput?.shiftGear(delta),
      onQuickLook: preset => this.cameras?.setCockpitLook(preset),
      onSwitchCamera: () => this.cameras?.switchMode(),
      onToggleMirrorDip: () => this.toggleExamMirrorDip(),
      onStraighten: () => this.drivingInput?.straightenWheel(),
      onManualOverride: () => {
        if (this.examDemo?.active) {
          this.examDemo.stop(this.carState)
          this.overlay.showToast(this.language === 'vi' ? 'Đã tắt Mô Phỏng — bạn đang lái bằng tay cầm/vô lăng' : 'Auto Demo paused — controller active')
        }
      },
    })

    const miniature = new MiniatureCamera()
    miniature.settings.distance = 22
    miniature.settings.angle = 40
    miniature.frameWorld(this.examGrounds.dioramaBounds, this.examGrounds.dioramaBounds, this.radius)
    this.cameras = new CameraManager(
      this.container,
      this.renderer.domElement,
      this.camera,
      this.controls,
      { source: this.practiceRig.root, eye: this.practiceRig.cockpitEye },
      this.studio.vehicle,
      miniature,
    )
    // Wider cockpit FOV (72°) brings both wing mirrors comfortably into view; start in normal 3rd-person Follow ("Sau Xe") view!
    this.cameras.cockpit.fov = 72
    this.cameras.cockpit.updateProjectionMatrix()
    this.cameras.setPlayerMode('chase', true)
    this.cameras.inputBlocked = () => this.preStart.blocksDrivingInput
    this.cameras.setLanguage(this.language)

    // Restore saved driver seat preference if user adjusted it previously (clamped below Corolla roof headliner!)
    try {
      const saved = localStorage.getItem('exam-seat-pos')
      if (saved) {
        const parsed = JSON.parse(saved) as { y?: number; z?: number }
        if (typeof parsed.y === 'number' && typeof parsed.z === 'number') {
          this.practiceRig.cockpitEye.set(0.345, Math.max(1.04, Math.min(1.20, parsed.y)), Math.max(-0.14, Math.min(0.24, parsed.z)))
          this.cameras.eye.copy(this.practiceRig.cockpitEye)
        }
      }
    } catch { /* ignore storage errors */ }

    this.trainingPanel = new TrainingPanel(this.container, this.language, {
      selectStation: id => this.teleportToStation(id),
      startExam: () => this.startScoredExamRun(),
      toggleDemo: () => this.toggleExamDemo(),
      unstickInPlace: () => this.unstickExamInPlace(),
      resetExam: () => { this.examDemo?.stop(this.carState); this.examScoring?.resetToPractice() },
      toggleExamVoice: () => {
        if (!this.examVoice) return true
        this.examVoice.muted = !this.examVoice.muted
        return this.examVoice.muted
      },
      getExamVolume: () => this.examVoice?.getVolume() ?? 0.8,
      setExamVolume: (volume: number) => {
        this.examVoice?.setVolume(volume)
      },
      toggleTrafficCars: () => {
        if (!this.examTraffic) return false
        if (this.graphics.preset === 'ultra-low') {
          this.examTraffic.setEnabled(false)
          this.trainingPanel?.setTrafficEnabled(false)
          this.overlay.showToast(
            this.language === 'vi'
              ? 'Cấu hình Cực thấp tự động khóa tắt Xe khác để tối ưu máy iGPU (chọn Thấp hoặc Mặc định để bật)'
              : 'AI traffic is locked OFF on Ultra-Low for iGPU performance (switch to Low or Default to enable)',
          )
          return false
        }
        const next = !this.examTraffic.isEnabled
        this.examTraffic.setEnabled(next)
        this.overlay.showToast(
          this.language === 'vi'
            ? (next ? 'Đã bật 3 xe tập lái làm bài thi trên sân' : 'Đã tắt các xe tập lái khác')
            : (next ? 'AI training cars enabled' : 'AI training cars hidden'),
        )
        return next
      },
      toggleHazards: () => { this.carState.toggleHazards() },
      setTransmission: mode => {
        this.carState.setTransmission(mode)
        this.overlay.showToast(mode === 'B1' ? 'Hạng B Tự động (P/R/N/D)' : 'Hạng B Số sàn (R/N/1/2 + Đỡ côn)')
      },
      setGear: gear => {
        if (this.drivingInput) this.drivingInput.requestGear(gear)
        else this.carState.setGear(gear)
      },
      toggleHandbrake: () => { this.carState.toggleHandbrake() },
      setClutch: value => { this.drivingInput?.setVirtualClutch(value) },
      setHoldSteering: enabled => { this.carState.steeringHoldMode = enabled },
      straightenWheel: () => { this.drivingInput?.straightenWheel() },
      fullLock: side => { this.drivingInput?.fullLock(side) },
      setSteeringDirect: value => { this.drivingInput?.setSteeringDirect(value) },
      setVirtualPedals: (throttle, brake) => { this.drivingInput?.setVirtualPedals(throttle, brake) },
      toggleMirrorDip: () => this.toggleExamMirrorDip(),
      toggleSeatAdjust: () => this.setExamSeatAdjustMode(!(this.drivingInput?.seatAdjustMode ?? false)),
      adjustSeat: (axis, delta) => this.adjustExamSeat(axis, delta),
      switchExperienceMode: () => this.navigateToMode('scenic'),
    })

    // On Ultra-Low (driving-school iGPU PCs): automatically disable & lock OFF the 3 heavy NPC cars
    // to free ~60% GPU vertex load while preserving 100% of mirrors, bay lines, poles & signs!
    const isUltraLow = this.graphics.preset === 'ultra-low'
    if (isUltraLow) {
      this.examTraffic.setEnabled(false)
      this.trainingPanel.setTrafficEnabled(false)
    }
    this.trainingPanel.setTrafficLocked(isUltraLow)

    this.overlay.ready(size, summary.nodeCount, summary.meshCount)
    console.info('Corolla E180 Exam Mode ready (X/Y/Z):', size.toArray())
  }

  /** Lazy-loaded Sakura Canal Japanese Suburb + SLS AMG Grand Tour (zero exam grounds loaded!). */
  private async startScenicMode() {
    const [
      gltf,
      { ExteriorLights },
      { createWiperAssembly },
      { WiperController },
      { WindshieldRain },
      { DashboardLighting },
      { createSteeringAssembly },
      { createNeedleAssembly },
      { DashboardController },
      { createDoorAssembly },
      { DoorController },
      { createBodyPanelAssembly },
      { BodyPanelController },
      { WorldFoundation },
      { createRoadWheels },
      { AutoCruise },
      { SteeringController },
      { createCockpitControls },
      { CockpitInteraction },
      { RouteMap },
      { RainWeather },
      { WorldCameraClearance },
    ] = await Promise.all([
      new AssetManager().loadCar(event => this.preStart.setProgress(event)),
      import('../car/ExteriorLights'),
      import('../car/WiperAssembly'),
      import('../car/WiperController'),
      import('../car/WindshieldRain'),
      import('../car/DashboardLighting'),
      import('../car/SteeringAssembly'),
      import('../car/NeedleAssembly'),
      import('../car/DashboardController'),
      import('../car/DoorAssembly'),
      import('../car/DoorController'),
      import('../car/BodyPanelAssembly'),
      import('../car/BodyPanelController'),
      import('../world/WorldFoundation'),
      import('../car/RoadWheelAssembly'),
      import('../car/AutoCruise'),
      import('../car/SteeringController'),
      import('../car/CockpitControls'),
      import('../car/CockpitInteraction'),
      import('../debug/RouteMap'),
      import('../world/RainWeather'),
      import('../camera/WorldCameraClearance'),
    ])

    this.studio.vehicle.add(gltf.scene)
    if (this.disposed) { this.studio.dispose(); return }
    const summary = inspectModel(gltf.scene)
    const bounds = new Box3().setFromObject(gltf.scene, true)
    const size = bounds.getSize(new Vector3())
    if (bounds.isEmpty() || !size.toArray().every(Number.isFinite) || size.length() === 0) throw new Error('Model has no finite bounding box.')
    const center = bounds.getCenter(new Vector3())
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
    this.physics = await VehiclePhysics.create(slsSpec)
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
    if (!this.graphics.simplifyMaterials) {
      this.studio.captureEnvironment(this.renderer, this.studio.vehicle.position)
    }
    this.applyGraphicsToLoadedScene()
    this.cruise = new AutoCruise(this.world.network, this.physics, this.carState, this.world.wildlife)
    this.drivingInput = new DrivingInput(this.carState, this.recoverScenicHere, this.cruise)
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
    this.interaction = new CockpitInteraction(
      this.container,
      this.renderer.domElement,
      gltf.scene,
      createCockpitControls(gltf.scene, getVehicleActions(this.carState), this.carState),
      () => this.cameras!.camera,
      () => this.cameras!.mode === 'cockpit',
      active => this.cameras!.setInteractionMode(active),
    )
    this.interaction.setLanguage(this.language)
    this.routeMap = new RouteMap(this.container, this.world.network, this.language)

    if (import.meta.env.DEV) {
      const { VisualMeshInspector } = await import('../debug/VisualMeshInspector')
      this.inspector = new VisualMeshInspector(this.container, this.renderer.domElement, this.camera, gltf.scene)
    }

    this.overlay.ready(size, summary.nodeCount, summary.meshCount)
    console.info('SLS AMG Scenic Mode ready (X/Y/Z):', size.toArray())
  }

  private applyGraphicsToLoadedScene() {
    this.renderer.shadowMap.enabled = this.graphics.shadows
    this.studio.applyGraphicsProfile(this.graphics)
    this.examGrounds?.applyGraphicsProfile(this.graphics)
    this.practiceRig?.applyGraphicsProfile(this.graphics)
    if (this.examTraffic) {
      this.examTraffic.setShadowsEnabled(this.graphics.shadows)
      const isUltraLow = this.graphics.preset === 'ultra-low'
      if (isUltraLow) {
        this.examTraffic.setEnabled(false)
        this.trainingPanel?.setTrafficEnabled(false)
      }
      this.trainingPanel?.setTrafficLocked(isUltraLow)
    }
    this.preStart.setSkipFlyin(this.graphics.preset === 'ultra-low')
    if (this.cameras) this.cameras.instantSwitch = this.graphics.preset === 'ultra-low'
    this.resize()
  }

  private applyGraphicsPreset(nextPreset: GraphicsPreset) {
    if (nextPreset === this.graphics.preset) {
      saveGraphicsPreset(nextPreset, true)
      this.overlay.setGraphicsState(nextPreset, this.gpuLabel)
      return
    }
    const needsReload = requiresReloadForPresetChange(this.graphics, nextPreset)
    saveGraphicsPreset(nextPreset, true)
    if (needsReload) {
      this.saveReloadResumeState()
      this.overlay.setGraphicsState(nextPreset, this.gpuLabel)
      this.overlay.showToast(
        this.language === 'vi'
          ? 'Đang áp dụng cấu hình đồ họa (giữ nguyên vị trí & bài thi)...'
          : 'Applying graphics preset (preserving position & station)...',
      )
      window.setTimeout(() => window.location.reload(), 180)
      return
    }
    this.graphics = GRAPHICS_PROFILES[nextPreset]
    this.applyGraphicsToLoadedScene()
    this.overlay.setGraphicsState(nextPreset, this.gpuLabel)
    const namesVi: Record<GraphicsPreset, string> = {
      default: 'Mặc định (Cao)',
      low: 'Thấp (Giữ gương chiếu hậu)',
      'ultra-low': 'Cực thấp (Máy trường lái)',
    }
    const namesEn: Record<GraphicsPreset, string> = {
      default: 'Default (High)',
      low: 'Low (Mirrors preserved)',
      'ultra-low': 'Ultra-Low (School PC)',
    }
    this.overlay.showToast(
      this.language === 'vi'
        ? `Đồ họa: ${namesVi[nextPreset]}`
        : `Graphics: ${namesEn[nextPreset]}`,
    )
  }

  private setExamSeatAdjustMode(open: boolean): boolean {
    if (!this.drivingInput) return false
    this.drivingInput.seatAdjustMode = open
    this.trainingPanel?.setSeatAdjustOpen(open)
    if (open) {
      this.cameras?.setPlayerMode('cockpit')
      this.overlay.showToast(
        this.language === 'vi'
          ? 'Chỉnh ghế: W/S (tiến/lùi) · ↑/↓ (cao/thấp) · Esc hoặc bấm lại để xong'
          : 'Seat Adjust: W/S (fwd/back) · ↑/↓ (up/down) · Esc to finish',
      )
    } else {
      this.overlay.showToast(this.language === 'vi' ? 'Đã lưu vị trí ghế lái' : 'Driver seat saved')
    }
    return open
  }

  private saveReloadResumeState() {
    if (this.mode !== 'exam' || !this.physics) return
    try {
      const t = this.physics.body.translation()
      const r = this.physics.body.rotation()
      this.tmpEuler.setFromQuaternion(this.studio.vehicle.quaternion.set(r.x, r.y, r.z, r.w), 'YXZ')
      const payload = {
        ts: Date.now(),
        station: this.currentStation,
        x: t.x,
        y: t.y,
        z: t.z,
        yaw: this.tmpEuler.y,
        gear: this.carState.gear,
        handbrake: this.carState.handbrake,
        scoringRunning: this.examScoring?.status === 'running',
        demoActive: this.examDemo?.active ?? false,
        cameraMode: this.cameras?.mode ?? 'chase',
        mirrorDip: this.practiceRig?.mirrors.parkingDip ?? false,
      }
      sessionStorage.setItem('car-exp-reload-resume-v1', JSON.stringify(payload))
    } catch { /* ignore storage errors */ }
  }

  private restoreReloadResumeState(): boolean {
    if (this.mode !== 'exam' || !this.physics || !this.examGrounds) return false
    try {
      const raw = sessionStorage.getItem('car-exp-reload-resume-v1')
      if (!raw) return false
      sessionStorage.removeItem('car-exp-reload-resume-v1')
      const saved = JSON.parse(raw) as {
        ts?: number
        station?: ExamStationId
        x?: number
        y?: number
        z?: number
        yaw?: number
        gear?: 'P' | 'R' | 'N' | 'D' | '1' | '2'
        handbrake?: boolean
        scoringRunning?: boolean
        demoActive?: boolean
        cameraMode?: 'chase' | 'cockpit' | 'miniature'
        mirrorDip?: boolean
      }
      if (!saved.ts || Date.now() - saved.ts > 20000) return false
      if (saved.station) this.currentStation = saved.station
      if (typeof saved.x === 'number' && typeof saved.y === 'number' && typeof saved.z === 'number' && typeof saved.yaw === 'number') {
        const pose = {
          position: new Vector3(saved.x, saved.y, saved.z),
          rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), saved.yaw),
        }
        this.physics.reset(this.carState, pose)
        this.carState.setGear(saved.gear ?? 'D')
        this.carState.handbrake = Boolean(saved.handbrake)
        if (!this.carState.engineRunning && this.carState.ignition === 'OFF') this.carState.toggleEngine()
        if (this.practiceRig) this.practiceRig.mirrors.parkingDip = Boolean(saved.mirrorDip)
        if (saved.cameraMode && this.cameras) this.cameras.setPlayerMode(saved.cameraMode, true)
        this.examTraffic?.clearAround(pose.position)
        if (saved.scoringRunning && this.examScoring) {
          this.examScoring.startFromStation(this.currentStation)
        }
        if (saved.demoActive && this.examDemo) {
          this.examDemo.resumeInPlace(pose.position, this.carState, saved.yaw)
        }
      }
      return true
    } catch {
      return false
    }
  }

  private adjustExamSeat(axis: 'forward' | 'height', delta: -1 | 1) {
    if (!this.practiceRig || !this.cameras) return
    const eye = this.practiceRig.cockpitEye
    if (axis === 'forward') {
      eye.z = Math.max(-0.14, Math.min(0.24, Number((eye.z + delta * 0.025).toFixed(3))))
    } else {
      eye.y = Math.max(1.04, Math.min(1.20, Number((eye.y + delta * 0.015).toFixed(3))))
    }
    this.cameras.eye.copy(eye)
    try {
      localStorage.setItem('exam-seat-pos', JSON.stringify({ y: eye.y, z: eye.z }))
    } catch { /* ignore storage errors */ }
  }

  private toggleExamMirrorDip() {
    if (!this.practiceRig) return
    this.practiceRig.mirrors.parkingDip = !this.practiceRig.mirrors.parkingDip
    const on = this.practiceRig.mirrors.parkingDip
    this.overlay.showToast(
      this.language === 'vi'
        ? (on ? 'Gương chiếu hậu · Đã cụp nhìn bánh sau' : 'Gương chiếu hậu · Góc nhìn bình thường')
        : (on ? 'Side Mirrors · Dipped for Bay Parking' : 'Side Mirrors · Normal Angle'),
    )
  }

  private readonly cancelDemoOnManualKey = (event: KeyboardEvent) => {
    if (!this.examDemo?.active) return
    if (['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space'].includes(event.code)) {
      this.examDemo.stop(this.carState)
      this.overlay.showToast(
        this.language === 'vi'
          ? 'Đã tắt Mô Phỏng — bạn đang cầm lái'
          : 'Auto Demo paused — manual control active',
      )
    }
  }

  private toggleExamDemo() {
    if (!this.physics || !this.examGrounds || !this.examScoring || !this.examDemo) return
    if (this.examDemo.active) {
      this.examDemo.stop(this.carState, true)
      this.physics.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
      this.physics.body.setAngvel({ x: 0, y: 0, z: 0 }, true)
      this.carState.speed = 0
      this.carState.brake = 0
      this.overlay.showToast(
        this.language === 'vi'
          ? 'Đã dừng Mô Phỏng & kéo phanh tay · Bấm "Tiếp MP" hoặc hạ phanh tay để tự lái'
          : 'Auto Demo stopped with handbrake · Click "Resume" or release handbrake to drive',
      )
      return
    }
    this.examVoice?.unlock()
    if (!this.carState.engineRunning && this.carState.ignition === 'OFF') this.carState.toggleEngine()

    const t = this.physics.body.translation()
    const r = this.physics.body.rotation()
    this.tmpEuler.setFromQuaternion(this.studio.vehicle.quaternion.set(r.x, r.y, r.z, r.w), 'YXZ')
    const curPos = new Vector3(t.x, t.y, t.z)
    const curYaw = this.tmpEuler.y

    // 1. If an exam run is already in progress, RESUME RIGHT AT THE CAR'S CURRENT POSITION & HEADING!
    if (this.examScoring.status === 'running') {
      this.examDemo.resumeInPlace(curPos, this.carState, curYaw)
      this.overlay.showToast(
        this.language === 'vi'
          ? 'Tiếp tục Mô Phỏng ngay tại vị trí hiện tại!'
          : 'Resuming Auto Demo right from current position!',
      )
      return
    }

    // 2. If user selected a specific practice station (not Bài 1) in dropdown and clicked "Mô Phỏng",
    //    run cleanly FORWARD from that chosen station without teleporting back to Bài 1 or U-turning!
    if (this.examScoring.status === 'idle' && this.currentStation !== 'start') {
      const stationPose = this.examGrounds.getStationPose(this.currentStation)
      this.examScoring.startFromStation(this.currentStation)
      if (curPos.distanceTo(stationPose.position) < 4.5) {
        this.examDemo.startFromStation(this.currentStation, this.carState, stationPose.position)
      } else {
        this.examDemo.resumeInPlace(curPos, this.carState, curYaw)
      }
      this.overlay.showToast(
        this.language === 'vi'
          ? 'Đang chạy Mô Phỏng tiếp từ bài đã chọn · Nhấn W/A/S/D để tự lái'
          : 'Running Auto Demo forward from selected station · Press W/A/S/D to take over',
      )
      return
    }

    // 3. Starting a brand-new full 11-station demonstration from staging before Bài 1
    this.currentStation = 'start'
    this.drivingInput?.trainingSteering.reset()
    this.physics.reset(this.carState, this.examGrounds.getStationPose('start'))
    this.examTraffic?.clearAround(this.examGrounds.getStationPose('start').position)
    if (this.practiceRig) this.practiceRig.mirrors.parkingDip = false
    this.examScoring.startExam(true)
    this.examDemo.start(this.carState)
    this.overlay.showToast(
      this.language === 'vi'
        ? 'Mô Phỏng: tiến vào vạch Xuất phát, đứng thẳng nghe loa "Bắt đầu thi!" rồi chạy 11 bài'
        : 'Auto Demo: lining up straight before Start for PA "Exam begins!"',
    )
  }

  /** Unstick & respawn cleanly on the nearest road lane right where the car is, WITHOUT resetting exam progress back to Bài 1! */
  private unstickExamInPlace() {
    if (!this.physics || !this.examDemo) return
    const wasDemo = this.examDemo.active
    const t = this.physics.body.translation()
    const currentPos = new Vector3(t.x, t.y, t.z)
    const pose = this.examDemo.getInPlaceRecoveryPose(currentPos)
    this.drivingInput?.trainingSteering.reset()
    this.physics.reset(this.carState, pose)
    this.carState.handbrake = false
    this.carState.setGear(this.carState.transmission === 'B2' ? '1' : 'D')
    if (!this.carState.engineRunning && this.carState.ignition === 'OFF') this.carState.toggleEngine()
    if (wasDemo) {
      this.tmpEuler.setFromQuaternion(pose.rotation, 'YXZ')
      this.examDemo.resumeInPlace(pose.position, this.carState, this.tmpEuler.y)
    }
    this.overlay.showToast(
      this.language === 'vi'
        ? 'Đã gỡ kẹt · Đặt lại xe gọn trên làn ngay tại chỗ!'
        : 'Unstuck · Respawned cleanly in place!',
    )
  }

  private startScoredExamRun() {
    if (!this.physics || !this.examGrounds || !this.examScoring) return
    this.examDemo?.stop(this.carState)
    this.examVoice?.unlock()
    this.currentStation = 'start'
    this.drivingInput?.trainingSteering.reset()
    this.physics.reset(this.carState, this.examGrounds.getStationPose('start'))
    if (!this.carState.engineRunning && this.carState.ignition === 'OFF') this.carState.toggleEngine()
    if (this.practiceRig) this.practiceRig.mirrors.parkingDip = false
    this.examScoring.startExam(true)
    this.overlay.showToast(
      this.language === 'vi'
        ? 'Đưa xe tới trước vạch Xuất phát, đứng thẳng xe để nghe loa "Bắt đầu thi!"'
        : 'Pull up & stop straight before START to hear "Exam begins!"',
    )
  }

  private teleportToStation(id: ExamStationId) {
    if (!this.physics || !this.examGrounds) return
    this.examDemo?.stop(this.carState)
    this.currentStation = id
    this.drivingInput?.trainingSteering.reset()
    this.drivingInput?.indicatorCancel.reset()
    const pose = this.examGrounds.getStationPose(id)
    this.physics.reset(this.carState, pose)
    this.examTraffic?.clearAround(pose.position)
    // Keep Auto-Demo & Scoring synced cleanly to the chosen station!
    // Selecting ANY specific station (Bài 2..11) automatically activates live 100/100 scoring so learners can practice 1 station with real deductions!
    this.examDemo?.syncToStation(id, pose.position)
    if (this.examScoring) {
      if (id === 'start') {
        if (this.examScoring.status === 'running') this.examScoring.syncToStation('start')
      } else {
        this.examScoring.startFromStation(id)
      }
    }
    // Keep engine running when jumping between practice stations
    if (!this.carState.engineRunning && this.carState.ignition === 'OFF') this.carState.toggleEngine()
    // Keep mirrors under user's manual control (do NOT auto-dip when entering/selecting parking bays!)
    const station = this.examGrounds.stations.find(s => s.id === id)
    if (station) {
      this.overlay.showToast(
        this.language === 'vi'
          ? (id === 'start' ? station.nameVi : `${station.nameVi} · Đang chấm điểm 100/100`)
          : (id === 'start' ? station.nameEn : `${station.nameEn} · Live 100/100 scoring active`),
      )
    }
  }

  private recoverExamHere = () => {
    this.teleportToStation(this.currentStation)
  }

  private recoverScenicHere = async () => {
    if (!this.physics || !this.world) return
    const { findRecoveryPose } = await import('../car/VehicleRecovery')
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
    const presetMaxDpr = this.mode === 'exam' ? this.graphics.maxPixelRatioExam : this.graphics.maxPixelRatioScenic
    const responsiveCap = width <= 768 ? Math.min(presetMaxDpr, 1.25) : presetMaxDpr
    const dpr = this.graphics.preset === 'ultra-low'
      ? Math.min(window.devicePixelRatio, responsiveCap)
      : Math.min(window.devicePixelRatio, responsiveCap)
    this.renderer.setPixelRatio(Math.max(0.65, dpr))
    this.renderer.setSize(width, height)
    if (this.cameras && this.mode === 'exam') {
      this.cameras.cockpit.fov = aspect < 1.55
        ? Math.min(82, Math.round(72 * Math.pow(1.55 / Math.max(1.0, aspect), 0.35)))
        : 72
    }
    this.cameras?.resize(aspect)
  }

  private animate = (time: number) => {
    // Smooth FPS pacing on Ultra-Low (e.g. 32 FPS for older driving-school iGPUs) while physics still runs fixed 60Hz substeps!
    if (this.graphics.targetFps > 0 && this.lastRenderTime > 0) {
      const minFrameMs = 1000 / this.graphics.targetFps - 2
      if (time - this.lastRenderTime < minFrameMs) return
    }
    this.lastRenderTime = time

    const delta = this.previousTime ? (time - this.previousTime) / 1000 : 0
    this.previousTime = time

    if (this.physics) {
      // Manual driving uses full 32 km/h ceiling so progressive pedal pressure controls speed naturally
      // (25-30% -> 12-15 km/h, 70-75% -> 22-23 km/h, 100% -> ~29 km/h triggering >24 km/h rule outside Bài 9!);
      // Auto-Demo stays under 22.5 km/h on normal straights and lifts to 32 km/h in Bài 9!
      if (this.mode === 'exam' && this.inSpeedZone) {
        const p = this.studio.vehicle.position
        const baseLimit = this.examDemo?.active ? 22.5 : 32
        this.carState.speedLimitKmh = this.inSpeedZone(p.x, p.z) ? 32 : baseLimit
      }
      const beforeStep = this.mode === 'exam'
        ? (dt: number) => {
            const controllerActive = this.gamepadInput?.poll(dt, this.preStart.blocksDrivingInput) ?? false
            if (this.examDemo?.active && this.physics && this.examGrounds) {
              const t = this.physics.body.translation()
              const r = this.physics.body.rotation()
              this.tmpEuler.setFromQuaternion(this.studio.vehicle.quaternion.set(r.x, r.y, r.z, r.w), 'YXZ')
              this.tmpDemoPos.set(t.x, t.y, t.z)
              const bay = this.evaluateBay?.(this.tmpDemoPos, this.tmpEuler.y)
              const waitingAhead = this.examTraffic?.isPlayerWaitingForTraffic(this.tmpDemoPos, this.tmpEuler.y, this.carState.speed) ?? false
              this.examDemo.step(
                dt,
                this.tmpDemoPos,
                this.tmpEuler.y,
                this.carState,
                this.examGrounds.signalPhase,
                bay,
                this.examScoring?.emergencyPhase ?? 'idle',
                waitingAhead,
              )
              if (this.practiceRig) this.practiceRig.mirrors.parkingDip = this.examDemo.mirrorDipRequested
            } else {
              if (!controllerActive) this.drivingInput?.stepTraining(dt, this.gamepadInput?.ownsClutch ?? false)
              else this.drivingInput?.trainingSteering.setDirect(this.carState.steeringInput)
              this.drivingInput?.indicatorCancel.update(this.carState)
            }
          }
        : this.cruise?.update
      this.physics.update(delta, this.carState, beforeStep)
      const wheelPoses = this.physics.render(this.studio.vehicle)
      this.roadWheels?.update(wheelPoses)
      this.practiceRig?.update(this.carState, wheelPoses, delta)
      this.examVoice?.updateCabinSounds(delta, this.carState)
      if (this.poseRevision !== this.physics.poseRevision) {
        this.poseRevision = this.physics.poseRevision
        this.cameras?.reseed(false)
      }
    }

    this.world?.update(delta)
    this.examGrounds?.update(delta)
    if (this.examTraffic && this.examGrounds) {
      this.tmpEuler.setFromQuaternion(this.studio.vehicle.quaternion, 'YXZ')
      this.examTraffic.update(delta, this.studio.vehicle.position, this.examGrounds.signalPhase, this.tmpEuler.y, this.carState.speed)
    }

    if (this.cameras) this.cameras.update(delta)
    else this.controls.update(Math.min(delta, 0.1))

    if (this.cameras && this.preStart.controlsCamera) {
      this.preStart.update(delta, this.cameras.miniature.perspective, this.cameras.miniature.target)
    }

    const hudVisible = this.preStart.phase === 'active'
    if (hudVisible !== this.lastHudVisible) {
      this.lastHudVisible = hudVisible
      this.overlay.setHudVisible(hudVisible)
      this.trainingPanel?.setVisible(hudVisible)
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

    if (this.mode !== 'exam') {
      this.overlay.environment(this.studio.timeOfDay, this.weather?.condition ?? 'sunny', this.weather?.autoWeather ?? false, this.carState)
    }
    this.overlay.vehicle(this.carState, this.cameras?.mode ?? 'miniature', this.weather?.autoWeather ?? false)

    if (this.trainingPanel && this.practiceRig) {
      this.tmpEuler.setFromQuaternion(this.studio.vehicle.quaternion, 'YXZ')
      const bay = this.evaluateBay?.(this.studio.vehicle.position, this.tmpEuler.y)
      if (this.examScoring && this.examGrounds) {
        const waitingAhead = this.examTraffic?.isPlayerWaitingForTraffic(this.studio.vehicle.position, this.tmpEuler.y, this.carState.speed) ?? false
        if (this.examScoring && this.practiceRig) {
        this.examScoring.seatOffsetZ = this.practiceRig.cockpitEye.z
      }
      this.examScoring.update(
          delta,
          this.studio.vehicle.position,
          this.tmpEuler.y,
          this.carState,
          this.examGrounds.signalPhase,
          bay,
          waitingAhead,
        )
      }
      const snapshot = this.examScoring?.getSnapshot()
      // Tactile Gamepad Dual-Rumble Haptics (Machenike G5 / Xbox):
      // Chime on "Bính boong!", alert on deduction/emergency, progressive warning near/over inner bay lines & Bài 4B sensor pipes!
      if (this.gamepadInput && this.gamepadInput.kind !== 'none') {
        if (snapshot) {
          if (snapshot.status === 'running') {
            if (snapshot.completedCount > this.lastHapticCompleted) this.gamepadInput.rumble('chime')
            if (snapshot.deductions.length > this.lastHapticDeductions) this.gamepadInput.rumble('deduct')
            if (snapshot.emergencyPhase === 'alarm' && this.lastHapticEmergency !== 'alarm') this.gamepadInput.rumble('emergency')
          }
          this.lastHapticCompleted = snapshot.completedCount
          this.lastHapticDeductions = snapshot.deductions.length
          this.lastHapticEmergency = snapshot.emergencyPhase
        }
        const moving = Math.abs(this.carState.speed) > 0.08
        if (moving && bay && bay.distanceM < 3.6) {
          const minEdge = Math.min(bay.leftCm, bay.rightCm, bay.backCm)
          if (minEdge < 0) this.gamepadInput.rumble('curb', 0.85)
          else if (minEdge <= 12) this.gamepadInput.rumble('warn', 1 - minEdge / 12)
        }
        // Widened Bài 4B Đôi đũa sensor rails (z ∈ [-32.2, -24.3], right tire inside x ∈ [23.74, 24.36])
        const p = this.studio.vehicle.position
        if (moving && p.x > 22.8 && p.x < 26.8 && p.z > -32.2 && p.z < -24.3) {
          const rightTireX = p.x - 0.74
          const distRail = Math.min(rightTireX - 23.74, 24.36 - rightTireX)
          if (distRail < 0) this.gamepadInput.rumble('curb', 0.85)
          else if (distRail < 0.06) this.gamepadInput.rumble('warn', 1 - distRail / 0.06)
        }
      }
      if (snapshot && this.examDemo?.overrideStatusVi) {
        snapshot.lastEventVi = this.examDemo.overrideStatusVi || snapshot.lastEventVi
        snapshot.lastEventEn = this.examDemo.overrideStatusEn || snapshot.lastEventEn
      }
      this.trainingPanel.update(
        this.carState,
        this.practiceRig.mirrors.parkingDip,
        bay,
        snapshot,
        this.examDemo?.active ?? false,
        this.drivingInput?.trainingSteering.fullLockSide,
      )
      const dMode = snapshot?.status === 'running'
        ? (snapshot.emergencyPhase === 'alarm' || snapshot.emergencyPhase === 'holding'
          ? 'alarm'
          : snapshot.emergencyWarn
            ? 'warn'
            : 'off')
        : 'off'
      this.overlay.setEmergencyDLamp(dMode)
    } else {
      this.overlay.setEmergencyDLamp('off')
    }

    if (this.cameras && this.inspector) this.inspector.setCamera(this.cameras.camera)
    if (!this.physics) this.carState.update(delta)
    this.exteriorLights?.update(this.carState)
    if (this.mode !== 'exam') this.wipers?.update(delta, this.carState)
    this.windshieldRain?.update(delta, this.weather?.amount ?? 0, cockpit)
    this.doors?.update(delta, this.carState)
    this.bodyPanels?.update(delta, this.carState)
    this.interaction?.update(delta)
    this.gauges?.update(this.carState)
    this.dashboard?.update(this.carState)
    this.engineAudio.update(this.carState, cockpit ? 'cockpit' : 'exterior')
    this.radio.update(delta, this.carState.engineLoad)
    this.overlay.music(this.radio.playing, this.radio.unavailable, this.radio.track)
    this.steering?.update(delta, this.physics ? this.carState.steering : undefined)

    if (this.physics && this.routeMap) {
      this.routeMap.update(time, this.studio.vehicle.position, this.studio.vehicle.quaternion,
        this.carState.speed, this.physics.poseRevision, this.cruise)
      this.overlay.setUpcoming(this.routeMap.upcomingLabel, this.routeMap.upcomingDistance)
    }
    if (this.cruise) this.overlay.cruise(this.cruise, this.carState.speed)
    this.overlay.update(delta)

    // Render real live mirrors ONLY in Cockpit view & show 3D seated driver in Follow/Overview (hidden in Cockpit!)
    if (this.practiceRig) {
      this.practiceRig.setDriverVisible(!cockpit)
      this.practiceRig.mirrors.render(this.renderer, this.studio.scene, cockpit, this.studio.vehicle)
    }
    this.renderer.render(this.studio.scene, activeCamera)
  }

  dispose() {
    this.disposed = true
    this.renderer.setAnimationLoop(null)
    window.removeEventListener('resize', this.resize)
    window.removeEventListener('keydown', this.cancelDemoOnManualKey)
    this.preStart.dispose()
    this.onboarding.dispose()
    this.overlay.dispose()
    this.trainingPanel?.dispose()
    this.examVoice?.dispose()
    for (const d of this.devDisposables) d.dispose()
    this.interaction?.dispose()
    this.cameras?.dispose()
    this.controls.dispose()
    this.inspector?.dispose()
    this.drivingInput?.dispose()
    this.gamepadInput?.dispose()
    this.cruise?.stop()
    this.roadWheels?.dispose()
    this.practiceRig?.dispose()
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
    this.world?.dispose()
    this.examTraffic?.dispose()
    this.examGrounds?.dispose()
    this.studio.dispose()
    this.renderer.dispose()
    this.container.replaceChildren()
  }
}
