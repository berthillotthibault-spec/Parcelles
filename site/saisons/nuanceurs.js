// Nuanceurs GLSL du studio : éclairage par panneaux lumineux, matières physiques, mur de verre cannelé.
import {MM, PHONE} from './modeles.js';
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

// Soie de lumière derrière le verre : ce qu'elle prend de la couleur claire (r), son éclat (g), son relief (b), dans le repère du mur.
export const SILK_FS = `
precision highp float; in vec2 vQ; out vec4 o; uniform float uTime, uAspect; uniform vec4 uSoie;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float height(vec2 p,float t){
  p+=vec2(.42*sin(p.y*1.35+t*.23),.36*sin(p.x*1.1-t*.17)); p+=vec2(.23*sin(p.y*2.6-t*.19+1.7),.2*sin(p.x*2.3+t*.21+.6)); p+=.11*sin(p.yx*4.7+t*.13+vec2(0.,2.));
  return sin(p.x*1.5+p.y*1.05)*.62+sin(p.x*2.7-p.y*1.9+1.)*.27+sin(p.y*3.3+p.x*.6)*.13;
}
void main(){
  // Le drapé change d'échelle, d'orientation et de place à chaque étape.
  vec2 uv=vQ*.5+.5, p=vec2((uv.x*1.24-.12)*uAspect*1.65,uv.y*1.65+.4), mid=vec2(uAspect*.825,1.2); float t=uTime, cs=cos(uSoie.y), sn=sin(uSoie.y); p=(p-mid)*uSoie.x; p=vec2(cs*p.x-sn*p.y,sn*p.x+cs*p.y)+mid+uSoie.z;
  float e=.014, h=height(p,t); vec2 g=vec2(height(p+vec2(e,0.),t)-h,height(p+vec2(0.,e),t)-h)/e; vec3 n=normalize(vec3(-g*.50,1.));
  float key=smoothstep(.12,.98,dot(n,normalize(vec3(-.55,.62,.56)))), rim=pow(max(dot(reflect(vec3(0.,0.,-1.),n),normalize(vec3(.62,.28,.73))),0.),18.), strip=smoothstep(.05,.0,abs(n.y*.82+n.x*.34-.30)-.02);
  o=vec4(vec3(key,rim*.42+strip*.16*key,h*.5+.5)+(hash(gl_FragCoord.xy)-.5)/1023.,1.);
}`;

