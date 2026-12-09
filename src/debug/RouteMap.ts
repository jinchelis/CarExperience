import { Vector3, type Quaternion } from 'three'
import type { AutoCruise } from '../car/AutoCruise'
import { riverPoints, type RoadRoute } from '../world/RoadLoop'
import type { RoadNetwork } from '../world/RoadNetwork'
import { cruiseItineraryNames, type CruisePath } from '../world/CruiseRoutes'

const width = 226, height = 144, padding = 12
const mapCopy = {
  en: { title: 'Route map', offRoad: 'Off road', forward: 'Next junction', straight: 'Straight',
    left: 'Left', right: 'Right', noJunction: 'No junction ahead', unknownRoad: 'Road' },
  vi: { title: 'Bản đồ tuyến', offRoad: 'Ngoài đường', forward: 'Giao lộ tới', straight: 'Đi thẳng',
    left: 'Rẽ trái', right: 'Rẽ phải', noJunction: 'Không có giao lộ phía trước', unknownRoad: 'Đường' },
}
const roadNames: Record<string, string> = {
  main: cruiseItineraryNames['main-loop'], 'east-bypass': cruiseItineraryNames['east-loop'],
  'market-lane': cruiseItineraryNames['market-loop'], hillside: cruiseItineraryNames['hill-loop'],
}
const junctionNames: Record<string, string> = {
  'canal-east': 'Canal East', 'south-gate': 'South Gate', 'market-north': 'Market North',
  'market-south': 'Market South', 'hill-west': 'Hillside West', 'hill-east': 'Hillside East',
}

type Horizontal = { x: number; z: number }
type Move = 'forward' | 'straight' | 'left' | 'right'
type Upcoming = { junction: string; distance: number; move: Move }

export class RouteMap {
  private readonly root = document.createElement('section')
  private readonly canvas = document.createElement('canvas')
  private readonly base = document.createElement('canvas')
  private readonly name = document.createElement('strong')
  private readonly instruction = document.createElement('span')
  private readonly distance = document.createElement('span')
  private readonly pen: CanvasRenderingContext2D
  private readonly copy: typeof mapCopy.en
  private readonly roads = new Map<RoadRoute, Path2D>()
  private readonly itineraries = new WeakMap<CruisePath, Path2D>()
  private readonly junctions = new Map<string, [number, number]>()
  private readonly forward = new Vector3()
  private readonly travel = new Vector3()
  private readonly frame: { x: number; z: number; scale: number }
  private readonly network: RoadNetwork
  private lastDraw = -Infinity
  private lastRevision = -1

  constructor(container: HTMLElement, network: RoadNetwork) {
    this.network = network
    const language = [document.documentElement.lang, navigator.language].some(tag => /^vi(?:-|$)/i.test(tag)) ? 'vi' : 'en'
    this.copy = mapCopy[language]
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    for (const canvas of [this.canvas, this.base]) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
    }
    this.pen = this.canvas.getContext('2d')!
    this.pen.scale(this.canvas.width / width, this.canvas.height / height)
    const routes = network.routes.map(route => {
      const steps = Math.ceil(route.length / 2.5)
      const points = Array.from({ length: steps + 1 }, (_, i) => route.sample(i / steps).position)
      return { route, points }
    })
    const points = routes.flatMap(route => route.points)
    const left = Math.min(...points.map(point => point.x)), right = Math.max(...points.map(point => point.x))
    const bottom = Math.min(...points.map(point => point.z)), top = Math.max(...points.map(point => point.z))
    this.frame = { x: (left + right) / 2, z: (bottom + top) / 2,
      scale: Math.min((width - 2 * padding) / (right - left), (height - 2 * padding) / (top - bottom)) }
    for (const { route, points } of routes) this.roads.set(route, this.line(points))
    for (const { id, parent } of network.junctions) this.junctions.set(id, this.project(parent.route.sample(parent.progress).position))
    this.drawBase()

