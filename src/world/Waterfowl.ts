import { BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, Group, MathUtils, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, RingGeometry, SphereGeometry, TubeGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export type BirdKind = 'mallard' | 'hen' | 'goose'

const paint = (geometry: BufferGeometry, color: number) => {
  const tint = new Color(color)
  const colors = new Float32Array(geometry.getAttribute('position').count * 3)
  for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i)
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}

const ellipsoid = (color: number, position: [number, number, number], scale: [number, number, number], tilt = 0) =>
  paint(new SphereGeometry(1, 12, 8).scale(...scale).rotateX(tilt).translate(...position), color)

const combine = (parts: BufferGeometry[]) => {
  const result = mergeGeometries(parts)!
  for (const part of parts) part.dispose()
  return result
}

function birdGeometry(kind: BirdKind) {
  const goose = kind === 'goose', hen = kind === 'hen'
  const body = goose ? 0xd6d6c7 : hen ? 0x8d7351 : 0x96928a
  const wing = goose ? 0xb6b8aa : hen ? 0x765e43 : 0x716d61
  const head = goose ? 0xf1eee0 : hen ? 0xa58c66 : 0x285342
  const bill = goose ? 0xd18d55 : hen ? 0xb28543 : 0xdbad40
  const scale = goose ? 1.25 : 1
  const bodyParts = [
    ellipsoid(body, [0, .19, 0], [.126, .107, .222]),
    ellipsoid(hen ? wing : goose ? body : 0x765142, [0, .204, .139], [.101, .097, .104], -.3),
    ellipsoid(wing, [0, .211, -.184], [.069, .044, .105], .22),
  ]
  for (const side of [-1, 1]) {
    bodyParts.push(ellipsoid(wing, [side * .096, .214, -.036], [.043, .059, .155], -.14))
    if (!goose) bodyParts.push(ellipsoid(0x3d4970, [side * .129, .215, -.094], [.013, .019, .063], -.12))
  }
  if (goose) {
    const neck = new CatmullRomCurve3([new Vector3(0, .19, .125), new Vector3(0, .32, .171),
      new Vector3(0, .465, .144), new Vector3(0, .521, .167)])
    bodyParts.push(paint(new TubeGeometry(neck, 10, .043, 8), body))
  } else {
    bodyParts.push(ellipsoid(head, [0, .28, .129], [.061, .079, .058], -.32))
    if (!hen) bodyParts.push(ellipsoid(0xf4eee0, [0, .284, .134], [.061, .014, .058], -.32))
  }
  const headParts = [
    ellipsoid(head, [0, .017, 0], [.063, .064, .078], .17),
    ellipsoid(bill, [0, -.004, .076], [.043, .023, .062], -.08),
    ellipsoid(0x876036, [0, -.015, .081], [.036, .008, .053]),
  ]
  for (const side of [-1, 1]) {
    headParts.push(ellipsoid(0x1c1b17, [side * .053, .027, .028], [.014, .013, .013]))
    headParts.push(ellipsoid(0xb7b1a1, [side * .064, .030, .034], [.005, .004, .005]))
  }
  const leg = combine([
    ellipsoid(0xba7446, [0, -.044, -.008], [.017, .054, .018], .12),
    ellipsoid(0xcf864a, [0, -.090, .029], [.042, .014, .055], .02),
  ])
  return { body: combine(bodyParts), head: combine(headParts), leg, scale,
    headHeight: goose ? .535 : .347, headForward: goose ? .182 : .146 }
}

export function createFlock() {
  const plumage = new MeshStandardMaterial({ vertexColors: true, roughness: .84 })
  const templates = new Map<BirdKind, ReturnType<typeof birdGeometry>>()
  const wakeGeometry = new RingGeometry(.86, 1, 20, 1, .16, Math.PI - .32).rotateX(-Math.PI / 2)

  function create(kind: BirdKind, swimming = false) {
    const model = templates.get(kind) ?? birdGeometry(kind)
    templates.set(kind, model)
    const root = new Group(), rig = new Group()
    root.name = `Waterfowl / ${kind}`
    root.add(rig)
    rig.scale.setScalar(model.scale)
    const body = new Mesh(model.body, plumage), head = new Mesh(model.head, plumage)
    body.receiveShadow = head.receiveShadow = true
    head.position.set(0, model.headHeight, model.headForward)
    rig.add(body, head)
    const legs = swimming ? [] : [-.059, .059].map(x => {
      const leg = new Mesh(model.leg, plumage)
      leg.position.set(x, .104, .005)
      rig.add(leg)
      return leg
    })
    const wake = swimming ? new Mesh(wakeGeometry,
      new MeshBasicMaterial({ color: 0x94bfc0, transparent: true, opacity: .22, depthWrite: false })) : undefined
    if (wake) {
      wake.position.set(0, .013, -.28)
      wake.scale.set(.29, 1, .42)
      root.add(wake)
    }
    let stride = 0
    return {
      root,
      pose(dt: number, time: number, moving: number, yaw: number, water = false) {
        const difference = Math.atan2(Math.sin(yaw - root.rotation.y), Math.cos(yaw - root.rotation.y))
        root.rotation.y += difference * (1 - Math.exp(-dt * (water ? 3 : 9)))
        stride += moving * dt * 19
        const walk = MathUtils.clamp(moving / .8, 0, 1)
        rig.position.y = water ? -.125 + .014 * Math.sin(time * 3.6) : walk * .011 * Math.abs(Math.sin(stride))
        rig.rotation.z = water ? .035 * Math.sin(time * 2.6) : walk * .055 * Math.sin(stride)
        head.rotation.x = .06 * Math.sin(time * 2.3) + walk * .07 * Math.cos(stride)
        head.rotation.y = (1 - walk) * .29 * Math.sin(time * 1.07)
        for (const [i, leg] of legs.entries()) {
          const step = Math.sin(stride + i * Math.PI)
          leg.rotation.x = walk * step * .56
          leg.position.y = .104 + walk * .049 * Math.max(0, step)
        }
        if (wake) {
          wake.scale.x = .29 + .045 * Math.sin(time * 2)
          wake.material.opacity = .17 + .045 * Math.sin(time * 2.1)
        }
      },
    }
  }
  return { create }
}