// Mur : douze lames de verre devant une soie de lumière. À l'ouverture, chacune a la couleur de son mois.
export const WALL_FS = `${COMMON}
in vec2 vQ; out vec4 o;
uniform float uEdges[13], uTops[12], uHot[12]; uniform vec3 uPal[36]; uniform float uMerge, uBase, uPx, uAspect, uFront; uniform vec3 uBack; uniform vec4 uText; uniform vec3 uCoin; uniform vec4 uHalo, uAstre, uAstreB; uniform vec2 uShine, uSilkAt; uniform vec3 uTide, uTintB[3]; uniform float uLevel; uniform sampler2D uSilk, uSilkB;
// L'astre du mois, vu à travers les cannelures : un disque aux bords fondus, plus chaud en bas, et sa lueur.
vec2 orb(float a,float y,vec4 s){ float d=length(vec2(a/1.65-s.x*uAspect,y-s.y))/max(s.z,.001); return vec2(smoothstep(1.14,.84,d)*mix(.62,1.,clamp((y-s.y)/max(s.z,.001)*.5+.5,0.,1.))*(1.08-.30*d*d),exp(-d*d*.36)+.35*exp(-d*.95)); }
// La soie est dessinée à part (SILK_FS), une fois par image, au lieu d'être recalculée trois fois par pixel ; ici on la lit.
vec3 silk(sampler2D from,vec2 p,vec3 a,vec3 b,vec3 c){ vec3 q=texture(from,min(vec2((p.x/(uAspect*1.65)+.12)/1.24,(p.y-.4)/1.65),.996)*uSilkAt).rgb; return mix(a,b,q.x*.95)+c*q.y+b*.10*q.z; }
// Un mois derrière le verre : son drapé, puis son astre, un peu décalés d'une couleur à l'autre comme dans une vraie lentille.
vec3 month(sampler2D from,float at,float spread,float y,vec3 a,vec3 b,vec3 c,vec4 sun,float shine){
  float high=y*1.65+.4, s=spread*1.5; vec3 q=vec3(silk(from,vec2(at-spread,high),a,b,c).r,silk(from,vec2(at,high),a,b,c).g,silk(from,vec2(at+spread,high),a,b,c).b)*shine;
  if(sun.w>.001){ vec2 q0=orb(at-s,y,sun), q1=orb(at,y,sun), q2=orb(at+s,y,sun); q+=(c*1.25*vec3(q0.x,q1.x,q2.x)+b*.9*vec3(q0.y,q1.y,q2.y))*sun.w; }
  return q;
}
void main(){
  vec2 uv=vQ*.5+.5; int k=0; for(int i=1;i<12;i++) if(uv.x>=uEdges[i]) k=i;
  float a0=uEdges[k], w=uEdges[k+1]-a0, u=(uv.x-a0)/w, n=u*2.-1., open=1.-uMerge, wp=w*uRes.x;
  vec3 A=mix(lin(uPal[k*3]),uTint[0],uMerge), B=mix(lin(uPal[k*3+1]),uTint[1],uMerge), C=mix(lin(uPal[k*3+2]),uTint[2],uMerge);
  // À l'ouverture, chaque lame est une lentille cylindrique ; une fois réunies, chacune porte quatre cannelures fines, comme un vrai verre strié.
  float fu=u*4., fn=fract(fu)*2.-1., fc=a0+w*(floor(fu)+.5)*.25, bar=n*(.55+.45*n*n), rib=fn*(.62+.38*fn*fn), k1=uAspect*1.65, amp=w*k1, m=smoothstep(.0,.9,uMerge);
  float at=mix((a0+w*.5)*k1+bar*amp*1.1,fc*k1+rib*amp*.62,m), spread=mix(bar*amp*.08,rib*amp*.045,m); vec3 c=vec3(0);
  // Changement de mois : le nouveau gagne cannelure après cannelure. Sous la crête, le verre disperse davantage.
  float gone=uTide.x-(uTide.y>0.?fc:1.-fc), won=uTide.z*smoothstep(0.,.13,gone), edgy=(gone-.055)/.05, crest=uTide.z*exp(-edgy*edgy); spread*=1.+2.2*crest; at+=rib*amp*.5*crest*m;
  if(won<.999) c+=month(uSilk,at,spread,uv.y,A,B,C,uAstre,uShine.x)*(1.-won);
  if(won>.001){ vec3 Z=mix(C,uTintB[2],uMerge); c+=month(uSilkB,at,spread,uv.y,mix(A,uTintB[0],uMerge),mix(B,uTintB[1],uMerge),Z,uAstreB,uShine.y)*won; C=mix(C,Z,won); B=mix(B,uTintB[1],won*uMerge); }
  c+=(B*.55+C*.20)*crest*(.3+.7*uv.y)*m;
  float edge=1.-abs(n), fine=1.-abs(fn); c*=mix(.52+.48*smoothstep(0.,.5,edge),.84+.16*smoothstep(0.,.42,fine),m);
  float glint=mix(.16*smoothstep(.10,.0,abs(n+.62))+.05*smoothstep(.05,.0,abs(n-.74)),.07*smoothstep(.22,.0,abs(fn+.62))+.03*smoothstep(.12,.0,abs(fn-.78)),m); c+=C*glint*(.35+.65*uv.y)*mix(1.,.35+dot(c,vec3(.8)),m);
  c*=1.+uHot[k]*.55;
  // Le front de lumière passe d'une lame à l'autre.
  float f=(a0+w*.5)-uFront; c*=1.+1.1*exp(-f*f*90.);
  // À l'ouverture, chaque lame garde sa propre lumière, plus vive vers le haut.
  float col=clamp((uv.y-uBase)/max(uTops[k]-uBase,.01),0.,1.); c+=open*edge*(B*(.22+.75*col*col)+C*.30*pow(col,5.));
  c=max(mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.02),0.)*uLevel;
  if(open>.001){
    float gap=2.*uPx*open, top=mix(uTops[k],1.04,uMerge), base=uBase*open, x=u*wp, e=min(x,wp-x)-gap, h=(uv.y-base)*uRes.y, t=(top-uv.y)*uRes.y, rad=min(5.*uPx,wp*.2)*open;
    vec2 q=vec2(rad-e,rad-min(h,t)); float d=(q.x>0.&&q.y>0.)?rad-length(q):min(e,min(h,t));
    c*=mix(1.,.42+.58*smoothstep(0.,.75,(uv.y-base)/max(top-base,.01)),open); c+=C*open*.5*smoothstep(1.6*uPx,0.,abs(t-1.2*uPx)); c=mix(uBack,c,mix(clamp(d+.5,0.,1.),1.,smoothstep(.97,1.,uMerge)));
  }
  // Zone de texte tenue sombre, ombre douce derrière l'objet.
  float dim=uText.w*(uText.z>1.5?dot(uCoin,vec3(smoothstep(1.,.30,length(uv/uText.xy)),smoothstep(1.,.30,length(vec2(1.-uv.x,uv.y)/uText.xy)),smoothstep(1.,.30,length(vec2(uv.x,1.-uv.y)/uText.xy)))):smoothstep(uText.y,uText.x,1.-uv.y)); c*=mix(vec3(1.),vec3(.045,.05,.055),dim);
  if(uHalo.w>0.){ vec2 q=(uv-uHalo.xy)*vec2(uAspect,1.)/uHalo.z; c*=1.-uHalo.w*exp(-dot(q*vec2(1.7,.82),q*vec2(1.7,.82))*1.5); }
  // Bandeau du menu tenu sombre, même quand l'astre passe derrière lui.
  c*=mix(1.,mix(.26,1.,smoothstep(1.,.86,uv.y)),uMerge);
  vec2 v=uv-.5; c*=1.-uMerge*.55*smoothstep(.25,.95,length(v*vec2(1.15,1.)));
  o=vec4(tone(c),1.);
}`;

