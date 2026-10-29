import type { CameraManager } from '../camera/CameraManager'

export class CockpitCalibration {
  private element = document.createElement('details')
  private info = document.createElement('pre')
  private copyFailed = false
  private camera: CameraManager
  constructor(panel: HTMLElement, camera: CameraManager) {
    this.camera = camera
    this.element.className = 'cockpit-calibration'
    const title = document.createElement('summary');title.textContent = 'Cockpit calibration (local coordinates)'
    this.element.append(title)
    for (const axis of ['x','y','z'] as const) {
      const label = document.createElement('label');label.textContent = `Eye ${axis} `
      const input = document.createElement('input');input.type='number';input.step='0.01';input.value=camera.eye[axis].toFixed(4)
      input.oninput=()=>{const value=input.valueAsNumber;if(Number.isFinite(value)&&Math.abs(value)<10)camera.eye[axis]=value}
      label.append(input);this.element.append(label)
    }
    const label=document.createElement('label');label.textContent='FOV '
    const input=document.createElement('input');input.type='number';input.min='40';input.max='85';input.step='1';input.value=String(camera.cockpit.fov)
    input.oninput=()=>{const value=input.valueAsNumber;if(Number.isFinite(value)&&value>=40&&value<=85){camera.cockpit.fov=value;camera.cockpit.updateProjectionMatrix()}}
    label.append(input);this.element.append(label,this.info)
    const reset=document.createElement('button');reset.textContent='Center look';reset.type='button';reset.onclick=()=>camera.resetLook()
    const copy=document.createElement('button');copy.textContent='Copy Cockpit Config';copy.type='button'
    const status=document.createElement('span');status.setAttribute('role','status')
    copy.onclick=async()=>{try{this.copyFailed=false;await navigator.clipboard.writeText(JSON.stringify(camera.config,null,2));status.textContent='Copied.'}catch{this.copyFailed=true;status.textContent='Clipboard unavailable; config printed below.';this.info.textContent=JSON.stringify(camera.config,null,2)}}
    this.element.append(reset,copy,status)
    panel.append(this.element)
  }
  update() { if(!this.copyFailed&&this.element.open&&!this.element.parentElement?.hidden)this.info.textContent=this.camera.debugText }
  dispose() { this.element.remove() }
}

