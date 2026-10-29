import { BufferAttribute, BufferGeometry, Group, Mesh, type Object3D } from 'three'
import { analyzeIslands } from '../debug/GeometryIslands.ts'
import { fitSteeringRim } from './SteeringRimFit.ts'

const inspectionGeometry = new WeakMap<Mesh, BufferGeometry>()
export const retainInspectionGeometry = (mesh: Mesh, geometry?: BufferGeometry) => { if (geometry) inspectionGeometry.set(mesh, geometry); else inspectionGeometry.delete(mesh) }
export const getInspectionGeometry = (mesh: Mesh) => inspectionGeometry.get(mesh) ?? mesh.geometry

/** Copy only referenced vertices, preserving attribute types, normalization, seams and values. */
export function subsetGeometry(source: BufferGeometry, triangles: number[]) {
  const vertices: number[] = [], remap = new Map<number, number>(), indices: number[] = []
  for (const t of triangles) for (let c=0;c<3;c++) {
    const old=source.index?.getX(t*3+c)??t*3+c
    if(!remap.has(old)){remap.set(old,vertices.length);vertices.push(old)}
    indices.push(remap.get(old)!)
  }
  const geometry=new BufferGeometry()
  for(const [name,attribute] of Object.entries(source.attributes)) {
    const interleaved='isInterleavedBufferAttribute' in attribute
    const array=interleaved?attribute.data.array:attribute.array
    const stride=interleaved?attribute.data.stride:attribute.itemSize
    const offset=interleaved?attribute.offset:0
    const Type=array.constructor as new(length:number)=>typeof array
    const data=new Type(vertices.length*attribute.itemSize)
    vertices.forEach((old,i)=>{for(let c=0;c<attribute.itemSize;c++)data[i*attribute.itemSize+c]=array[old*stride+offset+c]!})
    const copy=new BufferAttribute(data,attribute.itemSize,attribute.normalized)
    geometry.setAttribute(name,copy)
  }
  geometry.setIndex(indices)
  geometry.computeBoundingBox();geometry.computeBoundingSphere()
  return geometry
}

export function createSteeringAssembly(root: Object3D) {
  const source=root.getObjectByName('Object_20')
  if(!(source instanceof Mesh))throw Error('Steering source Object_20 is missing')
  const original=source.geometry
  const analysis=analyzeIslands(original)
  const rim=analysis.islands[68],hub=analysis.islands[163]
  // Fail closed if the source topology changes; these IDs were human-confirmed.
  if(rim?.triangles.length!==4376||hub?.triangles.length!==214||analysis.islands.length!==165)throw Error('Steering island signature changed')
  if(original.morphAttributes.position||('isSkinnedMesh' in source)||original.groups.length)throw Error('Steering extraction requires the current static single-material primitive')
  const fit=fitSteeringRim(original,rim.triangles)
  fit.axis.negate() // Driver sits behind the wheel (-Z); positive angle is left from the driver's view.
  // Cockpit before/after comparison exposed detached icons, badge/spoke trim and paddles.
  // Explicit source IDs keep nearby stalks/column/dashboard islands out of the assembly.
  const wheelIds=[...Array.from({length:17},(_,i)=>41+i),68,69,70,71,72,...Array.from({length:12},(_,i)=>153+i)]
  const movedTriangles=wheelIds.flatMap(id=>analysis.islands[id]!.triangles)
  const moved=new Set(movedTriangles)
  const remainder=subsetGeometry(original,Array.from({length:analysis.triangleIsland.length},(_,i)=>i).filter(i=>!moved.has(i)))
  const geometry=subsetGeometry(original,movedTriangles)
  // Pivot is a circle fit to outer rim samples; axis is the fitted rim-plane normal.
  // Both use Object_20 local coordinates, so imported parent rotations/scales are retained.
  // Shift positions only: BufferGeometry.translate also renormalizes imported normals.
  const positions=geometry.getAttribute('position')
  for(let i=0;i<positions.count;i++) positions.setXYZ(i,positions.getX(i)-fit.pivot.x,positions.getY(i)-fit.pivot.y,positions.getZ(i)-fit.pivot.z)
  positions.needsUpdate=true
  geometry.computeBoundingBox();geometry.computeBoundingSphere()
  const pivot=new Group();pivot.name='SteeringPivot';pivot.position.copy(fit.pivot)
  const wheel=new Mesh(geometry,source.material);wheel.name='SteeringWheelAssembly_68_163'
  wheel.castShadow=source.castShadow;wheel.receiveShadow=source.receiveShadow
  pivot.add(wheel)
  const detailsSource=root.getObjectByName('Object_21')
  if(!(detailsSource instanceof Mesh))throw Error('Steering detail source Object_21 missing')
  const detailsOriginal=detailsSource.geometry
  const detailsAnalysis=analyzeIslands(detailsOriginal)
  const detailTriangles=detailsAnalysis.islands.slice(0,17).flatMap(i=>i.triangles)
  if(detailsAnalysis.islands.length!==283||detailTriangles.length!==2216||detailsOriginal.groups.length||Object.keys(detailsOriginal.morphAttributes).length)throw Error('Steering detail topology changed')
  const detailSet=new Set(detailTriangles)
  const detailsGeometry=subsetGeometry(detailsOriginal,detailTriangles)
  // Both primitives share the same parent and identity local transform in the supplied GLB.
  if(detailsSource.parent!==source.parent || !detailsSource.matrix.equals(source.matrix))throw Error('Steering detail source transform changed')
  const detailPositions=detailsGeometry.getAttribute('position')
  for(let i=0;i<detailPositions.count;i++)detailPositions.setXYZ(i,detailPositions.getX(i)-fit.pivot.x,detailPositions.getY(i)-fit.pivot.y,detailPositions.getZ(i)-fit.pivot.z)
  detailsGeometry.computeBoundingBox();detailsGeometry.computeBoundingSphere()
  const details=new Mesh(detailsGeometry,detailsSource.material)
  details.name='SteeringWheelDetails_Object21';details.castShadow=detailsSource.castShadow;details.receiveShadow=detailsSource.receiveShadow
  pivot.add(details)
  const detailsRemainder=subsetGeometry(detailsOriginal,Array.from({length:detailsAnalysis.triangleIsland.length},(_,i)=>i).filter(i=>!detailSet.has(i)))
  detailsSource.geometry=detailsRemainder
  inspectionGeometry.set(detailsSource,detailsOriginal)
  // Child under Object_20: exact original transform chain, with no unrelated interior children.
  source.add(pivot)
  source.geometry=remainder
  inspectionGeometry.set(source,original)
  return {source,pivot,wheel,details,detailsSource,detailTriangles,fit,original,movedTriangles,
    dispose(){pivot.removeFromParent();geometry.dispose();remainder.dispose();source.geometry=original;inspectionGeometry.delete(source);detailsGeometry.dispose();detailsRemainder.dispose();detailsSource.geometry=detailsOriginal;inspectionGeometry.delete(detailsSource)},
  }
}
export type SteeringAssembly = ReturnType<typeof createSteeringAssembly>