// Mur de jour (vitrine des applis) : le même verre cannelé en pleine lumière, et derrière lui un soleil à la couleur de l'appli.
// Au changement d'appli, la nouvelle couleur gagne lame après lame (uFront va de 0 à 1, dans le sens uWay).
export const DAY_FS = `${COMMON}
in vec2 vQ; out vec4 o;
uniform vec3 uOld, uNew, uPaper; uniform float uAspect, uFlutes, uFront, uWay, uLift; uniform vec4 uSun, uCast;
vec2 orb(float x,float y){ float d=length(vec2(x-uSun.x*uAspect,y-uSun.y))/uSun.z; return vec2(smoothstep(1.035,.965,d),exp(-d*d*.62)); }
float swell(vec2 p){ return sin(p.x*1.3+p.y*.9+uTime*.16)*.5+sin(p.x*2.6-p.y*1.7-uTime*.11+1.3)*.3+sin(p.y*3.1+p.x*.7+uTime*.09)*.2; }
void main(){
  vec2 uv=vQ*.5+.5; float fu=uv.x*uFlutes, k=floor(fu), n=fract(fu)*2.-1., w=uAspect/uFlutes, bend=n*(.55+.45*n*n);
  float at=((k+.5)/uFlutes)*uAspect+bend*w*1.55, s=bend*w*.10;
  float turn=uWay>0.?uv.x:1.-uv.x, lame=(floor(turn*uFlutes*.25)+.5)/(uFlutes*.25); vec3 hue=mix(uOld,uNew,smoothstep(0.,.16,uFront*1.18-lame));
  vec2 a=orb(at-s,uv.y), b=orb(at,uv.y), c=orb(at+s,uv.y);
  float h=swell(vec2(at*1.1,uv.y*1.5)), lit=.5+.5*h; vec3 paper=uPaper*mix(.955,1.045,lit);
  // Ciel de jour : le papier, teinté de loin par le soleil ; le disque, plus dense en bas qu'en haut.
  vec3 glow=mix(vec3(1.),hue,.42), disc=mix(hue*.86+.05,mix(hue,vec3(1.),.42),clamp((uv.y-uSun.y)/uSun.z*.5+.5,0.,1.));
  vec3 q=paper*mix(vec3(1.),glow,vec3(a.y,b.y,c.y)*uSun.w); q=mix(q,disc,vec3(a.x,b.x,c.x)*uSun.w);
  // Arêtes des cannelures : un creux fin, un filet clair.
  float edge=1.-abs(n); q*=mix(.945,1.,smoothstep(0.,.30,edge)); q+=.034*smoothstep(.30,0.,abs(n+.55))*(.4+.6*lit)+.02*smoothstep(.12,0.,abs(n-.8));
  // Haut du mur : il naît du papier, là où les lamelles du passage se posent.
  q=mix(uPaper,q,smoothstep(1.,.86,uv.y));
  // Ombre de l'iPhone sur le verre, plus basse et plus large que lui.
  vec2 m=(vec2(uv.x*uAspect,uv.y)-uCast.xy)/uCast.zw; q*=1.-.30*exp(-dot(m,m)*1.25)*uLift;
  o=vec4(pow(clamp(q,0.,1.),vec3(1./2.2)),1.);
}`;

