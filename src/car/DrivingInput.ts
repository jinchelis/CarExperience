import type { CarState } from './CarState.ts'
import { isEditingTarget } from './InputGuards.ts'
export class DrivingInput {
 private state:CarState
 private keys=new Set<string>()
 private recover?: () => void
 constructor(state:CarState, recover?: () => void){this.state=state;this.recover=recover;window.addEventListener('keydown',this.down);window.addEventListener('keyup',this.up);window.addEventListener('blur',this.clear);document.addEventListener('visibilitychange',this.clear)}
 private down=(e:KeyboardEvent)=>{
  if(isEditingTarget(e.target)||e.ctrlKey||e.altKey||e.metaKey)return
  if(e.code==='KeyT'&&this.recover){
   e.preventDefault()
   if(!e.repeat){this.clear();this.recover()}
   return
  }
  if(!['KeyW','KeyS','KeyA','KeyD','ArrowLeft','ArrowRight'].includes(e.code))return
  e.preventDefault()
  if(e.repeat&&!this.keys.has(e.code))return
  if(!e.repeat&&!this.keys.has(e.code)&&Math.abs(this.state.speed)<.35){if(e.code==='KeyS')this.state.direction='REVERSE';if(e.code==='KeyW')this.state.direction='FORWARD'}
  this.keys.add(e.code);this.apply()
 }
 private up=(e:KeyboardEvent)=>{this.keys.delete(e.code);this.apply()}
 private apply(){const s=this.state,w=this.keys.has('KeyW'),back=this.keys.has('KeyS');s.steeringInput=Number(this.keys.has('KeyA')||this.keys.has('ArrowLeft'))-Number(this.keys.has('KeyD')||this.keys.has('ArrowRight'));s.driveDemand=s.direction==='FORWARD'?Number(w&&!back):Number(back&&!w);s.brake=s.direction==='FORWARD'?Number(back):Number(w)}
 private clear=()=>{this.keys.clear();this.apply()}
 dispose(){window.removeEventListener('keydown',this.down);window.removeEventListener('keyup',this.up);window.removeEventListener('blur',this.clear);document.removeEventListener('visibilitychange',this.clear);this.clear()}
}
