import * as THREE from '/three/three.module.js';

// Original illustrative scene, with no live account, service requests or user data.
const W=960,H=600,TW=1280,TH=800;
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(1);renderer.setSize(W,H);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.setClearColor(0x000000,0);
renderer.domElement.id='walkthrough';document.body.appendChild(renderer.domElement);
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(24.7,W/H,.1,100);
camera.position.set(.10,1.97,7.65);camera.lookAt(0,1.71,-.65);
scene.add(new THREE.HemisphereLight(0xe2e9ed,0x29323c,2.2));
const key=new THREE.DirectionalLight(0xffffff,3.1);key.position.set(-4,7,6);scene.add(key);
const rim=new THREE.DirectionalLight(0x8b9cbd,1.8);rim.position.set(3,4,-5);scene.add(rim);
const metal=new THREE.MeshStandardMaterial({color:0xa1a7b0,metalness:.40,roughness:.34});
const darkMetal=new THREE.MeshStandardMaterial({color:0x202329,metalness:.42,roughness:.46});
const keys=new THREE.MeshStandardMaterial({color:0x13161a,roughness:.87});
const glass=new THREE.MeshStandardMaterial({color:0x08090b,roughness:.35});
function box(w,h,d,mat,x,y,z,parent=scene){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);parent.add(m);return m}
function rounded(w,h,d,r,mat,x,y,z,parent=scene){
 const s=new THREE.Shape(),a=-w/2,b=-h/2;
 s.moveTo(a+r,b);s.lineTo(a+w-r,b);s.quadraticCurveTo(a+w,b,a+w,b+r);
 s.lineTo(a+w,b+h-r);s.quadraticCurveTo(a+w,b+h,a+w-r,b+h);
 s.lineTo(a+r,b+h);s.quadraticCurveTo(a,b+h,a,b+h-r);
 s.lineTo(a,b+r);s.quadraticCurveTo(a,b,a+r,b);
 const m=new THREE.Mesh(new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:true,bevelThickness:.014,bevelSize:.014,bevelSegments:2,steps:1,curveSegments:8}),mat);
 m.position.set(x,y,z);parent.add(m);return m;
}
const body=rounded(5.57,3.03,.065,.13,metal,0,-.025,0);body.rotation.x=-Math.PI/2;
const keyboard=rounded(5.2,1.22,.018,.11,darkMetal,0,.07,-.60);keyboard.rotation.x=-Math.PI/2;
for(let row=0;row<5;row++)for(let col=0;col<13;col++){
 if(row===4&&col>3&&col<9)continue;
 box(row===4&&col===3?1.53:.33,.026,.18,keys,-2.17+col*.36,.101,-1.04+row*.225);
}
const trackpad=rounded(1.74,.84,.012,.09,darkMetal,0,.073,.73);trackpad.rotation.x=-Math.PI/2;const pad=rounded(1.69,.79,.012,.08,metal,0,.081,.73);pad.rotation.x=-Math.PI/2;
box(4.55,.065,.10,darkMetal,0,.10,-1.38);
const lid=new THREE.Group();lid.position.set(0,.14,-1.4);lid.rotation.x=-.13;scene.add(lid);
rounded(5.53,3.48,.048,.115,metal,0,1.78,0,lid);
rounded(5.47,3.44,.016,.09,glass,0,1.78,.068,lid);

