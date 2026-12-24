// Nuanceurs GLSL du studio : éclairage par panneaux lumineux, matières physiques, mur de verre cannelé.
export const COMMON = `
precision highp float; precision highp int;
uniform mat4 uVP; uniform vec3 uEye; uniform vec2 uRes; uniform float uTime, uDark; uniform vec3 uTint[3];
uniform vec3 uPanel[5]; uniform vec3 uPanelU[5]; uniform vec3 uPanelV[5]; uniform vec3 uPanelC[5];
vec3 lin(vec3 c){ return c*(c*(c*.305306011+.682171111)+.012522878); }
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y); }
vec3 tone(vec3 c){ c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }
// Reflet d'un panneau rectangulaire : le rayon coupe son plan, le bord s'adoucit avec la rugosité et la distance.
vec3 panels(vec3 p,vec3 r,float rough){
  vec3 c=vec3(0);
  for(int i=0;i<5;i++){
    vec3 n=normalize(cross(uPanelU[i],uPanelV[i])); float d=dot(r,n); if(abs(d)<1e-4) continue; float t=dot(uPanel[i]-p,n)/d; if(t<=0.) continue;
    vec3 q=p+r*t-uPanel[i]; float lu=length(uPanelU[i]), lv=length(uPanelV[i]); float s=.03+rough*rough*t*1.9; vec2 a=abs(vec2(dot(q,uPanelU[i])/lu,dot(q,uPanelV[i])/lv)), h=vec2(lu,lv);
    vec2 k=1.-smoothstep(h-s,h+s,a); float fill=min(1.,h.x/(s+.001)*.9+.1)*min(1.,h.y/(s+.001)*.9+.1); c+=uPanelC[i]*k.x*k.y*mix(1.,fill,rough);
  }
  return c;
}
vec3 diffusePanels(vec3 p,vec3 n){ vec3 c=vec3(0); for(int i=0;i<5;i++){ vec3 v=uPanel[i]-p; float d2=dot(v,v); vec3 l=v/sqrt(d2); float area=length(uPanelU[i])*length(uPanelV[i])*4.; float w=max(dot(n,l)*.8+.2,0.); c+=uPanelC[i]*area*w*w/(d2*3.3+area); } return c; }
// Fond du studio, teinté par la lumière du mois.
vec3 room(vec3 r,float rough){ vec3 a=mix(uTint[0]*.5,uTint[1]*.55,smoothstep(-.5,.9,r.y)*.7+.1); float back=smoothstep(.1,-.8,r.z); float rib=mix(.5+.5*sin(r.x*34.),.5,clamp(rough*2.4,0.,1.)); return a+back*mix(uTint[1],uTint[2],rib*.35)*rib*.9; }`;

export const FULL_VS = `out vec2 vQ; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); vQ=p*2.-1.; gl_Position=vec4(vQ,.99999,1.); }`;

