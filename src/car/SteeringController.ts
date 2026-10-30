import type { SteeringAssembly } from './SteeringAssembly.ts'

export interface SteeringOptions { maxAngle: number; steeringSpeed: number; returnSpeed: number; acceleration: number }
export class SteeringController {
  readonly options: SteeringOptions
  angle = 0
  input = 0
  private velocity = 0
  private keys = new Set<string>()
  private assembly: SteeringAssembly
  constructor(assembly: SteeringAssembly, options: Partial<SteeringOptions> = {}) {
    this.assembly=assembly
    this.options={maxAngle:Math.PI*0.75,steeringSpeed:2.6,returnSpeed:3.4,acceleration:12,...options}
    window.addEventListener('keydown',this.keyDown)
    window.addEventListener('keyup',this.keyUp)
    window.addEventListener('blur',this.clear)
    document.addEventListener('visibilitychange',this.clear)
  }
  private editing(event: KeyboardEvent) {
    const target=event.target
    return target instanceof HTMLElement && (target.isContentEditable || ['INPUT','TEXTAREA','SELECT'].includes(target.tagName))
  }
  private keyDown=(event:KeyboardEvent)=>{
    if(this.editing(event)||event.ctrlKey||event.metaKey||event.altKey)return
    if(['KeyA','KeyD','ArrowLeft','ArrowRight'].includes(event.code)){event.preventDefault();this.keys.add(event.code)}
  }
  private keyUp=(event:KeyboardEvent)=>{this.keys.delete(event.code)}
  private clear=()=>{this.keys.clear()}
  update(delta:number, normalized?:number) {
    if(normalized!==undefined){this.input=normalized;this.angle=normalized*this.options.maxAngle;this.assembly.pivot.quaternion.setFromAxisAngle(this.assembly.fit.axis,this.angle);return}
    const dt=Math.min(Math.max(delta,0),0.1)
    this.input=Number(this.keys.has('KeyA')||this.keys.has('ArrowLeft'))-Number(this.keys.has('KeyD')||this.keys.has('ArrowRight'))
    const target=this.input*this.options.maxAngle
    const difference=target-this.angle
    const desired=Math.sign(difference)*Math.min(this.input?this.options.steeringSpeed:this.options.returnSpeed,Math.abs(difference)*8)
    const change=this.options.acceleration*dt
    this.velocity+=Math.max(-change,Math.min(change,desired-this.velocity))
    const step=this.velocity*dt
    if(Math.abs(step)>=Math.abs(difference)&&step*difference>=0){this.angle=target;this.velocity=0}else this.angle+=step
    this.angle=Math.max(-this.options.maxAngle,Math.min(this.options.maxAngle,this.angle))
    this.assembly.pivot.quaternion.setFromAxisAngle(this.assembly.fit.axis,this.angle)
  }
  get debugText(){const v=(value:{toArray():number[]})=>value.toArray().map(n=>n.toFixed(4)).join(', ');return `Steering input: ${this.input}\nWheel: ${(this.angle*180/Math.PI).toFixed(1)}° / ±${(this.options.maxAngle*180/Math.PI).toFixed(0)}°\nPivot (Object_20 local): ${v(this.assembly.fit.pivot)}\nAxis (local): ${v(this.assembly.fit.axis)}\nA/D or ←/→ · wheel visual only`}
  dispose(){window.removeEventListener('keydown',this.keyDown);window.removeEventListener('keyup',this.keyUp);window.removeEventListener('blur',this.clear);document.removeEventListener('visibilitychange',this.clear)}
}

