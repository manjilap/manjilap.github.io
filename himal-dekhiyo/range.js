// The drawing. Silver strokes on indigo paper: every stroke runs downhill along the measured slope, and is as thick as the light on it.
// Haze is not laid over the picture. It takes the strokes away, evenly, until at the limit of sight (2% of contrast) none are left.
const VS = `#version 300 es
void main(){ gl_Position=vec4(vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.),0.,1.); }`;
const FS = (ray, limit) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D T,G,M,Y; uniform vec2 res; uniform float dpr,face,ppd,low,beta,H,cloud,hour,doy,eye,seed; uniform vec4 V,grid; uniform ivec2 size; uniform int wall; out vec4 O;
uint pcg(uint v){ v=v*747796405u+2891336453u; v=((v>>((v>>28u)+4u))^v)*277803737u; return (v>>22u)^v; }
float hash(vec2 p){ ivec2 i=ivec2(floor(p)); return float(pcg(uint(i.x+40000)+pcg(uint(i.y+40000))))/4294967295.; }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=mat2(.8,.6,-.6,.8)*p*2.03+17.1; a*=.5; } return s; }
vec3 L(vec3 c){ return pow(c,vec3(2.2)); }
float path(float d,float dh,float h){ float x=dh/h; return abs(x)<.01?d:d*(1.-exp(-x))/x; }
vec2 tx(vec2 a){ return vec2((a.x-V.x)/V.w,(V.z-a.y)/V.w); }
ivec2 at(ivec2 t){ int w=size.x/2; return t.x<w?ivec2(t.x+1,t.y):ivec2(t.x-w+1,t.y+size.y); }
vec2 dh(ivec2 t){ if(t.y<0) return vec2(0.); t=clamp(t,ivec2(0),size-1); vec3 A=texelFetch(T,at(t),0).rgb*255.; return vec2((A.r*256.+A.g)/400.,A.b*35.); }
vec3 nrm(vec2 a){ vec2 t=clamp(tx(a),vec2(0.),vec2(size)-.5); float w=float(size.x/2); if(t.x>=w) t+=vec2(-w,float(size.y)); vec2 m=(texture(G,(t+vec2(1.,0.))/vec2(w+2.,2.*float(size.y))).rg*255.-127.5)/127.; return vec3(m,sqrt(max(.02,1.-dot(m,m)))); }
vec3 sunAt(float h,float d){ float dec=radians(23.44)*sin((d+59.-81.)/365.25*6.28318),la=radians(27.68),ha=(h-12.1)*radians(15.); return vec3(-cos(dec)*sin(ha),cos(la)*sin(dec)-sin(la)*cos(dec)*cos(ha),max(.03,sin(la)*sin(dec)+cos(la)*cos(dec)*cos(ha))); }
// follow the slope both ways and average the grain met on the way: neighbours on one fall line share it, so the grain becomes strokes
float stroke(vec2 a,float d0,float cell){ float s=hash(a/cell),n=1.; for(int k=0;k<2;k++){ vec2 p=a; for(int i=0;i<13;i++){ vec3 m=nrm(p); float z=radians(p.x); vec2 f=vec2((m.x*cos(z)-m.y*sin(z))*m.z,-(m.x*m.x+m.y*m.y)-.03); p+=normalize(f)*cell*.95*(k==0?1.:-1.); float d=dh(ivec2(floor(tx(p)))).x; if(d<=0.||abs(d-d0)>d0*.09+.25) break; s+=hash(p/cell); n+=1.; } } float z=(s/n-.5)/.2887*sqrt(n); return .5+.5*tanh(.85*z); }
vec3 ground(vec2 a,float d,float h,vec3 sun,float warm,vec3 air,float v,float cell){
  vec3 n=nrm(a); float lit=max(0.,dot(n,sun)), far=smoothstep(24.,34.,d), snow=smoothstep(-350.,350.,h-5000.-700.*(noise(a*vec2(5.,13.))-.5))*smoothstep(.28,.5,n.z);
  float back=max(0.,dot(normalize(vec3(n.xy,.001)),normalize(vec3(sun.xy,.001))));
  float lo=.86*max(.2,sun.z), rel=clamp((lit-lo)/(1.02-lo)+.42,0.,1.); float tone=mix(.03+.40*rel*rel*smoothstep(.5,6.,d),mix(.10+.40*rel,.06+.98*smoothstep(.22,1.,rel),snow),far); tone=mix(tone,.10+.95*back*smoothstep(.1,.7,1.-n.z)+.25*lit,warm*far*.8);
  vec3 base=mix(mix(vec3(.028,.062,.085),vec3(.047,.105,.125),smoothstep(3.,20.,d)),mix(vec3(.075,.125,.225),vec3(.21,.32,.52),snow),far);
  vec3 ink=mix(mix(vec3(.15,.27,.30),vec3(.32,.51,.52),smoothstep(3.,20.,d)),mix(vec3(.52,.60,.70),vec3(.965,.965,.94),snow),far); ink=mix(ink,vec3(1.,.66,.34),warm*(.25+.70*far)); base=mix(base,base*vec3(1.35,.85,.85),warm*far);
  float w=.13, s=stroke(a,d,cell*mix(1.25,.9,far)), k=smoothstep(1.-tone-w,1.-tone+w,s);
  vec3 c=mix(L(base),L(ink),k*mix(.72,.96,far)); return mix(air,c,v);
}
void main(){
  vec2 p=gl_FragCoord.xy; float b=beta,Hh=H,cl=cloud,hr=hour,dy=doy,sd=seed; vec2 a; float per=ppd*dpr; bool none=false;
  if(wall==1){ // grid = left, column width, row height, row gap (device pixels)
    float col=floor((p.x-grid.x)/grid.y), yy=res.y-p.y, row=floor(yy/(grid.z+grid.w)), iny=yy-row*(grid.z+grid.w); if(col<0.||col>365.||iny>grid.z){ O=vec4(0.); return; }
    vec4 q=texelFetch(Y,ivec2(int(col),int(row)),0); none=q.x<0.; b=q.x; Hh=max(q.y,.05); cl=q.z; hr=q.w; dy=col-59.; sd=row*7.+3.; a=vec2(face+(p.x-grid.x)/per,low+(grid.z-iny)/per); if(none){ O=vec4(vec3(.045,.066,.115)*(1.+.25*(noise(p*.02)-.5)),1.); return; } hr=11.5;
  } else { a=vec2(face+(p.x-res.x*.5)/per,low+p.y/per); b*=exp(-4.6*texture(M,vec2(p.x/res.x,p.y/res.y)).a); }
  vec3 sun=sunAt(hr,dy); float warm=1.-smoothstep(.10,.50,sun.z), el=a.y, dust=1.-exp(-b*1.15), sinE=max(sin(radians(max(el,.2))),.004), veil=1.-exp(-b*Hh*.9/max(sinE,.03)*.35);
  // indigo sheet; dust stains it
  vec3 blue=mix(L(vec3(.15,.27,.53)),L(vec3(.045,.085,.225)),smoothstep(1.5,9.5,el)); blue=mix(blue,L(vec3(.44,.27,.33)),warm*.75*exp(-max(el,0.)*.24)); vec3 stain=mix(L(vec3(.25,.30,.39)),L(vec3(.40,.285,.155)),dust); vec3 air=mix(blue,stain,1.-pow(1.-veil*mix(.45,1.,dust),1.+1.6*dust));
  float cell=(wall==1?1.05:1.5)*max(1.,dpr*.9)/per;
  vec3 sky=air;
  // cloud: its amount is the model's, its shape is drawn, in contour lines
  float n=fbm(vec2(a.x*.17+sd*3.7,el*.62+sd*1.3)), cov=smoothstep(.03,.97,cl), th=mix(.80,.17,cov), c0=wall==1?step(.5,cl):smoothstep(th,th+.012,n)*step(.08,cl), haze=exp(-b*1.4);
  float iso=(n-th)*mix(30.,17.,cov), fw=fwidth(iso)+1e-4, ln=0.; for(int k=0;k<3;k++) ln=max(ln,(1.-smoothstep(.2,1.5,abs(iso-.12-.5*float(k)*(1.+.35*float(k)))/fw))*(1.-.28*float(k))); vec3 cc=mix(air,L(vec3(.60,.66,.76)),(.10+.20*smoothstep(0.,.35,n-th))*haze); cc=mix(cc,L(vec3(.86,.88,.90)),ln*.62*haze); cc=mix(cc,cc*vec3(1.25,.9,.8),warm*.6);
  if(wall==1){ cc=mix(L(vec3(.40,.45,.54)),air,.25); air=mix(air,L(vec3(.40,.275,.145)),dust*.75); sky=air; } sky=mix(sky,cc,c0); float over=c0*step(.03,cl);
  // the ground, with clean cut edges between one ridge and the next
  vec2 q=tx(a)-.5; ivec2 ib=ivec2(floor(q)); vec2 f=fract(q); vec2 s[4]; float w[4]; float dm=1e5; for(int k=0;k<4;k++){ ivec2 o=ivec2(k&1,k>>1); s[k]=dh(ib+o); w[k]=(o.x==1?f.x:1.-f.x)*(o.y==1?f.y:1.-f.y); if(s[k].x>0.) dm=min(dm,s[k].x); }
  vec3 col=sky; float line=0.; 
  if(dm<1e4){ float nw=0.,fw2=0.; vec2 nv=vec2(0.),fv=vec2(0.); float fd=0.; for(int k=0;k<4;k++){ if(s[k].x>0.&&s[k].x<dm*1.07+.15){ nw+=w[k]; nv+=s[k]*w[k]; } else if(s[k].x>0.){ fd+=w[k]; fv+=s[k]*w[k]; } }
    float px=per*V.w, e=clamp((nw-.5)*max(px,1.)/1.1+.5,0.,1.); bool edge=nw<.999; vec2 F=e>.0?nv/max(nw,1e-4):vec2(0.);
    vec3 back=sky; if(e<1.&&fd>.001){ vec2 g=fv/fd; float dz=(g.y-eye)/1000., v=max(0.,1.-(b*path(g.x,dz,Hh)+${ray}*path(g.x,dz,8.))/${limit}); if(wall==1) v=pow(v,.6); back=ground(a,g.x,g.y,sun,warm,air,v,cell); if(g.x>28.) back=mix(back,sky,over*step(.5,cl)+over*(1.-step(.5,cl))*.35); }
    vec3 near=back; if(e>0.){ float dz=(F.y-eye)/1000., v=max(0.,1.-(b*path(F.x,dz,Hh)+${ray}*path(F.x,dz,8.))/${limit}), fr=smoothstep(24.,34.,F.x); if(wall==1) v=pow(v,.6); near=ground(a,F.x,F.y,sun,warm,air,v,cell);
      if(edge){ float t=(nw-.5)*max(px,1.)/max(dpr,1.); vec3 lc=mix(L(vec3(.50,.68,.64)),L(vec3(1.,1.,.97)),fr); lc=mix(lc,L(vec3(1.,.74,.45)),warm*(.4+.5*fr)); near=mix(near,lc,(1.-smoothstep(.5,1.5,t))*v*mix(.55,.95,fr)); }
      if(F.x>28.) near=mix(near,sky,over*step(.5,cl)+over*(1.-step(.5,cl))*.35); }
    col=mix(back,near,e); }
  // the sheet itself: long pale fibres and an uneven dye
  vec2 u=(wall==1?p:p+vec2(face*per,0.))/max(dpr,1.); float dye=fbm(u*vec2(.004,.006)+9.)-.47; col*=1.+.34*dye; float fib=0.; for(int k=0;k<3;k++){ float z=26.+float(k)*21.; vec2 g=floor(u/z), r=fract(u/z)-.5; float h1=hash(g+float(k)*91.), h2=hash(g+float(k)*33.+7.), an=(h1-.5)*2.2; mat2 R=mat2(cos(an),-sin(an),sin(an),cos(an)); r=R*(r-(vec2(h2,hash(g+5.+float(k)))-.5)*.34); r.y+=r.x*r.x*(h2-.5)*2.6; fib+=smoothstep(1.,.2,abs(r.y)*z/.42)*smoothstep(.34,.10,abs(r.x))*step(.45,h2); }
  col+=(L(vec3(.60,.62,.62))-col)*fib*.055; col*=1.+.10*(hash(floor(p/max(1.,dpr*.75)))-.5);
  if(wall==0) col=mix(col,L(vec3(.022,.040,.070)),smoothstep(.55,-.35,el));
  O=vec4(pow(clamp(col,0.,1.),vec3(1./2.2)),1.);
}`;
let plate; const load = async () => { const b = await (await fetch('view.png')).blob(), o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }, im = await createImageBitmap(b, o), h = im.height / 2; return [await createImageBitmap(im, 0, 0, im.width, h, o), await createImageBitmap(im, 0, h, im.width, h, o)]; };
export async function range(cv, D) {
  const gl = cv.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true }); if (!gl) throw new Error('no WebGL2');
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; }, P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS(D.ray.toFixed(5), (-Math.log(D.see)).toFixed(4)))); gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(P)); gl.useProgram(P);
  const U = {}; for (let i = 0, n = gl.getProgramParameter(P, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(P, i); U[a.name] = [gl.getUniformLocation(P, a.name), a.type]; }
  const tex = (unit, filter) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); };
  const [a, b] = await (plate ||= load()); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  tex(0, gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, a); tex(1, gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, b);
  tex(2, gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); tex(3, gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(4));
  const set = o => { for (const k in o) { const u = U[k]; if (!u) continue; const v = o[k]; if (Array.isArray(v)) v.length === 2 ? gl.uniform2f(u[0], ...v) : gl.uniform4f(u[0], ...v); else u[1] === gl.FLOAT ? gl.uniform1f(u[0], v) : gl.uniform1i(u[0], v); } };
  const V = D.view; set({ T: 0, G: 1, M: 2, Y: 3, V: [V.A0, V.A1, V.E1, V.S], eye: D.eye }); gl.uniform2i(U.size[0], V.W, V.N);
  return { mask(c) { gl.activeTexture(gl.TEXTURE2); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); }, days(f, h) { gl.activeTexture(gl.TEXTURE3); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 366, h, 0, gl.RGBA, gl.FLOAT, f); }, draw(o) { gl.viewport(0, 0, cv.width, cv.height); set({ res: [cv.width, cv.height], ...o }); gl.drawArrays(gl.TRIANGLES, 0, 3); } };
}
