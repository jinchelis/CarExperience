import { Mesh, type Object3D } from 'three'
const keywords = {
  steering: /steer|lenkrad|volant/i,
  dashboard: /dashboard|dash|instrument|cluster|gauge|console/i,
  doors: /door|tuer|tür|gullwing/i,
  hood: /hood|bonnet|motorhaube/i,
  trunk: /trunk|boot|tailgate/i,
  headlights: /headlight|headlamp|lamp|light|scheinwerfer/i,
  indicators: /indicator|blinker|turn.?signal/i,
  wheels: /wheel|tire|tyre|rim|felge/i,
  interior: /interior|cockpit|seat|cabin|pedal|upholstery/i,
}
export function inspectModel(root: Object3D) {
  let nodeCount = 0, meshCount = 0
  const candidates: Record<string, string[]> = Object.fromEntries(Object.keys(keywords).map(key => [key, []]))
  const tree: string[] = []
  function visit(node: Object3D, depth: number) {
    nodeCount++
    const materials = node instanceof Mesh
      ? (Array.isArray(node.material) ? node.material : [node.material]).map(m => m.name || '(unnamed)').join(', ')
      : ''
    if (node instanceof Mesh) meshCount++
    tree.push(`${'  '.repeat(depth)}${node.name || '(unnamed)'} [${node.type}]${materials ? ` materials: ${materials}` : ''}`)
    for (const [category, pattern] of Object.entries(keywords)) {
      if (node.name && pattern.test(node.name)) candidates[category]!.push(node.name)
    }
    node.children.forEach(child => visit(child, depth + 1))
  }
  visit(root, 0)
  console.group('SLS AMG model inspection')
  console.log(tree.join('\n'))
  console.log({ nodeCount, meshCount, candidates })
  console.info('Name matches are candidates, not verified components. Dimensions use model units; Y-up is assumed.')
  console.groupEnd()
  return { nodeCount, meshCount, candidates }
}

