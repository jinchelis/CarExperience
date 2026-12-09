import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, Vector2, Vector3 } from 'three'
import { riverPoints } from './RoadLoop.ts'

export const canalLevel = -1.15
const halfWidth = 4.5
const points = riverPoints.map(([x, z]) => new Vector3(x, canalLevel, z))
const lengths = points.map((point, i) => i ? point.distanceTo(points[i - 1]!) : 0)
const stations = lengths.map((_, i) => lengths.slice(0, i + 1).reduce((sum, length) => sum + length, 0))
export const canalStones = [
  [52, -1.05, 14, 1.2, .8], [56, -1.02, 28, 1.4, .9], [54, -.98, 45, 1.1, .7],
  [55, -1.04, 62, 1.3, 1], [59, -1.02, 85, 1.5, .9], [64, -1.06, 98, 1.2, .8],
] as const

export function createCanalWater(time: { value: number }, atmosphere: { value: Vector3 } = { value: new Vector3() }) {
  const positions: number[] = [], uv: number[] = [], indices: number[] = []
  const sides: Vector3[] = []
  const push = (point: Vector3, across: number, along: number) => {
    const index = positions.length / 3
    positions.push(point.x, point.y, point.z)
    uv.push(across, along)
    return index
  }
  for (const [i, point] of points.entries()) {
    const previous = points[Math.max(0, i - 1)]!, next = points[Math.min(points.length - 1, i + 1)]!
    const tangent = next.clone().sub(previous).normalize()
    const side = new Vector3(tangent.z, 0, -tangent.x)
    const edge = (i ? point.clone().sub(previous) : next.clone().sub(point)).normalize()
    sides.push(side.clone())
    // A shared miter at each bend keeps the ribbon continuous and inside the revetment.
    side.multiplyScalar(halfWidth / side.dot(new Vector3(edge.z, 0, -edge.x)))
    for (const sign of [-1, 1]) push(point.clone().addScaledVector(side, sign), sign, stations[i]!)
    if (i) {
      const a = i * 2 - 2
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  // Integrate the rounded ends into the same surface to avoid coplanar pond overlap.
  for (const i of [0, points.length - 1]) {
    const point = points[i]!, side = sides[i]!, start = i === 0
    const tangent = new Vector3(-side.z, 0, side.x).multiplyScalar(start ? -1 : 1)
    const anchor = i * 2 + 1
    let previous = anchor
    for (let j = 1; j <= 16; j++) {
      const angle = j / 16 * Math.PI, across = Math.cos(angle), along = Math.sin(angle) * halfWidth
      const vertex = j === 16 ? i * 2 : push(point.clone().addScaledVector(side, halfWidth * across)
        .addScaledVector(tangent, along), across, stations[i]! + along * (start ? -1 : 1))
      if (j > 1) {
        if (start) indices.push(anchor, previous, vertex)
        else indices.push(anchor, vertex, previous)
      }
      previous = vertex
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()

  const material = new MeshStandardMaterial({ color: 0x315f59, roughness: .38, metalness: .09 })
  const stones = canalStones.map(([x, , z]) => new Vector2(x, z))
  material.onBeforeCompile = shader => {
    shader.uniforms.canalTime = time
    shader.uniforms.canalStones = { value: stones }
    shader.uniforms.canalAtmosphere = atmosphere
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCanal; varying vec2 vCanalPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCanal = uv; vCanalPosition = position.xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float canalTime;
        uniform vec2 canalStones[${stones.length}];
        uniform vec3 canalAtmosphere;
        varying vec2 vCanal;
        varying vec2 vCanalPosition;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float along = vCanal.y - canalTime * .48;
        float across = vCanal.x;
        float swell = sin(along * 1.54 + across * 4.2 + .7 * sin(along * .37));
        float ripples = sin(along * 5.7 - across * 18. + 1.8 * sin(along * .94 + across * 2.3));
        float fine = sin(along * 11.1 + across * 33.);
        float rainDisturb = sin(vCanalPosition.x * 19. + canalTime * 9.) * sin(vCanalPosition.y * 23. - canalTime * 11.) * canalAtmosphere.z;
        float edge = smoothstep(.56, 1., abs(across));
        float wake = 0.;
        for (int i = 0; i < ${stones.length}; i++) {
          vec2 d = vCanalPosition - canalStones[i];
          if (abs(d.y) < 3.8) {
            float r = length(d * vec2(1.15, .65));
            float tail = smoothstep(-.8, .65, d.y) * (1. - smoothstep(1.3, 3.8, d.y));
            wake += max(0., sin(r * 13. - canalTime * 3.1)) * tail * (1. - smoothstep(.6, 2.3, r));
          }
        }
        vec3 dayTint = mix(vec3(.80, 1.08, 1.06), vec3(.46, .70, .70), edge);
        vec3 duskTint = mix(vec3(.95, .74, .68), vec3(.44, .38, .48), edge);
        vec3 nightTint = mix(vec3(.34, .48, .66), vec3(.16, .24, .36), edge);
        vec3 waterTint = mix(mix(dayTint, duskTint, canalAtmosphere.x), nightTint, canalAtmosphere.y);
        diffuseColor.rgb *= waterTint * (1. + .082 * swell + .045 * ripples + .035 * rainDisturb);
        diffuseColor.rgb += vec3(.013, .027, .025) * wake;
      `)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        vec3 rippleNormal = mat3(viewMatrix) * vec3(.046 * ripples + .021 * fine + .018 * rainDisturb, 0., .061 * swell - .017 * fine + .018 * rainDisturb);
        normal = normalize(normal + rippleNormal * (1. - edge * .55));
        float grazing = 1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
        vec3 grazingColor = mix(mix(vec3(.008, .013, .016), vec3(.032, .018, .012), canalAtmosphere.x), vec3(.009, .014, .024), canalAtmosphere.y);
        diffuseColor.rgb += grazingColor * grazing * grazing;
      `)
  }
  material.customProgramCacheKey = () => 'living-canal'
  const mesh = new Mesh(geometry, material)
  mesh.name = 'Canal / directional ripples and stone wakes'
  mesh.receiveShadow = true
  return mesh
}