export const SOLID_VS = `${COMMON}
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC; uniform mat4 uM; centroid out vec3 vP; centroid out vec3 vN; out vec4 vC; out vec3 vO; out vec3 vON;
void main(){ vec4 w=uM*vec4(aP,1.); vP=w.xyz; vN=mat3(uM)*aN; vC=aC; vO=aP; vON=aN; gl_Position=uVP*w; }`;
export const SOLID_FS = `${COMMON}
centroid in vec3 vP; centroid in vec3 vN; in vec4 vC; in vec3 vO; in vec3 vON; out vec4 o; uniform mat4 uM; uniform vec3 uColor; uniform float uGlow;
const float MM=${MM.toFixed(6)};
float hole(vec2 q,float len,float r){ return length(vec2(max(abs(q.x)-len,0.),q.y))-r; }
void main(){
  vec3 N=normalize(vN), V=normalize(uEye-vP), col; float m=vC.a; if(dot(N,V)<0.) N=normalize(N-dot(N,V)*V*1.02);
  // Une arête plus fine qu'un pixel devient plus mate : pas de perles de lumière le long du cadre.
  vec3 nx=dFdx(vN), ny=dFdy(vN); float thin=min(.55,1.6*(dot(nx,nx)+dot(ny,ny)));
  if(m<.5||m>5.5){ // aluminium anodisé, grain sablé ; flash
    vec3 base=m>5.5?vec3(.93,.88,.76):lin(vC.rgb); vec2 w=fwidth(vO.xy)+fwidth(vO.yz); float fine=1.-smoothstep(.2,.9,max(w.x,w.y)*300.);
    N=normalize(N+(vec3(vnoise(vO.xy*300.+vO.z*170.),vnoise(vO.yz*300.+7.),vnoise(vO.zx*300.+3.))-.5)*.05*fine);
    vec3 R=reflect(-V,N); float f=pow(1.-max(dot(N,V),0.),5.); vec3 F=base*.88+(1.-base*.88)*f;
    col=(panels(vP,R,sqrt(.1024+thin))*.5+panels(vP,R,sqrt(.3844+thin))*.5+room(R,.5)*.7)*F;
    if(m>5.5){ float r=length(vC.xy); col=base*diffusePanels(vP,N)*(.55+.2*sin(r*34.))+panels(vP,R,.12)*.10; }
    else {
      // Lignes d'antenne sur les chants, connecteur et haut-parleurs sous le châssis.
      float px=fwidth(vO.y)/MM+.02, y=vO.y/MM, band=min(abs(y-64.2),abs(y+59.)), a=abs(vON.x)>.35?1.-smoothstep(.42-px,.42+px,band):0.; col=mix(col,col*.62+base*.03,a);
      if(vON.y<-.75){ vec2 q=vec2(vO.x,vO.z)/MM; float d=hole(q,2.9,1.55), s=abs(q.x); for(int i=0;i<5;i++) d=min(d,length(vec2(s-11.6-float(i)*2.7,q.y))-.78); float e=fwidth(q.x)+.03; col=mix(col,vec3(.004),1.-smoothstep(-e,e,d)); col+=.10*base*smoothstep(e*2.,0.,abs(d-.12))*step(0.,d); col=mix(col,col*.35,1.-smoothstep(-e,e,length(vec2(s-7.2,q.y))-.62)); }
    }
  } else if(m<1.5){ // verre noir de la face avant
    vec3 R=reflect(-V,N); float f=.04+.96*pow(1.-max(dot(N,V),0.),5.); col=(panels(vP,R,sqrt(.0016+thin))+room(R,.1)*.5)*f*(1.-thin)+lin(vC.rgb)*.3;
  } else if(m<2.5){ // dos en verre satiné
    vec3 base=lin(vC.rgb), R=reflect(-V,N); float f=.05+.6*pow(1.-max(dot(N,V),0.),5.); col=base*(diffusePanels(vP,N)*.75+room(N,1.)*.55)+(panels(vP,R,.5)+room(R,.6)*.6)*(.10+f)*1.1;
  } else if(m<3.5){ // objectif : bague, diaphragme, lentille bombée et traitement antireflet
    vec2 q=vC.xy; float r=length(q), px=fwidth(r)+.004; vec3 X=normalize(mat3(uM)*vec3(1.,0.,0.)), Y=normalize(mat3(uM)*vec3(0.,1.,0.)); float dome=1.-smoothstep(.50,.56,r); vec3 L=normalize(N+(X*q.x+Y*q.y)*1.5*dome), R=reflect(-V,L); float c=max(dot(L,V),0.), f=.045+.9*pow(1.-c,5.);
    col=(panels(vP,R,.03)+room(R,.08)*.4)*f; col+=vec3(.010,.010,.011)*(1.-smoothstep(.0,px*1.5,abs(r-.82)-.012))+vec3(.006)*(1.-smoothstep(.0,px*1.5,abs(r-.56)-.02));
    col+=dome*(vec3(.010,.020,.075)*pow(c,2.)*smoothstep(.5,.05,length(q-vec2(-.12,.14)))+vec3(.05,.012,.055)*smoothstep(.34,.0,length(q+vec2(-.16,.15)))*.7);
  } else if(m<4.5){ // émail satiné
    vec3 b=lin(uColor), R=reflect(-V,N); float f=.045+.8*pow(1.-max(dot(N,V),0.),5.); col=b*(diffusePanels(vP,N)*.95+room(N,1.)*.6)+(panels(vP,R,sqrt(.0196+thin))*.9+panels(vP,R,.5)*.5+room(R,.35)*.5)*f+b*uGlow;
  } else col=lin(vC.rgb)*.4;
  // Alpha : 0 sur un objet, 1 sur le mur. Le flou de mouvement s'en sert pour ne flouter que ce qui bouge.
  o=vec4(tone(col*mix(1.,.55,uDark)),0.);
}`;