    this.root.className = 'route-map'
    this.root.lang = language
    this.root.setAttribute('aria-label', this.copy.title)
    this.name.className = 'route-map-name'
    this.canvas.setAttribute('aria-hidden', 'true')
    const details = document.createElement('div')
    details.className = 'route-map-detail'
    this.instruction.setAttribute('role', 'status')
    this.distance.className = 'route-map-distance'
    details.append(this.instruction, this.distance)
    this.root.append(this.name, this.canvas, details)
    container.append(this.root)
  }

  private project(point: Horizontal): [number, number] {
    const { scale, x, z } = this.frame
    return [width / 2 + (point.x - x) * scale, height / 2 - (point.z - z) * scale]
  }

  private line(points: readonly Horizontal[]) {
    const path = new Path2D()
    points.forEach((point, i) => {
      const [x, y] = this.project(point)
      if (i === 0) path.moveTo(x, y)
      else path.lineTo(x, y)
    })
    return path
  }

  private drawBase() {
    const pen = this.base.getContext('2d')!
    pen.scale(this.base.width / width, this.base.height / height)
    pen.fillStyle = '#142431'
    pen.fillRect(0, 0, width, height)
    pen.lineCap = pen.lineJoin = 'round'
    pen.strokeStyle = '#244b62'
    pen.lineWidth = 8 * this.frame.scale
    pen.stroke(this.line(riverPoints.map(([x, z]) => ({ x, z }))))
    pen.strokeStyle = '#526878'
    pen.lineWidth = 2.6
    for (const path of this.roads.values()) pen.stroke(path)
    pen.fillStyle = '#90a6b3'
    for (const [x, y] of this.junctions.values()) {
      pen.beginPath()
      pen.arc(x, y, 1.65, 0, Math.PI * 2)
      pen.fill()
    }
  }

  update(time: number, position: Vector3, rotation: Quaternion, speed: number, revision: number, cruise?: AutoCruise) {
    // The map is a passive HUD, independent of WebGL and the driving timestep.
    if (revision === this.lastRevision && time - this.lastDraw < 65) return
    this.lastDraw = time
    this.lastRevision = revision
    this.forward.set(0, 0, 1).applyQuaternion(rotation)
    const path = cruise?.navigationPath
    const turn = cruise?.nextManeuver
    let highlight: Path2D | undefined
    let label: string
    let upcoming: Upcoming | undefined
    if (path) {
      label = cruiseItineraryNames[path.id]
      highlight = this.itineraries.get(path)
      if (!highlight) {
        highlight = this.line(path.points.map(point => point.position))
        const [x, y] = this.project(path.points[0]!.position)
        highlight.lineTo(x, y)
        this.itineraries.set(path, highlight)
      }
    } else {
      label = this.copy.offRoad
    }
    if (turn) {
      upcoming = { junction: turn.junction, distance: turn.distance, move: turn.side }
    } else {
      const road = this.network.nearest(position)
      const distanceFromRoad = Math.hypot(position.x - road.position.x, position.z - road.position.z)
      if (distanceFromRoad <= road.width / 2 + 2) {
        if (!path) {
          label = roadNames[road.route.id] ?? this.copy.unknownRoad
          highlight = this.roads.get(road.route)
        }
        this.travel.copy(this.forward).multiplyScalar(speed < -.25 ? -1 : 1)
        const next = this.network.junctionAhead(road, this.travel)
        if (next) upcoming = { ...next, move: path ? 'straight' : 'forward' }
      }
    }

    const instruction = upcoming ? this.copy[upcoming.move] + ' · ' + (junctionNames[upcoming.junction] ?? upcoming.junction)
      : this.copy.noJunction
    this.setText(this.name, label)
    this.setText(this.instruction, instruction)
    this.setText(this.distance, upcoming ? Math.round(upcoming.distance) + ' m' : '')
    this.draw(position, highlight, upcoming)
  }

  private setText(element: HTMLElement, value: string) {
    if (element.textContent !== value) element.textContent = value
  }

  private draw(position: Vector3, highlight?: Path2D, upcoming?: Upcoming) {
    const pen = this.pen
    pen.drawImage(this.base, 0, 0, width, height)
    if (highlight) {
      pen.lineCap = pen.lineJoin = 'round'
      pen.lineWidth = 3.3
      pen.strokeStyle = '#71d5e5'
      pen.stroke(highlight)
    }
    const junction = upcoming && this.junctions.get(upcoming.junction)
    if (junction) {
      const [x, y] = junction
      pen.beginPath()
      pen.arc(x, y, 4.1, 0, Math.PI * 2)
      pen.fillStyle = '#ffcf85'
      pen.fill()
      pen.lineWidth = 1.35
      pen.strokeStyle = '#263441'
      pen.stroke()
    }
    const [x, y] = this.project(position)
    pen.save()
    pen.translate(Math.max(8, Math.min(width - 8, x)), Math.max(8, Math.min(height - 8, y)))
    pen.rotate(Math.atan2(this.forward.x, this.forward.z))
    pen.beginPath()
    pen.moveTo(0, -6.8)
    pen.lineTo(4.9, 4.9)
    pen.lineTo(0, 2.9)
    pen.lineTo(-4.9, 4.9)
    pen.closePath()
    pen.fillStyle = '#ffffff'
    pen.fill()
    pen.strokeStyle = '#12202b'
    pen.lineWidth = 1.5
    pen.stroke()
    pen.restore()
  }

  dispose() { this.root.remove() }
}
