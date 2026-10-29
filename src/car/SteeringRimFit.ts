import { Matrix3, Vector3, type BufferGeometry } from 'three'

/** Least-variance plane of unique rim samples (Jacobi eigensolver, symmetric covariance). */
export function fitPlane(points: Vector3[]) {
  const center = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length)
  const a = [[0,0,0],[0,0,0],[0,0,0]], v = [[1,0,0],[0,1,0],[0,0,1]]
  for (const point of points) {
    const d = point.clone().sub(center).toArray()
    for (let i=0;i<3;i++) for(let j=0;j<3;j++) a[i]![j]! += d[i]! * d[j]!
  }
  for(let step=0;step<40;step++) {
    let p=0,q=1
    for(const [i,j] of [[0,2],[1,2]]) if(Math.abs(a[i!]![j!]!)>Math.abs(a[p]![q]!)){p=i!;q=j!}
    if(Math.abs(a[p]![q]!)<1e-12) break
    const angle=0.5*Math.atan2(2*a[p]![q]!,a[q]![q]!-a[p]![p]!)
    const c=Math.cos(angle),s=Math.sin(angle)
    const app=a[p]![p]!,aqq=a[q]![q]!,apq=a[p]![q]!
    for(let k=0;k<3;k++) if(k!==p&&k!==q){const x=a[k]![p]!,y=a[k]![q]!;a[k]![p]=a[p]![k]=c*x-s*y;a[k]![q]=a[q]![k]=s*x+c*y}
    a[p]![p]=c*c*app-2*s*c*apq+s*s*aqq;a[q]![q]=s*s*app+2*s*c*apq+c*c*aqq;a[p]![q]=a[q]![p]=0
    for(let k=0;k<3;k++){const x=v[k]![p]!,y=v[k]![q]!;v[k]![p]=c*x-s*y;v[k]![q]=s*x+c*y}
  }
  const k=[0,1,2].sort((i,j)=>a[i]![i]!-a[j]![j]!)[0]!
  const axis=new Vector3(v[0]![k],v[1]![k],v[2]![k]).normalize()
  if(axis.z<0) axis.negate() // Positive axis faces the seated driver in this asset.
  return {center,axis}
}
export function fitSteeringRim(geometry: BufferGeometry, triangles: number[]) {
  const attr=geometry.getAttribute('position'), unique=new Map<string,Vector3>()
  for(const t of triangles) for(let c=0;c<3;c++) {
    const p=new Vector3().fromBufferAttribute(attr,geometry.index?.getX(t*3+c)??t*3+c)
    unique.set(p.toArray().join(','),p)
  }
  const points=[...unique.values()]
  const initial=fitPlane(points)
  // Rim samples are outside 78% of maximum radial extent; excludes hub/spokes.
  const radial=(p:Vector3)=>p.clone().sub(initial.center).projectOnPlane(initial.axis).length()
  const radius=Math.max(...points.map(radial))
  const rim=points.filter(p=>radial(p)>radius*0.78)
  const {center,axis}=fitPlane(rim)
  const u=new Vector3(1,0,0).projectOnPlane(axis).normalize(),w=new Vector3().crossVectors(axis,u)
  let xx=0,xy=0,yy=0,x=0,y=0,bx=0,by=0,b=0
  for(const p of rim){const d=p.clone().sub(center),i=d.dot(u),j=d.dot(w),r=i*i+j*j;xx+=i*i;xy+=i*j;yy+=j*j;x+=i;y+=j;bx+=i*r;by+=j*r;b+=r}
  const matrix=new Matrix3().set(xx,xy,x,xy,yy,y,x,y,rim.length)
  if(Math.abs(matrix.determinant())<1e-12)throw Error('Degenerate steering rim fit')
  const fit=new Vector3(bx,by,b).applyMatrix3(matrix.invert())
  const pivot=center.clone().addScaledVector(u,fit.x/2).addScaledVector(w,fit.y/2)
  return {pivot,axis,radius:Math.sqrt(fit.z+(fit.x*fit.x+fit.y*fit.y)/4),samples:rim.length}
}