// Écran (en points d'iPhone, 402 × 874) : image, ombres des blocs détachés, reflet du verre. D'une étape à l'autre, le front de lumière qui
// traverse le mur passe aussi sur l'iPhone : l'écran suivant est derrière lui.
export const SCREEN_VS = `${COMMON}
layout(location=0) in vec2 aP; uniform mat4 uM; uniform vec4 uRect; uniform float uZ, uGrow, uFit; out vec2 vU; out vec3 vP; out vec3 vN; out vec2 vL;
void main(){ vec2 mid=(uRect.xy+uRect.zw)*.5, c=mix(uRect.xy,uRect.zw,aP*.5+.5); vec2 l=aP*.5+.5; vU=mix(c/vec2(402.,874.),vec2(l.x,l.y*(uRect.w-uRect.y)/(uRect.z-uRect.x)*402./874.),uFit); vL=c; vec2 s=mid+(c-mid)*uGrow; vec4 w=uM*vec4((s.x/402.-.5)*2.,(.5-s.y/874.)*${PHONE.h.toFixed(5)},uZ,1.); vP=w.xyz; vN=normalize(mat3(uM)*vec3(0.,0.,1.)); gl_Position=uVP*w; }`;
export const SCREEN_FS = `${COMMON}
in vec2 vU; in vec3 vP; in vec3 vN; in vec2 vL; out vec4 o; uniform sampler2D uA, uB; uniform float uMix, uLit, uCard, uRound, uCurve, uFade; uniform vec4 uRect; uniform vec4 uCuts[8]; uniform float uLift[8]; uniform float uCorner[8]; uniform vec3 uTide;
float box(vec2 p,vec4 r,float k,float n){ vec2 c=(r.xy+r.zw)*.5,h=(r.zw-r.xy)*.5-k, q=abs(p-c)-h, a=max(q,0.); return (a.x>0.&&a.y>0.?pow(pow(a.x,n)+pow(a.y,n),1./n):max(a.x,a.y))+min(max(q.x,q.y),0.)-k; }
void main(){
  float d=box(vL,uRect,uRound,uCurve), aa=fwidth(d), alpha=clamp(.5-d/max(aa,.0001),0.,1.); if(alpha<=0.) discard;
  float across=gl_FragCoord.x/uRes.x, gone=uTide.x-.06-(uTide.y>0.?across:1.-across), won=uTide.z>.5?smoothstep(0.,.03,gone):uMix, edgy=(gone-.012)/.022, crest=uTide.z*exp(-edgy*edgy);
  vec3 a=texture(uA,vU,-.6).rgb, b=texture(uB,vU,-.6).rgb, c=mix(a,b,won);
  // Sous un bloc soulevé : la couleur de la page autour, puis, une fois toutes les places vidées, une ombre large et douce.
  if(uCard<.5) for(int i=0;i<8;i++) if(uLift[i]>.001){
    float l=uLift[i]; vec4 r=uCuts[i]; vec2 beside=vec2(max(r.x-5.,3.),(r.y+r.w)*.5)/vec2(402.,874.); vec3 page=uMix<.5?textureLod(uA,beside,1.).rgb:textureLod(uB,beside,1.).rgb;
    c=mix(c,page,clamp(.5-(box(vL,r,uCorner[i],2.4)-1.8)/aa,0.,1.)*smoothstep(0.,.12,l)); }
  if(uCard<.5) for(int i=0;i<8;i++) if(uLift[i]>.001){
    float l=uLift[i], s=5.+44.*l; vec4 r=uCuts[i]; float near=box(vL-vec2(0.,4.+12.*l),r,uCorner[i]+4.,2.), far=box(vL-vec2(0.,10.+30.*l),r,uCorner[i]+s*.5,2.);
    c*=1.-(.10*smoothstep(4.+10.*l,-6.,near)+.13*smoothstep(s,-s*.6,far))*smoothstep(0.,.15,l); }
  c=mix(c,vec3(1.),crest*.55); c=mix(vec3(.012),c,uLit);
  vec3 V=normalize(uEye-vP), R=reflect(-V,vN); float f=.028+.97*pow(1.-max(dot(vN,V),0.),5.); vec3 g=(panels(vP,R,.05)*.5+room(R,.1)*.3)*f;
  if(uCard>.5){ g*=.25; c+=.05*smoothstep(1.4,0.,abs(d+.8)); }
  o=vec4(c+g*(1.-c*.7),1.)*vec4(1.,1.,1.,alpha*uFade);
}`;

