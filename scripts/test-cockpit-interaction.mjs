import assert from'node:assert/strict'
import{Group,PerspectiveCamera,Vector3,BoxGeometry,Mesh,MeshBasicMaterial,Vector2}from'three'
import{CockpitInteraction}from'../src/car/CockpitInteraction.ts'
import{CarState}from'../src/car/CarState.ts'
import{getVehicleActions}from'../src/car/VehicleActions.ts'
import{EngineInput}from'../src/car/EngineInput.ts'
import{VehicleInput}from'../src/car/VehicleInput.ts'
class Element extends EventTarget{
 listeners=new Map();style={};hidden=false;disabled=false;textContent='';children=[];isContentEditable=false;tagName='DIV'
 addEventListener(type,fn,opts){super.addEventListener(type,fn,opts);if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn)}
 removeEventListener(type,fn,opts){super.removeEventListener(type,fn,opts);this.listeners.get(type)?.delete(fn)}
 setAttribute(){} append(...nodes){this.children.push(...nodes)}remove(){}getBoundingClientRect(){return{left:0,top:0,width:1000,height:800}}
 count(){return[...this.listeners.values()].reduce((n,s)=>n+s.size,0)}
}
globalThis.HTMLElement=Element;globalThis.window=new Element();globalThis.document=new Element();document.createElement=()=>new Element()
const root=new Group(),camera=new PerspectiveCamera(60,1.25,.01,10);camera.position.set(0,0,1);camera.lookAt(0,0,0);camera.updateMatrixWorld();const canvas=new Element(),container=new Element();let cockpit=true,mode=false,calls=0
const h={id:'test',label:'Real switch',position:new Vector3(),radius:.03,enabled:true,action:()=>calls++,state:()=>'OFF',canActivate:()=>true,evidence:'Test geometry',kind:'invisible hotspot'}
const ui=new CockpitInteraction(container,canvas,root,[h],()=>camera,()=>cockpit,active=>{mode=active})
const emit=(type,values={})=>{const event=new Event(type,{cancelable:true});Object.assign(event,{pointerId:1,clientX:500,clientY:400,button:0,...values});canvas.dispatchEvent(event)}
const click=()=>{emit('pointerdown');emit('pointerup')}
ui.setActive(true);assert.ok(mode);emit('pointermove');ui.update(.1);assert.equal(canvas.style.cursor,'pointer');assert.equal(ui.pick(new Vector2(0,0)),h);click();assert.equal(calls,1)
emit('pointerdown');emit('pointermove',{clientX:510});emit('pointerup',{clientX:510});assert.equal(calls,1)
emit('pointerdown');emit('pointercancel');emit('pointerup');assert.equal(calls,1)
h.enabled=false;click();assert.equal(calls,1);h.enabled=true
const inspection=new Event('inspectionchange');inspection.detail=true;canvas.dispatchEvent(inspection);click();assert.equal(calls,1);inspection.detail=false;canvas.dispatchEvent(inspection)
const wall=new Mesh(new BoxGeometry(.5,.5,.1),new MeshBasicMaterial());wall.position.z=.5;root.add(wall);assert.equal(ui.pick(new Vector2(0,0)),undefined);click();assert.equal(calls,1);wall.visible=false;click();assert.equal(calls,2)
cockpit=false;ui.update(.1);assert.equal(ui.active,false);assert.equal(mode,false);click();assert.equal(calls,2)
cockpit=true;ui.setActive(true);window.dispatchEvent(new Event('blur'));assert.equal(ui.active,false)
let disposed=0;ui.sphere.addEventListener('dispose',()=>disposed++);ui.dispose();assert.equal(disposed,1);assert.equal(canvas.count(),0);assert.equal(window.count(),0);assert.equal(root.children.length,1);wall.geometry.dispose();wall.material.dispose()
// Both keyboard adapters and the physical callback registry operate the exact same state/actions.
const state=new CarState(),actions=getVehicleActions(state),engine=new EngineInput(state),vehicle=new VehicleInput(state),button=new Element();button.tagName='BUTTON'
const key=code=>{const e=new Event('keydown',{cancelable:true});Object.assign(e,{code,repeat:false});Object.defineProperty(e,'target',{value:button});window.dispatchEvent(e)}
actions.toggleEngine();assert.equal(state.ignition,'STARTING');state.update(3);key('KeyE');assert.equal(state.ignition,'STOPPING');state.update(2);key('KeyE');assert.equal(state.ignition,'STARTING');state.update(3);actions.toggleEngine();assert.equal(state.ignition,'STOPPING')
key('KeyH');assert.ok(state.hazardLights);actions.toggleHazards();assert.equal(state.hazardLights,false);key('KeyL');assert.ok(state.headlights);actions.toggleHeadlights();assert.equal(state.headlights,false);key('KeyX');assert.equal(state.wiperMode,'LOW');actions.cycleWipers();assert.equal(state.wiperMode,'HIGH');actions.cycleWipers();assert.equal(state.wiperMode,'OFF')
engine.dispose();vehicle.dispose();assert.equal(window.count(),0);assert.equal(document.count(),0)
console.log('PASS: raycast hover/click, drag/cancel guards, disabled actions, opaque occlusion, inspection/Orbit suppression, mode/blur lifecycle, listener/resource disposal and keyboard/physical command parity')
