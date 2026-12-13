import {WebGLRenderer, Scene, PerspectiveCamera, Mesh, RingGeometry, ShaderMaterial, Vector2} from 'three';

// Reflective grooves on a tilted annulus. The centre picture stays a native image.
export function makeDisc(box: HTMLElement, lost: () => void) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  const gl = canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
  if (!gl) return null;
  const renderer = new WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
  const scene = new Scene(), camera = new PerspectiveCamera(34,1,.1,10);
  camera.position.z=3.42;
  const geometry = new RingGeometry(.062,.98,144,2);
  const uniforms={light:{value:new Vector2(0,0)},angle:{value:0}};
  const material = new ShaderMaterial({uniforms,
    vertexShader:`varying vec2 disc;
      void main(){disc=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec2 disc;uniform vec2 light;uniform float angle;
      float band(float x,float spread){return exp(-x*x/spread);}
      void main(){
        float r=length(disc), a=atan(disc.y,disc.x);
        float d=a+angle*.38+light.x*.82+light.y*.43;
        float beam=pow(abs(cos(d+.8)),18.);
        float glint=pow(abs(cos(d-.6)),65.);
        float grooves=sin(r*308.+.5*sin(a*2.+angle))*.029;
        vec3 spectrum=.54+.46*cos(vec3(0.,2.1,4.2)+d*5.+r*3.+angle);
        vec3 c=vec3(.105,.095,.15)+grooves+vec3(.17,.165,.19)*pow(abs(sin(d)),5.);
        c+=spectrum*(.24+.42*beam)*pow(abs(cos(d+.8)),4.)+vec3(.58,.54,.55)*beam;
        c+=glint*(.4+spectrum*.35)+.09*pow(abs(sin(d*3.)),22.);
        c+=.18*band(r-.955,.000024)+.45*band(r-.978,.00007)+.28*band(r-.425,.00006);
        if(r<.408)c=vec3(.76,.68,.86)+.13*cos(a-angle)+.09*cos(r*90.);
        if(r<.135)c=vec3(.12,.1,.16)+band(r-.10,.00018)*.52;
        gl_FragColor=vec4(c,1.);
      }`});
  const disc=new Mesh(geometry,material);scene.add(disc);
  let released=false;
  function size(){const n=Math.max(1,Math.min(520,Math.round(box.clientWidth*Math.min(window.devicePixelRatio||1,2))));renderer.setSize(n,n,false);}
  function draw(x:number,y:number,angle:number){
    if(released)return;
    uniforms.light.value.set(x,y);uniforms.angle.value=angle;
    disc.rotation.set(y*.29-.09,x*.35-.18,angle*.18);
    renderer.render(scene,camera);
  }
  function dispose(){if(released)return;released=true;canvas.removeEventListener('webglcontextlost',lost);geometry.dispose();material.dispose();renderer.dispose();renderer.forceContextLoss();canvas.remove();}
  canvas.addEventListener('webglcontextlost',lost);
  try{size();draw(0,0,0);box.prepend(canvas);}catch{dispose();return null;}
  return {draw,size,dispose};
}
