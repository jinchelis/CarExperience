import { Group, Mesh, MeshPhysicalMaterial, DoubleSide } from 'three'
import { readGeometry } from './read-glb-geometry.mjs'

/** Test-only scene fixture retaining actual GLB hierarchy, transforms and all attributes. */
export function readCarFixture() {
 const {json}=readGeometry(),materials=json.materials.map(def=>{
  const m=new MeshPhysicalMaterial({side:def.doubleSided?DoubleSide:0,roughness:def.pbrMetallicRoughness?.roughnessFactor??1,metalness:def.pbrMetallicRoughness?.metallicFactor??1})
  m.name=def.name;const c=def.pbrMetallicRoughness?.baseColorFactor??[1,1,1,1];m.color.fromArray(c);m.opacity=c[3];m.transparent=def.alphaMode==='BLEND';m.emissive.fromArray(def.emissiveFactor??[0,0,0]);m.emissiveIntensity=def.extensions?.KHR_materials_emissive_strength?.emissiveStrength??1;m.transmission=def.extensions?.KHR_materials_transmission?.transmissionFactor??0
  return m
 })
 const nodes=json.nodes.map(node=>{
  let object
  if(node.mesh!==undefined){if(json.meshes[node.mesh].primitives.length!==1)throw Error('Fixture requires one primitive per source');const data=readGeometry(node.name);object=new Mesh(data.geometry,materials[data.primitive.material])}else object=new Group()
  object.name=node.name
  if(node.matrix){object.matrix.fromArray(node.matrix);object.matrix.decompose(object.position,object.quaternion,object.scale)}else{if(node.translation)object.position.fromArray(node.translation);if(node.rotation)object.quaternion.fromArray(node.rotation);if(node.scale)object.scale.fromArray(node.scale)}
  return object
 })
 json.nodes.forEach((n,i)=>{for(const child of n.children??[])nodes[i].add(nodes[child])})
 const root=new Group();for(const id of json.scenes[json.scene??0].nodes)root.add(nodes[id]);root.updateWorldMatrix(true,true)
 return root
}