// Envoi entre appareils : fil de lumière très fin, tête brillante.
export const THREAD_VS = `${COMMON}
uniform vec3 uFrom, uTo; uniform float uRise, uHead, uPx; out float vA;
void main(){ float u=float(gl_VertexID)/399., t=u; vec3 m=(uFrom+uTo)*.5+vec3(0.,uRise,0.); vec3 p=mix(mix(uFrom,m,t),mix(m,uTo,t),t); float d=uHead-t; vA=.10+(d>0.?exp(-d*7.):exp(d*90.))*.9; gl_Position=uVP*vec4(p,1.); gl_PointSize=(1.6+5.*exp(-d*d*900.))*uPx; }`;
export const THREAD_FS = `precision highp float; in float vA; out vec4 o; uniform float uFade; uniform vec3 uColor; void main(){ float d=length(gl_PointCoord-.5); o=vec4(uColor,vA*uFade*smoothstep(.5,.1,d)); }`;

// Air du mois, entre le mur et le visiteur : poussière de semis, neige, giboulée, pollen, balle de blé, lucioles. Chaque grain a sa
// profondeur ; loin du téléphone il se fond, en trajet le vent l'emporte et l'étire. Additif : il disparaît sur un écran clair.
export const AIR_VS = `${COMMON}
uniform vec4 uFall, uGrain; uniform vec2 uGust, uGale; uniform vec3 uTide; uniform vec4 uText; uniform vec3 uCoin; uniform float uAspect, uSide, uShare; out float vA; out vec2 vWay; out float vR; out float vBox;
void main(){
  float id=float(gl_VertexID); vec4 s=vec4(hash(vec2(id,3.1)),hash(vec2(id,17.7)),hash(vec2(id,41.3)),hash(vec2(id,73.9)));
  float z=mix(-2.2,5.2,s.z*s.z), d=12.-z, half_=.24933*d, one=uRes.y*.5/half_, big=mix(.55,1.6,s.w*s.w)*uFall.w;
  vec2 v=uFall.xy*mix(.7,1.3,s.w), sway=uFall.z*vec2(sin(uTime*(.5+s.x)+s.y*40.),cos(uTime*(.4+s.y)+s.x*40.)*.5);
  vec2 room=vec2(half_*uAspect,half_), at=vec2(s.x,s.y)*2.4+(v*uTime+uGust)/room; at=mod(at,2.4)-1.2+sway/room;
  vec4 c=uVP*vec4(0.,0.,z,1.); gl_Position=vec4(at*c.w,c.z,c.w);
  // Vitesse à l'écran pendant la pose : le grain s'étire dans son sens.
  vec2 run=(v*uGrain.y+uGale*.016)*one; float len=min(length(run),130.); vWay=len>.5?run/length(run)*len:vec2(0.);
  float blur=abs(z)*.0052*one, r=max(big*one,.6)+blur, across=at.x*.5+.5, won=uTide.z*smoothstep(0.,.13,uTide.x-(uTide.y>0.?across:1.-across));
  float keep=max(big*one,.6)/r; vR=r; vBox=min(2.*r+len+2.,240.); gl_PointSize=vBox;
  vec2 uv=at*.5+.5; float calm=uText.z>1.5?dot(uCoin,vec3(smoothstep(1.1,.4,length(uv/uText.xy)),smoothstep(1.1,.4,length(vec2(1.-uv.x,uv.y)/uText.xy)),smoothstep(1.1,.4,length(vec2(uv.x,1.-uv.y)/uText.xy)))):smoothstep(uText.y,uText.x,1.-uv.y);
  float blink=mix(1.,pow(.5+.5*sin(uTime*(.7+s.x*1.4)+s.y*60.),3.),uGrain.w);
  vA=uGrain.x*uShare*mix(.45,1.,s.y)*pow(keep,1.25)*blink*(1.-.72*calm)*pow(r*2./(r*2.+len),.8)*(uSide>.5?won:1.-won)*smoothstep(1.2,1.05,max(abs(at.x),abs(at.y)));
}`;
export const AIR_FS = `precision highp float; in float vA; in vec2 vWay; in float vR; in float vBox; out vec4 o; uniform vec3 uColor; uniform vec4 uGrain;
void main(){ vec2 q=(gl_PointCoord-.5)*vec2(1.,-1.)*vBox; float l2=dot(vWay,vWay), t=l2>.01?clamp(dot(q,vWay)/l2,-.5,.5):0.; float d=length(q-vWay*t)/(vR*(1.-1.5*t*t)), k=max(1.-d*d,0.); o=vec4(uColor,vA*mix(k*k*1.25,smoothstep(1.,.55,d),uGrain.z)*(1.-2.6*t*t)); }`;