// Mur : douze lames de verre devant une soie de lumière. À l'ouverture, chacune a la couleur de son mois.
export const WALL_FS = `${COMMON}
in vec2 vQ; out vec4 o;
uniform float uEdges[13], uTops[12], uHot[12]; uniform vec3 uPal[36]; uniform float uMerge, uBase, uPx, uAspect, uFront; uniform vec3 uBack; uniform vec4 uText; uniform vec4 uHalo; uniform float uLevel;
float height(vec2 p,float t){
  p+=vec2(.42*sin(p.y*1.35+t*.23),.36*sin(p.x*1.1-t*.17)); p+=vec2(.23*sin(p.y*2.6-t*.19+1.7),.2*sin(p.x*2.3+t*.21+.6)); p+=.11*sin(p.yx*4.7+t*.13+vec2(0.,2.));
  return sin(p.x*1.5+p.y*1.05)*.62+sin(p.x*2.7-p.y*1.9+1.)*.27+sin(p.y*3.3+p.x*.6)*.13;
}
vec3 silk(vec2 p,float t,vec3 a,vec3 b,vec3 c){
  float e=.014, h=height(p,t); vec2 g=vec2(height(p+vec2(e,0.),t)-h,height(p+vec2(0.,e),t)-h)/e; vec3 n=normalize(vec3(-g*.50,1.));
  float key=smoothstep(.12,.98,dot(n,normalize(vec3(-.55,.62,.56)))), rim=pow(max(dot(reflect(vec3(0.,0.,-1.),n),normalize(vec3(.62,.28,.73))),0.),18.), strip=smoothstep(.05,.0,abs(n.y*.82+n.x*.34-.30)-.02);
  return mix(a,b,key*.95)+c*(rim*.42+strip*.16*key)+b*.10*(h*.5+.5);
}
void main(){
  vec2 uv=vQ*.5+.5; int k=0; for(int i=1;i<12;i++) if(uv.x>=uEdges[i]) k=i;
  float a0=uEdges[k], w=uEdges[k+1]-a0, u=(uv.x-a0)/w, n=u*2.-1., open=1.-uMerge, wp=w*uRes.x;
  vec3 A=mix(lin(uPal[k*3]),uTint[0],uMerge), B=mix(lin(uPal[k*3+1]),uTint[1],uMerge), C=mix(lin(uPal[k*3+2]),uTint[2],uMerge);
  // Chaque lame se comporte en lentille cylindrique : elle comprime ce qui est derrière et sépare un peu les couleurs.
  float bend=n*(.55+.45*n*n); vec2 s=vec2((a0+w*.5)*uAspect*1.65,uv.y*1.65+.4); float amp=w*uAspect*1.65; vec3 c;
  c.r=silk(s+vec2(bend*amp*1.02,0.),uTime,A,B,C).r; c.g=silk(s+vec2(bend*amp*1.10,0.),uTime,A,B,C).g; c.b=silk(s+vec2(bend*amp*1.18,0.),uTime,A,B,C).b;
  float edge=1.-abs(n); c*=.52+.48*smoothstep(0.,.5,edge); c+=C*(.16*smoothstep(.10,.0,abs(n+.62))+.05*smoothstep(.05,.0,abs(n-.74)))*(.35+.65*uv.y);
  c*=1.+uHot[k]*.55;
  // Le front de lumière passe d'une lame à l'autre.
  float f=(a0+w*.5)-uFront; c*=1.+1.1*exp(-f*f*90.);
  // À l'ouverture, chaque lame garde sa propre lumière, plus vive vers le haut.
  float col=clamp((uv.y-uBase)/max(uTops[k]-uBase,.01),0.,1.); c+=open*edge*(B*(.22+.75*col*col)+C*.30*pow(col,5.));
  c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,.86)*uLevel;
  if(open>.001){
    float gap=2.*uPx*open, top=mix(uTops[k],1.04,uMerge), base=uBase*open, x=u*wp, e=min(x,wp-x)-gap, h=(uv.y-base)*uRes.y, t=(top-uv.y)*uRes.y, rad=min(5.*uPx,wp*.2)*open;
    vec2 q=vec2(rad-e,rad-min(h,t)); float d=(q.x>0.&&q.y>0.)?rad-length(q):min(e,min(h,t));
    c*=mix(1.,.42+.58*smoothstep(0.,.75,(uv.y-base)/max(top-base,.01)),open); c+=C*open*.5*smoothstep(1.6*uPx,0.,abs(t-1.2*uPx)); c=mix(uBack,c,mix(clamp(d+.5,0.,1.),1.,smoothstep(.97,1.,uMerge)));
  }
  // Zone de texte tenue sombre, ombre douce derrière l'objet.
  float dim=uText.w*(uText.z>1.5?smoothstep(1.,.30,length(uv/uText.xy)):smoothstep(uText.y,uText.x,1.-uv.y)); c*=mix(vec3(1.),vec3(.045,.05,.055),dim);
  if(uHalo.w>0.){ vec2 q=(uv-uHalo.xy)*vec2(uAspect,1.)/uHalo.z; c*=1.-uHalo.w*exp(-dot(q*vec2(1.7,.82),q*vec2(1.7,.82))*1.5); }
  vec2 v=uv-.5; c*=1.-uMerge*.55*smoothstep(.25,.95,length(v*vec2(1.15,1.)));
  o=vec4(tone(c),1.);
}`;