const ui=document.createElement('canvas');ui.width=TW;ui.height=TH;const ctx=ui.getContext('2d');
try{const face=new FontFace('Atkinson','url(/font.woff2)',{weight:'200 900'});await face.load();document.fonts.add(face)}catch{}
const brand=new Image();brand.src='/brand.png';await brand.decode();
const protocol=new Image();protocol.src='/mcp.svg';await protocol.decode();
const tex=new THREE.CanvasTexture(ui);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=renderer.capabilities.getMaxAnisotropy();
const display=new THREE.Mesh(new THREE.PlaneGeometry(5.41,3.38),new THREE.MeshBasicMaterial({map:tex,toneMapped:false}));display.position.set(0,1.77,.124);lid.add(display);
const C={bg:'#090a0c',surface:'#111317',pane:'#191c21',line:'#30343b',text:'#f5f6f7',muted:'#a0a5af',lime:'#d5fa62',green:'#a6d36e',ter:'#17181c'};
function rect(x,y,w,h,fill,r=0,stroke){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke()}}
function label(s,x,y,size=24,color=C.text,weight=500,align='left'){ctx.font=weight+' '+size+'px Atkinson, Arial, sans-serif';ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(s,x,y)}
function mono(s,x,y,size=22,color=C.text){ctx.font='500 '+size+'px ui-monospace, monospace';ctx.fillStyle=color;ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(s,x,y)}
function wrap(s,x,y,width,size=25,color=C.muted,line=34){ctx.font='500 '+size+'px Atkinson, Arial, sans-serif';let l='',out=[];for(const word of s.split(' ')){const n=l?l+' '+word:word;if(ctx.measureText(n).width>width&&l){out.push(l);l=word}else l=n}if(l)out.push(l);out.forEach((row,i)=>label(row,x,y+i*line,size,color));return out.length*line}
function check(x,y,color=C.lime,scale=1){ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.strokeStyle=color;ctx.lineWidth=5;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(-10,0);ctx.lineTo(-2,9);ctx.lineTo(15,-11);ctx.stroke();ctx.restore()}
function copyIcon(x,y,color,scale=1){ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.strokeStyle=color;ctx.lineWidth=3;ctx.beginPath();ctx.roundRect(0,0,18,22,3);ctx.stroke();ctx.beginPath();ctx.roundRect(6,6,18,22,3);ctx.stroke();ctx.restore()}
function iconImage(image,x,y,size,white=true){ctx.save();if(white)ctx.filter='invert(1)';ctx.drawImage(image,x,y,size,size);ctx.restore()}
function line(x,y,x2,y2,color,width=3){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke()}
function circle(x,y,r,fill){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill()}
const browserWin={x:30,y:104,w:1120,h:620};
const agentWin={x:160,y:48,w:1090,h:680};
const orange='#ed9d78';
function desktop(){
 const bg=ctx.createLinearGradient(0,0,TW,TH);bg.addColorStop(0,'#263645');bg.addColorStop(1,'#11181f');rect(0,0,TW,TH,bg);
 // A quiet translucent dock with original, recognizable app icon shapes.
 ctx.save();ctx.shadowColor='rgba(0,0,0,.48)';ctx.shadowBlur=15;rect(435,732,410,64,'rgba(89,104,122,.70)',20,'rgba(220,230,245,.28)');ctx.restore();
 const y=740,xs=[455,532,609,686,763];
 // Browser compass.
 rect(xs[0],y,51,49,'#f3f6f7',13);circle(xs[0]+25,y+24,19,'#247cf4');circle(xs[0]+25,y+24,16,'#4aa3fe');
 ctx.save();ctx.translate(xs[0]+25,y+24);ctx.rotate(.63);ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(0,-15);ctx.lineTo(6,4);ctx.lineTo(0,8);ctx.lineTo(-6,4);ctx.closePath();ctx.fill();ctx.fillStyle='#f2515a';ctx.beginPath();ctx.moveTo(0,15);ctx.lineTo(6,-4);ctx.lineTo(0,-8);ctx.lineTo(-6,-4);ctx.closePath();ctx.fill();ctx.restore();
 // Terminal.
 rect(xs[1],y,51,49,'#252930',12);line(xs[1]+12,y+14,xs[1]+22,y+24,'#fff',4);line(xs[1]+22,y+24,xs[1]+12,y+34,'#fff',4);line(xs[1]+26,y+34,xs[1]+39,y+34,'#fff',3);
 // V-House actual local mark, no invented logo.
 rect(xs[2],y,51,49,C.lime,12);iconImage(brand,xs[2]+7,y+6,37,false);
 // Coding workspace.
 rect(xs[3],y,51,49,'#d9896b',12);line(xs[3]+17,y+14,xs[3]+9,y+24,'#fff',4);line(xs[3]+9,y+24,xs[3]+17,y+34,'#fff',4);line(xs[3]+34,y+14,xs[3]+42,y+24,'#fff',4);line(xs[3]+42,y+24,xs[3]+34,y+34,'#fff',4);
 // Folder.
 rect(xs[4],y,51,49,'#e5ebf4',12);rect(xs[4]+7,y+13,22,9,'#69aafd',3);rect(xs[4]+7,y+20,37,20,'#69aafd',4);line(xs[4]+11,y+24,xs[4]+39,y+24,'#a7d7ff',2);
 circle(xs[0]+25,795,2.5,'#eff6ff');circle(xs[1]+25,795,2.5,'#eff6ff');
}
function windowFrame({x,y,w,h},title,active,chrome){
 ctx.save();ctx.shadowColor='rgba(0,0,0,.56)';ctx.shadowBlur=25;ctx.shadowOffsetY=10;rect(x,y,w,h,C.surface,20,'#6b7682');ctx.restore();
 ctx.save();ctx.beginPath();ctx.roundRect(x+1,y+1,w-2,h-2,19);ctx.clip();
 rect(x,y,w,53,active?'#343941':'#2a3037');
 for(let i=0;i<3;i++)circle(x+27+i*28,y+27,9,active?['#ff625a','#ffc44f','#59cf78'][i]:['#b96c65','#bc995c','#629b74'][i]);
 label(title,x+w/2,y+27,32,active?C.text:C.muted,700,'center');
 if(chrome){rect(x,y+53,w,53,C.bg);rect(x+130,y+61,w-260,38,C.pane,19,C.line);label('vhouse.org/mcp',x+w/2,y+80,29,C.muted,600,'center')}
}
function browserApp(t,active){
 const {x,y,w,h}=browserWin;windowFrame(browserWin,'V-House',active,true);
 rect(x,y+106,145,h-106,C.surface);
 iconImage(brand,x+37,y+133,67);
 // A recognizable V-House rail, not a dense miniature copy of the web page.
 rect(x+14,y+250,117,77,'#30393a',11);iconImage(protocol,x+47,y+265,48);
 rect(x+38,y+364,69,5,'#3b424b',3);rect(x+38,y+392,50,5,'#3b424b',3);rect(x+38,y+466,68,5,'#3b424b',3);
 rect(x+145,y+106,w-145,h-106,C.bg);
 const left=x+177;
 iconImage(protocol,left,y+125,57);label('V-House MCP',left+72,y+154,62,C.text,780);
 label('One prompt to get started',left,y+222,40,C.muted,650);
 const cardX=left,cardY=y+267,cardW=w-210;
 rect(cardX,cardY,cardW,312,C.surface,17,'#657a32');
 rect(cardX+24,cardY+24,cardW-48,133,C.bg,12,C.line);
 label('Connect me to V-House…',cardX+48,cardY+91,46,C.text,600);
 rect(cardX+24,cardY+190,206,81,C.pane,12,C.line);label('English',cardX+51,cardY+231,35,C.text,650);
 const copied=t>=.75,buttonX=cardX+cardW-430;
 rect(buttonX,cardY+181,406,100,copied?'#bce450':C.lime,13);
 if(copied)check(buttonX+42,cardY+231,'#17200c',1.5);else copyIcon(buttonX+24,cardY+207,'#17200c',1.45);
 label(copied?'Copied':'Copy prompt',buttonX+78,cardY+232,45,'#17200c',800);
 ctx.restore();
}
function agentApp(t,active){
 const {x,y,w,h}=agentWin;windowFrame(agentWin,'Terminal · Claude Code example',active,false);
 rect(x,y+53,w,h-53,'#141517');
 const left=x+49,right=x+w-39;
 // Original terminal-like interface based on public CLI conventions, not a copied screenshot.
 mono('❯ claude',left,y+120,54,orange);mono('~/my-project',left,y+177,34,C.muted);
 line(left,y+223,right,y+223,'#3d3735',2);
 if(t<2.62){
  label('Ask Claude',left,y+270,44,C.text,700);
  rect(left,y+313,right-left,244,'#202124',14,'#685148');
  mono('❯',left+26,y+374,53,orange);
  if(t>=2.02){label('Connect me to V-House…',left+91,y+374,43,C.text,600);line(left+91,y+422,left+397,y+422,'#928985',4)}
  else label('Type a prompt…',left+91,y+374,43,C.muted,550);
  rect(right-265,y+452,237,85,t>=2.02?orange:'#41444a',12);label('↵ Send',right-147,y+495,44,t>=2.02?'#231814':C.muted,800,'center');
 }else{
  rect(left,y+254,right-left,101,'#292a2e',13);mono('❯',left+24,y+304,47,orange);label('Connect me to V-House…',left+78,y+304,43,C.text,650);
  if(t<3.57){
   label('MCP: vhouse',left,y+406,37,C.muted,650);
   // Distinct illustrative browser consent sheet, with its own traffic lights.
   const ax=x+265,ay=y+440,aw=w-306,ah=186;
   ctx.save();ctx.shadowColor='rgba(0,0,0,.42)';ctx.shadowBlur=16;rect(ax,ay,aw,ah,'#25272c',15,'#6b737d');ctx.restore();
   rect(ax,ay,aw,44,'#363a43',7);for(let i=0;i<3;i++)circle(ax+23+i*22,ay+22,7,['#ff625a','#ffc44f','#59cf78'][i]);label('V-House authorization',ax+aw/2,ay+22,27,C.text,650,'center');
   label('Authorize V-House',ax+26,ay+93,42,C.text,750);
   rect(ax+aw-235,ay+112,210,59,C.lime,9);label('Approve',ax+aw-130,ay+142,40,'#17200c',800,'center');
  }else{
   rect(left,y+398,right-left,210,'#1c2920',15,'#65783c');check(left+57,y+458,C.lime,2.1);
   label('Connected',left+109,y+458,70,C.lime,800);
   label('V-House MCP',left+36,y+528,41,C.text,700);
   label('Illustrative · approval complete',left+36,y+580,31,C.muted,550);
  }
 }
 ctx.restore();
}
const points=[[0,706,692],[.22,795,648],[.66,948,604],[.82,948,604],[1.25,935,76],[1.44,935,76],[1.90,734,421],[2.04,734,421],[2.49,1064,544],[2.70,1064,544],[3.37,1096,629],[3.61,1096,629],[4.16,927,706],[4.8,927,706]];
function pointer(t){
 let k=points.findIndex(p=>p[0]>t);if(k<1)k=points.length-1;const a=points[k-1],b=points[k];let v=Math.max(0,Math.min(1,(t-a[0])/(b[0]-a[0])));v=v*v*(3-2*v);
 const x=a[1]+(b[1]-a[1])*v,y=a[2]+(b[2]-a[2])*v;
 for(const click of [.75,1.35,2.02,2.62,3.57]){const d=t-click;if(d>=0&&d<.25){ctx.strokeStyle='rgba(213,250,98,'+(1-d/.25)*.85+')';ctx.lineWidth=4;ctx.beginPath();ctx.arc(x,y,13+32*d/.25,0,Math.PI*2);ctx.stroke()}}
 ctx.save();ctx.translate(x,y);ctx.scale(1.55,1.55);ctx.shadowColor='rgba(0,0,0,.75)';ctx.shadowBlur=6;ctx.fillStyle='#ffffff';ctx.strokeStyle='#101216';ctx.lineWidth=2.8;ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(5,38);ctx.lineTo(15,27);ctx.lineTo(25,43);ctx.lineTo(32,39);ctx.lineTo(21,24);ctx.lineTo(38,22);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
}
function desktopMenu(t){
 rect(0,0,TW,40,'#303641');label(t<1.35?'Browser':'Terminal',25,20,22,C.text,750);
 const menus=['File','Edit','View','Window','Help'];const xs=[132,193,254,322,427];menus.forEach((n,i)=>label(n,xs[i],20,18,C.muted,500));
 ctx.strokeStyle=C.text;ctx.lineWidth=2.5;ctx.lineCap='round';ctx.beginPath();ctx.arc(1044,25,13,Math.PI*1.23,Math.PI*1.77);ctx.stroke();ctx.beginPath();ctx.arc(1044,25,8,Math.PI*1.23,Math.PI*1.77);ctx.stroke();circle(1044,25,2,C.text);
 ctx.beginPath();ctx.roundRect(1083,11,32,16,4);ctx.stroke();rect(1086,14,25,10,C.text,2);rect(1116,16,3,6,C.text,1);label('12:45',1255,20,19,C.text,600,'right');
 // Centered physical display notch: rectangular top, smoothly rounded lower corners.
 ctx.fillStyle='#08090b';ctx.beginPath();ctx.moveTo(559,0);ctx.lineTo(721,0);ctx.lineTo(721,28);ctx.quadraticCurveTo(721,41,708,41);ctx.lineTo(572,41);ctx.quadraticCurveTo(559,41,559,28);ctx.closePath();ctx.fill();circle(640,16,3,'#1f2530');
}
window.renderWalkthrough=t=>{
 ctx.setTransform(1,0,0,1,0,0);desktop();
 if(t<1.35){agentApp(0,false);browserApp(t,true)}else{browserApp(t,false);agentApp(t,true)}
 desktopMenu(t);pointer(t);tex.needsUpdate=true;renderer.render(scene,camera);return renderer.domElement.toDataURL('image/png').split(',')[1];
};
window.walkthroughReady=true;
window.renderWalkthrough(0);