// Vitesse de l'iPhone à l'écran, dessinée en petit avec une simple boîte : où il était, où il est, où il va.
export const HASTE_VS = `precision highp float; layout(location=0) in vec3 aP; uniform mat4 uNow, uWas; uniform float uReach, uAt; out vec2 vV;
void main(){ vec4 a=uNow*vec4(aP,1.), b=uWas*vec4(aP,1.); vec2 v=clamp((a.xy/a.w-b.xy/b.w)*.5*uReach,-.08,.08); vV=v; gl_Position=vec4(a.xy+v*2.*uAt*a.w,a.zw); }`;
export const HASTE_FS = `precision highp float; in vec2 vV; out vec4 o; void main(){ o=vec4(vV/.16+.5,1.,1.); }`;

// Halo : la scène réduite de moitié en moitié (seize lectures par pixel, donc sans scintillement), puis remontée en s'adoucissant.
export const DOWN_FS = `
precision highp float; in vec2 vQ; out vec4 o; uniform sampler2D uFrom; uniform vec2 uSpan, uPix;
void main(){ vec2 uv=(vQ*.5+.5)*uSpan; vec3 c=vec3(0); for(int y=0;y<4;y++) for(int x=0;x<4;x++) c+=textureLod(uFrom,clamp(uv+(vec2(x,y)-1.5)*.42*uPix,vec2(0.),uSpan),0.).rgb; o=vec4(c/16.,1.); }`;
export const UP_FS = `
precision highp float; in vec2 vQ; out vec4 o; uniform sampler2D uFrom, uBase; uniform vec2 uPix; uniform float uWide;
void main(){ vec2 uv=vQ*.5+.5; vec3 c=vec3(0); for(int y=-1;y<2;y++) for(int x=-1;x<2;x++) c+=textureLod(uFrom,uv+vec2(x,y)*uPix,0.).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(mix(textureLod(uBase,uv,0.).rgb,c/16.,uWide),1.); }`;