export const SOLID_VS = `${COMMON}
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC; uniform mat4 uM; out vec3 vP; out vec3 vN; out vec4 vC; out vec3 vO; out vec3 vON;
void main(){ vec4 w=uM*vec4(aP,1.); vP=w.xyz; vN=mat3(uM)*aN; vC=aC; vO=aP; vON=aN; gl_Position=uVP*w; }`;
export const SOLID_FS = `${COMMON}
in vec3 vP; in vec3 vN; in vec4 vC; in vec3 vO; in vec3 vON; out vec4 o; uniform mat4 uM; uniform vec3 uColor; uniform float uGlow;
void main(){
  vec3 N=normalize(vN), V=normalize(uEye-vP); float m=vC.a; vec3 base=lin(vC.rgb), col;
  if(m<.5){ // titane brossé
    float br=(vnoise(vec2(vO.z*260.,(vO.y+vO.x)*2.5))-.5)*.05*(1.-smoothstep(.25,.8,fwidth(vO.z*260.))); N=normalize(N+mat3(uM)*vec3(0.,0.,br)); vec3 R=reflect(-V,N); float f=pow(1.-max(dot(N,V),0.),5.); vec3 F=base*.86+(1.-base)*f;
    float ant=abs(vON.x)>.6||abs(vON.y)>.6?smoothstep(.012,.007,min(abs(abs(vO.y)-1.72),abs(vON.y)>.6?abs(abs(vO.x)-.62):9.)):0.;
    col=(panels(vP,R,.34)*.62+panels(vP,R,.6)*.38+room(R,.4)*.55)*F; col=mix(col,base*diffusePanels(vP,N)*.12,ant*.75);
  } else if(m<1.5||(m>2.5&&m<3.5)){ // verre noir, lentilles
    vec3 R=reflect(-V,N); float f=.04+.96*pow(1.-max(dot(N,V),0.),5.); col=(panels(vP,R,.05)+room(R,.1)*.6)*f+base*.4; if(m>2.) col+=vec3(.012,.022,.05)*(1.+3.*pow(max(dot(N,V),0.),8.));
  } else if(m<2.5){ // dos dépoli
    vec3 R=reflect(-V,N); float f=.04+.5*pow(1.-max(dot(N,V),0.),5.); col=base*(diffusePanels(vP,N)*.42+room(N,1.)*.35)+(panels(vP,R,.58)+room(R,.7)*.5)*f*1.1;
  } else { // céramique satinée
    vec3 b=lin(uColor), R=reflect(-V,N); float f=.045+.6*pow(1.-max(dot(N,V),0.),5.), top=smoothstep(.93,.998,vON.z);
    col=b*mix(.42,1.,smoothstep(0.,.12,vO.z))*(diffusePanels(vP,N)*.8+room(N,1.)*.5)+(panels(vP,R,.42)+room(R,.5)*.5)*f; col+=b*uGlow*(.32+.3*top);
  }
  o=vec4(tone(col*mix(1.,.55,uDark)),1.);
}`;

