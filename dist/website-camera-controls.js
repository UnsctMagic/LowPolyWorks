import {MOUSE,TOUCH} from 'three';
import {EditorCameraControls,preserveShiftCameraAction,zoomEditorCamera} from './vendor/mdlxl/app/editor-camera-controls.js';
import {MODEL_CAMERA_FOV_FACTOR} from './vendor/mdlxl/app/portrait-view.js';
import {bindScrollSensitivity,pointerSensitivityValue} from './vendor/mdlxl/app/viewport-performance.js';

// Match MDLxL 0.40.4 zoom without modifying the vendored controls.
const MAX_BACK_AWAY=50;
class WebsiteCameraControls extends EditorCameraControls {
 _customWheelEvent(event){
  const shifted=event.shiftKey&&!event.deltaY&&event.deltaX?{clientX:event.clientX,clientY:event.clientY,deltaMode:event.deltaMode,ctrlKey:event.ctrlKey,deltaY:event.deltaX}:event;
  return {...super._customWheelEvent(shifted),shiftKey:event.shiftKey};
 }
 _handleMouseWheel(event){
  this.lensZoom=!!event.shiftKey;
  try{super._handleMouseWheel(event);}finally{this.lensZoom=false;}
 }
 zoomView(scale){if(scale>0&&scale!==1)this._projectionZoom(scale);}
 _projectionZoom(scale){
  const perspective=this.object.isPerspectiveCamera,portrait=this.portraitDolly?.();
  if(portrait&&!this.lensZoom&&perspective){
   const offset=this.object.position.clone().sub(this.target);
   offset.multiplyScalar(1/scale);this.object.position.copy(this.target).add(offset);this.object.updateMatrixWorld();
  }else if(perspective&&!portrait&&!this.wideLensZoom?.()){
   this._backAwayZoom(scale);
  }else{
   let zoom=this.object.zoom*scale;
   if(portrait&&perspective){
    const minimum=Math.tan(this.object.fov*Math.PI/360)/Math.tan((Math.PI-.0001)*MODEL_CAMERA_FOV_FACTOR/2);
    zoom=Math.max(minimum,zoom);
   }
   zoomEditorCamera(this.object,zoom);
  }
  this.dispatchEvent({type:'change'});
 }
 _backAwayZoom(scale){
  const camera=this.object,offset=camera.position.clone().sub(this.target),distance=offset.length();
  let away=this._backedAway;
  if(away&&Math.abs(away.distance-distance)>distance*1e-6)away=null;
  let lens=camera.zoom,next=distance;
  if(scale<1){
   const wanted=lens*scale;lens=lens>1?Math.max(1,wanted):lens;
   const rest=wanted/lens;
   if(rest<1&&distance>0){away||={start:distance};next=Math.min(distance/rest,away.start*MAX_BACK_AWAY);}
  }else{
   let rest=scale;
   if(away&&distance>away.start){next=Math.max(away.start,distance/scale);rest=scale*next/distance;}
   if(away&&next<=away.start)away=null;
   lens*=rest;
  }
  if(lens!==camera.zoom)zoomEditorCamera(camera,lens);
  if(next!==distance){camera.position.copy(this.target).addScaledVector(offset,next/distance);camera.updateMatrixWorld();}
  this._backedAway=away&&{start:away.start,distance:next};
 }
}

// Navigation settings and capture ordering from MDLxL's vertex Viewport.
export function bindVertexCamera(camera,canvas,onModeChange){
 const controls=new WebsiteCameraControls(camera,canvas);
 controls.enableDamping=false;
 controls.touches={ONE:TOUCH.ROTATE,TWO:TOUCH.DOLLY_PAN};
 controls.mouseButtons={LEFT:MOUSE.ROTATE,MIDDLE:null,RIGHT:MOUSE.PAN};
 const preferences={cameraBindings:{right:'pan',middle:'toggle'},pointerSensitivity:1,scrollSensitivity:2.5,fineSensitivity:.2,wheelMode:'rotate',rightScrollAdjust:true};
 let mode='rotate',zoomDrag=null;
 canvas.tabIndex=0;
 function setMode(value){mode=value;onModeChange?.(mode);}
 function cancelGesture(){zoomDrag=null;controls.enabled=true;}
 const unbindScroll=bindScrollSensitivity(canvas,{
  getPreferences:()=>preferences,
  onChange:value=>preferences.scrollSensitivity=value,
  onPointerChange:value=>preferences.pointerSensitivity=value,
  onPointerAdjustment:cancelGesture,
  onCameraModeToggle:()=>setMode(mode==='rotate'?'work':'rotate'),
  onWheel:(_event,sensitivity)=>controls.zoomSpeed=sensitivity,
 });
 function pointerDown(event){
  canvas.focus({preventScroll:true});
  const action=event.button===2?'move':event.button===1?'toggle':event.altKey?'rotate':mode;
  controls.enabled=true;
  controls.rotateSpeed=controls.panSpeed=pointerSensitivityValue(preferences.pointerSensitivity);
  const mouseAction=value=>value==='move'?MOUSE.PAN:value==='rotate'?MOUSE.ROTATE:null;
  controls.mouseButtons.RIGHT=preserveShiftCameraAction(MOUSE.PAN,event);
  controls.mouseButtons.MIDDLE=null;
  controls.mouseButtons.LEFT=preserveShiftCameraAction(mouseAction(action),event);
  if(event.shiftKey&&action!=='work')controls.rotateSpeed=controls.panSpeed*=preferences.fineSensitivity;
  if(event.button===0&&action==='zoom'){
   zoomDrag={id:event.pointerId,y:event.clientY,factor:1,sensitivity:preferences.pointerSensitivity};
   controls.enabled=false;canvas.setPointerCapture(event.pointerId);
  }
 }
 function pointerMove(event){
  if(!zoomDrag||event.pointerId!==zoomDrag.id)return;
  const factor=Math.exp(-(event.clientY-zoomDrag.y)*zoomDrag.sensitivity*.01);
  controls.zoomView(factor/zoomDrag.factor);zoomDrag.factor=factor;
  controls.update();
 }
 function pointerUp(event){if(zoomDrag?.id===event.pointerId)cancelGesture();}
 canvas.addEventListener('pointerdown',pointerDown,true);
 canvas.addEventListener('pointermove',pointerMove);
 canvas.addEventListener('pointerup',pointerUp);
 canvas.addEventListener('pointercancel',pointerUp);
 return {controls,setMode,dispose(){unbindScroll();canvas.removeEventListener('pointerdown',pointerDown,true);canvas.removeEventListener('pointermove',pointerMove);canvas.removeEventListener('pointerup',pointerUp);canvas.removeEventListener('pointercancel',pointerUp);controls.dispose();}};
}
