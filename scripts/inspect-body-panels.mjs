import { readCarFixture } from './read-car-fixture.mjs'
import { bodyPanelSources, createBodyPanelAssembly } from '../src/car/BodyPanelAssembly.ts'
import { BodyPanelController } from '../src/car/BodyPanelController.ts'

const assembly = createBodyPanelAssembly(readCarFixture())
const controller = new BodyPanelController(assembly)
console.log(JSON.stringify({ sources: bodyPanelSources, panels: assembly.panels.map(panel => ({
  id: panel.id, pivot: panel.fit.pivot.toArray(), axis: panel.fit.axis.toArray(), edgeSamples: panel.fit.samples,
  maxDegrees: panel.id === 'hood' ? controller.options.hoodAngle : controller.options.trunkAngle,
  parts: panel.parts.map(mesh => ({ name: mesh.name, material: mesh.material.name,
    triangles: (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 })),
})) }, null, 2))
assembly.dispose()