// Écran : image, volet à douze bandes entre deux écrans, ombres des blocs détachés, reflet du verre.
export const SCREEN_VS = `${COMMON}
layout(location=0) in vec2 aP; uniform mat4 uM; uniform vec4 uRect; uniform float uZ; out vec2 vU; out vec3 vP; out vec3 vN; out vec2 vL;
void main(){ vec2 c=mix(uRect.xy,uRect.zw,aP*.5+.5); vU=vec2(c.x/600.,c.y/1300.); vL=c; vec4 w=uM*vec4((vU.x-.5)*2.,(.5-vU.y)*4.333,uZ,1.); vP=w.xyz; vN=normalize(mat3(uM)*vec3(0.,0.,1.)); gl_Position=uVP*w; }`;
export const SCREEN_FS = `${COMMON}
in vec2 vU; in vec3 vP; in vec3 vN; in vec2 vL; out vec4 o; uniform sampler2D uA, uB; uniform float uMix, uLit, uCard, uRound, uFade; uniform vec4 uRect; uniform vec4 uCuts[10]; uniform float uLift[10]; uniform float uCorner[10];
float box(vec2 p,vec4 r,float k){ vec2 c=(r.xy+r.zw)*.5,h=(r.zw-r.xy)*.5-k; vec2 q=abs(p-c)-h; return length(max(q,0.))+min(max(q.x,q.y),0.)-k; }
void main(){
  float d=box(vL,uRect,uRound), aa=fwidth(d), alpha=clamp(.5-d/max(aa,.0001),0.,1.); if(alpha<=0.) discard;
  float strip=floor(vU.x*12.), t=smoothstep(0.,1.,clamp(uMix*1.9-strip*.075,0.,1.)); vec3 a=texture(uA,vU,-.4).rgb, b=texture(uB,vU,-.4).rgb; float cut=step(1.-t,fract(vU.x*12.)); vec3 c=mix(a,b,uMix<=0.?0.:uMix>=1.?1.:cut);
  if(uCard<.5) for(int i=0;i<10;i++) if(uLift[i]>.001){ // sous un bloc détaché : creux clair et ombre portée
    float l=uLift[i], q=box(vL,uCuts[i],uCorner[i]); c=mix(c,vec3(.90,.905,.92)*mix(1.,.93,l),clamp(.5-q/aa,0.,1.)*smoothstep(0.,.25,l)); float s=8.+70.*l, z=box(vL-vec2(10.,34.)*l,uCuts[i],uCorner[i]+s*.4); c*=1.-.24*smoothstep(s,-s,z)*smoothstep(0.,.2,l); }
  c=mix(vec3(.012),c,uLit); if(uCard>.5) c+=.05*smoothstep(2.6,.0,abs(d+1.6));
  vec3 V=normalize(uEye-vP), R=reflect(-V,vN); float f=.03+.97*pow(1.-max(dot(vN,V),0.),5.); vec3 g=(panels(vP,R,.05)*.55+room(R,.1)*.35)*f; if(uCard>.5) g*=.35;
  o=vec4(c+g*(1.-c*.7),alpha*uFade);
}`;

// Envoi entre appareils : fil de lumière très fin, tête brillante.
export const THREAD_VS = `${COMMON}
uniform vec3 uFrom, uTo; uniform float uRise, uHead, uPx; out float vA;
void main(){ float u=float(gl_VertexID)/399., t=u; vec3 m=(uFrom+uTo)*.5+vec3(0.,uRise,0.); vec3 p=mix(mix(uFrom,m,t),mix(m,uTo,t),t); float d=uHead-t; vA=.10+(d>0.?exp(-d*7.):exp(d*90.))*.9; gl_Position=uVP*vec4(p,1.); gl_PointSize=(1.6+5.*exp(-d*d*900.))*uPx; }`;
export const THREAD_FS = `precision highp float; in float vA; out vec4 o; uniform float uFade; uniform vec3 uColor; void main(){ float d=length(gl_PointCoord-.5); o=vec4(uColor,vA*uFade*smoothstep(.5,.1,d)); }`;

export const FINAL_FS = `
precision highp float; in vec2 vQ; out vec4 o; uniform sampler2D uScene; uniform vec2 uRes; uniform float uTime, uBloom;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){ vec2 uv=vQ*.5+.5; vec3 c=textureLod(uScene,uv,0.).rgb; vec3 b=textureLod(uScene,uv,4.).rgb*.5+textureLod(uScene,uv,6.).rgb*.5; c+=b*b*uBloom*(1.-c); c+=(hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)/170.; o=vec4(c,1.); }`;
