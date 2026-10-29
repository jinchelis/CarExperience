import { readFileSync } from 'node:fs'
import { BufferAttribute, BufferGeometry } from 'three'
export function readGeometry(name='Object_20') {
 const bytes=readFileSync('public/models/cars/2010_mercedes-benz_sls_amg.glb'),length=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+length)),bin=bytes.subarray(28+length)
 const node=json.nodes.find(n=>n.name===name),mesh=json.meshes[node.mesh]
 const geometry=new BufferGeometry(), primitive=mesh.primitives[0]
 const types={5126:Float32Array,5125:Uint32Array,5123:Uint16Array,5121:Uint8Array,5122:Int16Array,5120:Int8Array},sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}
 const attribute=id=>{const a=json.accessors[id],view=json.bufferViews[a.bufferView],Type=types[a.componentType],size=sizes[a.type],data=new Type(a.count*size);for(let i=0;i<a.count;i++){const offset=(view.byteOffset??0)+(a.byteOffset??0)+i*(view.byteStride??size*Type.BYTES_PER_ELEMENT);new Uint8Array(data.buffer,i*size*Type.BYTES_PER_ELEMENT,size*Type.BYTES_PER_ELEMENT).set(bin.subarray(offset,offset+size*Type.BYTES_PER_ELEMENT))}return new BufferAttribute(data,size,a.normalized??false)}
 for(const [key,id] of Object.entries(primitive.attributes)) geometry.setAttribute(({POSITION:'position',NORMAL:'normal',TEXCOORD_0:'uv',TEXCOORD_1:'uv1',COLOR_0:'color',TANGENT:'tangent'})[key]??key,attribute(id))
 if(primitive.indices!==undefined)geometry.setIndex(attribute(primitive.indices))
 return {geometry,json,node,primitive}
}