// Image finale, au pixel près de l'écran. Le studio est dessiné plus fin que l'écran quand il le peut (chaque pixel moyenne alors ce
// qu'il couvre), ou un peu moins si la machine peine (agrandissement bicubique) ; puis les contours sont raffermis, sans halo.
// `uRes` : pixels dessinés cette fois-ci, dans un tampon de `uFull` pixels.
export const FINAL_FS = `
precision highp float; in vec2 vQ; out vec4 o; uniform sampler2D uScene, uGlow, uHaste; uniform vec2 uRes, uFull, uOut; uniform float uTime, uBare, uCrisp, uBloom, uRush;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec4 full(vec2 uv){ return textureLod(uScene,clamp(uv*uRes,vec2(.5),uRes-.5)/uFull,0.); }
vec3 at(vec2 uv){ return full(uv).rgb; }
vec3 cubic(vec2 uv){
  vec2 p=uv*uRes, c=floor(p-.5)+.5, f=p-c, w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), w=w1+w2, a=(c-1.)/uRes, b=(c+w2/w)/uRes, d=(c+2.)/uRes;
  vec3 s=at(vec2(b.x,a.y))*w.x*w0.y+at(vec2(a.x,b.y))*w0.x*w.y+at(b)*w.x*w.y+at(vec2(d.x,b.y))*w3.x*w.y+at(vec2(b.x,d.y))*w.x*w3.y;
  return clamp(s/(w.x*w0.y+w0.x*w.y+w.x*w.y+w3.x*w.y+w.x*w3.y),0.,1.);
}
void main(){
  vec2 uv=gl_FragCoord.xy/uOut, px=1./uOut, q=px*.25; vec3 c;
  if(uRes==uOut) c=at(uv); else if(uRes.x>uOut.x) c=(at(uv+q*vec2(1.,1.))+at(uv+q*vec2(-1.,1.))+at(uv+q*vec2(1.,-1.))+at(uv-q))*.25; else c=cubic(uv);
  vec3 n=at(uv+vec2(0.,px.y)), s=at(uv-vec2(0.,px.y)), e=at(uv+vec2(px.x,0.)), w=at(uv-vec2(px.x,0.)), lo=min(c,min(min(n,s),min(e,w))), hi=max(c,max(max(n,s),max(e,w))), room=(hi-lo)*.10;
  c=clamp(c+(c-(n+s+e+w)*.25)*uCrisp,max(lo-room,0.),min(hi+room,1.));
  // Flou de mouvement, comme sur un film : chaque point de l'iPhone s'étale sur le chemin qu'il parcourt pendant la pose. Le mur, lui, reste net.
  if(uRush>.5){
    vec2 v=(texture(uHaste,uv).rg-.5)*.16; float far=length(v*uOut);
    if(far>1.2){
      vec3 thing=vec3(0), wall=vec3(0); float seen=0., slip=hash(gl_FragCoord.xy+fract(uTime)*37.)-.5;
      for(int i=0;i<11;i++){ vec4 k=full(uv+v*((float(i)+.5+slip*.8)/11.-.5)); thing+=k.rgb*(1.-k.a); wall+=k.rgb*k.a; seen+=1.-k.a; }
      float bare=full(uv).a; vec3 behind=mix(seen<10.9?wall/(11.-seen):c,c,bare);
      c=mix(c,(thing+behind*(11.-seen))/11.,smoothstep(1.2,3.,far));
    }
  }
  if(uBare>.5){ o=vec4(c+(hash(gl_FragCoord.xy)-.5)/200.,1.); return; }
  vec3 b=textureLod(uGlow,uv,0.).rgb; c+=b*b*uBloom*(1.-c); c+=(hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)/170.; o=vec4(c,1.);
}`;
