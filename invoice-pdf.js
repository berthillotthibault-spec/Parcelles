// Facture et avoir en vrai fichier PDF (lot 2), sans dépendance : même contenu que l’aperçu HTML
// (invoiceView), mise en page A4 sobre. Logique pure : le logo arrive déjà converti en JPEG
// (fond blanc) par l’interface ; ici, aucun accès au DOM.
import {PdfDoc,mm,textWidth,wrapText,tint} from './pdf-lite.js';
import {invoiceView,invoiceFileName} from './invoices.js';

const INK='#172019',MUTED='#5d655f',RULE='#dcd7cb',ZEBRA='#f6f4ee';
export {invoiceFileName};

// logo : {bytes: Uint8Array JPEG} ou null.
// Mise en page classique (factures émises avant les modèles visuels), inchangée.
function classicPdf(v,{logo=null}={}){
  const acc=v.accent;
  const doc=new PdfDoc({title:`${v.kind} ${v.number}${v.clientName?` - ${v.clientName}`:''}`,author:v.sellerName,subject:`${v.kind} ${v.number}`});
  const M=mm(15),W=doc.width-2*M,R=M+W,H=doc.height,BOTTOM=H-mm(24);
  let img=null;if(logo?.bytes){try{img=doc.addJpeg(logo.bytes);}catch{img=null;}}
  let page=null,y=0;

  const watermark=p=>{
    if(!v.draft)return;const size=92,word='BROUILLON',w=textWidth(word,'helvB',size)+4*(word.length-1),a=30*Math.PI/180,cx=doc.width/2,cy=H/2;
    p.text(word,cx-w/2*Math.cos(a)+size*0.33*Math.sin(a),cy+w/2*Math.sin(a)+size*0.33*Math.cos(a),{font:'helvB',size,color:'#9b3b2e',angle:30,spacing:4,alpha:0.09});
  };
  const newPage=(continued=false)=>{
    page=doc.addPage();page.rect(0,0,doc.width,5,{fill:acc});y=M;
    if(continued){
      page.text(`${v.kind} ${v.number} (suite)`,M,y+10,{font:'helvB',size:10,color:INK});
      page.text(v.clientName,R,y+10,{size:9,color:MUTED,align:'right'});
      y+=24;
    }
  };
  const para=(lines,x,yy,{font='helv',size=9,color=INK,lead=1.32,align='left'}={})=>{lines.forEach((l,i)=>page.text(l,x,yy+size+i*size*lead,{font,size,color,align}));return lines.length*size*lead;};

  // ---------- En-tête ----------
  newPage();
  const LW=W*0.52;let ly=y;
  if(img){const s=Math.min(165/img.width,58/img.height,1.2),w=img.width*s,h=img.height*s;page.image(img,M,ly,w,h);ly+=h+10;}
  const nameLines=wrapText(v.sellerName,'helvB',14,LW);ly+=para(nameLines,M,ly,{font:'helvB',size:14,lead:1.18})+3;
  const sellerLines=v.sellerLines.flatMap(l=>wrapText(l,'helv',8.6,LW));ly+=para(sellerLines,M,ly,{size:8.6,color:MUTED,lead:1.36});

  let ry=y;
  page.text(v.kind.toUpperCase(),R,ry+22,{font:'helvB',size:24,color:acc,align:'right',spacing:2.5});ry+=32;
  page.text(`N° ${v.number}`,R,ry+12,{font:'helvB',size:12,color:INK,align:'right'});ry+=20;
  if(v.stamp){const t=v.stamp.text.toUpperCase(),c=v.stamp.tone==='paid'?'#2f6b4a':'#9b3b2e',w=textWidth(t,'helvB',7.8)+0.8*(t.length-1)+16;page.rect(R-w,ry+2,w,17,{stroke:c,lineWidth:1.1,radius:3.5});page.text(t,R-8,ry+13.6,{font:'helvB',size:7.8,color:c,align:'right',spacing:0.8});ry+=26;}
  ry+=4;const valW=Math.max(60,...v.meta.map(([,x])=>textWidth(x,'helvB',9.2)));
  for(const [k,x] of v.meta){page.text(k,R-valW-12,ry+9,{size:9,color:MUTED,align:'right'});page.text(x,R,ry+9,{font:'helvB',size:9.2,color:INK,align:'right'});ry+=14;}
  y=Math.max(ly,ry)+12;page.line(M,y,R,y,{color:RULE,width:0.7});y+=16;

  // ---------- Règlement / client ----------
  const BW=(W-16)/2,PAD=11,inner=BW-2*PAD;
  const termLines=v.terms.lines.flatMap(l=>wrapText(l,'helv',8.8,inner));
  const bankLabelW=Math.max(0,...v.terms.bank.map(([k])=>textWidth(k,'helv',8.6)))+8;
  const termsH=14+termLines.length*11.6+(v.terms.bank.length?6+v.terms.bank.length*12:0);
  const clientName=wrapText(v.clientName,'helvB',11,inner),clientLines=v.clientLines.flatMap(l=>wrapText(l,'helv',8.8,inner));
  const clientH=14+clientName.length*13.5+clientLines.length*11.6;
  const boxH=Math.max(termsH,clientH)+2*PAD-4;
  page.rect(M,y,BW,boxH,{stroke:RULE,lineWidth:0.8,radius:6,fill:'#ffffff'});
  page.rect(M+BW+16,y,BW,boxH,{stroke:acc,lineWidth:1.3,radius:6,fill:tint(acc,0.05)});
  let by=y+PAD;page.text(v.terms.title.toUpperCase(),M+PAD,by+7,{font:'helvB',size:7,color:acc,spacing:1});by+=14;
  by+=para(termLines,M+PAD,by-2,{size:8.8,lead:1.32});
  if(v.terms.bank.length){by+=4;for(const [k,x] of v.terms.bank){page.text(k,M+PAD,by+9,{size:8.6,color:MUTED});page.text(x,M+PAD+bankLabelW,by+9,{font:'helvB',size:8.6,color:INK});by+=12;}}
  let cy=y+PAD;const cx=M+BW+16+PAD;page.text(v.clientLabel.toUpperCase(),cx,cy+7,{font:'helvB',size:7,color:acc,spacing:1});cy+=14;
  cy+=para(clientName,cx,cy-2,{font:'helvB',size:11,lead:1.22});para(clientLines,cx,cy,{size:8.8,lead:1.32});
  y+=boxH+18;

  // ---------- Lignes ----------
  const COLS=[['Désignation',W-268,'left'],['Quantité',72,'right'],['PU HT',72,'right'],['TVA',44,'right'],['Montant HT',80,'right']];
  const xs=COLS.reduce((a,c,i)=>(a.push(i?a[i-1]+COLS[i-1][1]:M),a),[]);
  const tableHead=()=>{page.rect(M,y,W,20,{fill:acc,radius:3});COLS.forEach(([h,w,al],i)=>page.text(h.toUpperCase(),al==='right'?xs[i]+w-7:xs[i]+7,y+13.2,{font:'helvB',size:7.2,color:'#ffffff',align:al,spacing:0.6}));y+=20;};
  tableHead();
  if(!v.rows.length){page.text('Aucune ligne.',M+7,y+15,{size:9,color:MUTED});y+=24;}
  v.rows.forEach((r,i)=>{
    const label=wrapText(r.label||'—','helv',9,COLS[0][1]-14),h=label.length*11.6+(r.date?10:0)+11;
    if(y+h>BOTTOM){newPage(true);tableHead();}
    if(i%2)page.rect(M,y,W,h,{fill:ZEBRA});
    para(label,xs[0]+7,y+3.5,{size:9,lead:1.29});if(r.date)page.text(r.date,xs[0]+7,y+5.5+label.length*11.6+6,{size:7.5,color:MUTED});
    const vals=[null,`${r.qty} ${r.unit}`,r.price,r.vat,r.total];
    vals.forEach((x,c)=>{if(c&&x)page.text(x,xs[c]+COLS[c][1]-7,y+12.5,{font:c===4?'helvB':'helv',size:9,color:INK,align:'right'});});
    y+=h;page.line(M,y,R,y,{color:'#e6e1d4',width:0.5});
  });
  y+=14;

  // ---------- Totaux (et note à gauche) ----------
  const TW=232,TX=R-TW,noteW=W-TW-18;
  const noteLines=v.note?v.note.split(/\r?\n/).flatMap(l=>wrapText(l,'helv',8.6,noteW-22)):[];
  const totalsH=v.totals.length*17+30+v.after.length*17+(v.missing?16:0),noteH=noteLines.length?24+noteLines.length*11.2:0;
  if(y+Math.max(totalsH,noteH)>BOTTOM)newPage(true);
  if(noteLines.length){page.rect(M,y,noteW,noteH,{fill:tint(acc,0.06),radius:4});page.rect(M,y,2.4,noteH,{fill:acc});page.text('NOTE',M+12,y+14,{font:'helvB',size:7,color:acc,spacing:1});para(noteLines,M+12,y+17,{size:8.6,lead:1.3});}
  let ty=y;
  for(const [k,x] of v.totals){page.text(k,TX+8,ty+12,{size:9,color:INK});page.text(x,R-8,ty+12,{size:9,color:INK,align:'right'});ty+=17;page.line(TX,ty,R,ty,{color:'#ece7db',width:0.5});}
  ty+=4;page.rect(TX,ty,TW,26,{fill:acc,radius:5});page.text(v.grand[0],TX+10,ty+17,{font:'helvB',size:11,color:'#ffffff'});page.text(v.grand[1],R-10,ty+17,{font:'helvB',size:12,color:'#ffffff',align:'right'});ty+=30;
  v.after.forEach(([k,x],i)=>{const f=i?'helvB':'helv';page.text(k,TX+8,ty+12,{font:f,size:9,color:INK});page.text(x,R-8,ty+12,{font:f,size:9,color:INK,align:'right'});ty+=17;});
  if(v.missing){page.text(`${v.missing} ligne${v.missing>1?'s':''} sans prix : non comptée${v.missing>1?'s':''}.`,R,ty+10,{size:8,color:'#9b3b2e',align:'right'});ty+=16;}
  y=Math.max(ty,y+noteH)+20;

  // ---------- Mentions légales ----------
  const legal=v.legal.flatMap((l,i)=>[...(i?['']:[]),...wrapText(l,'helv',7.6,W)]).map(l=>l);
  if(y+24>BOTTOM)newPage(true);
  page.line(M,y,R,y,{color:RULE,width:0.6});y+=6;
  for(const l of legal){if(!l){y+=3;continue;}if(y+10>BOTTOM){newPage(true);}page.text(l,M,y+8,{size:7.6,color:MUTED});y+=10.2;}

  // ---------- Pied de page ----------
  const n=doc.pages.length,foot=wrapText(v.footer,'helv',7.4,W-110)[0]||'';
  doc.pages.forEach((p,i)=>{watermark(p);p.line(M,H-mm(15),R,H-mm(15),{color:RULE,width:0.5});p.text(foot,M,H-mm(10.5),{size:7.4,color:MUTED});p.text(`${v.kind} ${v.number} · page ${i+1}/${n}`,R,H-mm(10.5),{size:7.4,color:MUTED,align:'right'});});
  return doc.output();
}

// ---------- Modèles Épuré, Terroir, Contraste (fond blanc, polices standard PDF) ----------
// Polices : sans → Helvetica, serif → Times, chasse fixe → Courier (aucune police embarquée).
// Contraste garde Helvetica-Bold pour le grand titre. Pagination : en-tête de tableau répété, « page n/N ».
const FONT_OF={sans:'helv',serif:'times',mono:'cour'};
const BOLD={helv:'helvB',times:'timesB',cour:'cour'};
const ROW_PAD={aeree:9,normale:6.5,compacte:3.5};
const LOGO_MAX_W=165,LOGO_MAX_H=57;
const INK_RGB='#172019',MUTED_RGB='#5d655f';
// Le symbole € dessiné par le lecteur PDF (Helvetica et Times) déborde d’environ 0,154 em au-delà de la
// largeur annoncée par les tables de pdf-lite (mesuré sur le rendu PDFKit). Courier n’a pas ce défaut.
export const EURO_INK_OVERSHOOT={helv:0.154,helvB:0.154,times:0.154,timesB:0.154,cour:0};
// Ancre d’un texte aligné à droite : pour un montant qui finit par €, le bord d’encre tombe sur « edge ».
export const amountAnchor=(edge,str,font,size)=>String(str??'').endsWith('€')?edge-(EURO_INK_OVERSHOOT[font]??0)*size:edge;

export function invoicePdf(state,inv,{logo=null}={}){
  const v=invoiceView(state,inv);
  return v.model==='classique'?classicPdf(v,{logo}):modelPdf(v,{logo});
}

function modelPdf(v,{logo=null}={}){
  const model=v.model,terroir=model==='terroir',contraste=model==='contraste',acc=v.accent;
  const F=FONT_OF[v.font]||'helv',FB=BOLD[F]||'helvB';
  // Police des titres : Terroir en serif (sauf chasse fixe), Contraste en Helvetica-Bold, Épuré dans la police du corps.
  const T=contraste?'helvB':terroir?(F==='helv'?'times':F):FB;
  const doc=new PdfDoc({title:`${v.kind} ${v.number}${v.clientName?` - ${v.clientName}`:''}`,author:v.sellerName,subject:`${v.kind} ${v.number}`});
  const M=mm(15),W=doc.width-2*M,R=M+W,H=doc.height,BOTTOM=H-mm(24),pad=ROW_PAD[v.density]||ROW_PAD.normale;
  let img=null;if(logo?.bytes){try{img=doc.addJpeg(logo.bytes);}catch{img=null;}}
  const logoSize=img?(()=>{const s=Math.min(LOGO_MAX_W/img.width,LOGO_MAX_H/img.height,1.2);return{w:img.width*s,h:img.height*s};})():null;
  const RULE_C=terroir?'#c9c2ae':'#dcd7cb',LINE_C=terroir?'#b9b3a2':contraste?'#cfcabb':'#e4e1d8';
  let page=null,y=0;

  const watermark=p=>{
    if(!v.draft)return;const size=92,word='BROUILLON',w=textWidth(word,'helvB',size)+4*(word.length-1),a=30*Math.PI/180,cx=doc.width/2,cy=H/2;
    p.text(word,cx-w/2*Math.cos(a)+size*0.33*Math.sin(a),cy+w/2*Math.sin(a)+size*0.33*Math.cos(a),{font:'helvB',size,color:'#9b3b2e',angle:30,spacing:4,alpha:0.09});
  };
  const newPage=(continued=false)=>{
    page=doc.addPage();y=M;
    if(terroir)page.rect(mm(7),mm(7),doc.width-mm(14),H-mm(14),{stroke:RULE_C,lineWidth:0.8});
    if(continued){
      page.text(`${v.kind} ${v.number} (suite)`,M,y+10,{font:FB,size:10,color:INK_RGB});
      page.text(v.clientName,R,y+10,{size:9,color:MUTED_RGB,align:'right'});
      y+=24;
    }
  };
  const para=(lines,x,yy,{font=F,size=9,color=INK_RGB,lead=1.32,align='left'}={})=>{lines.forEach((l,i)=>page.text(l,x,yy+size+i*size*lead,{font,size,color,align}));return lines.length*size*lead;};

  // ---------- En-tête ----------
  newPage();
  const LW=W*0.52;let ly=y;
  if(logoSize&&v.logoPos==='gauche'){page.image(img,M,ly,logoSize.w,logoSize.h);ly+=logoSize.h+8;}
  const nameFont=terroir?T:FB,nameSize=terroir?17:13;
  ly+=para(wrapText(v.sellerName,nameFont,nameSize,LW),M,ly,{font:nameFont,size:nameSize,lead:1.15})+3;
  ly+=para(v.sellerLines.flatMap(l=>wrapText(l,F,8.6,LW)),M,ly,{size:8.6,color:MUTED_RGB,lead:1.36});

  let ry=y;
  if(logoSize&&v.logoPos==='droite'){page.image(img,R-logoSize.w,ry,logoSize.w,logoSize.h);ry+=logoSize.h+8;}
  const TS=contraste?46:terroir?28:26;
  page.text(v.kind,R,ry+TS*0.85,{font:T,size:TS,color:acc,align:'right'});ry+=TS+6;
  page.text(`N° ${v.number}`,R,ry+11,{font:FB,size:11,color:INK_RGB,align:'right'});ry+=18;
  if(v.stamp){const t=v.stamp.text.toUpperCase(),c=v.stamp.tone==='paid'?'#2f6b4a':'#9b3b2e',w=textWidth(t,'helvB',7.8)+0.8*(t.length-1)+16;page.rect(R-w,ry+2,w,17,{stroke:c,lineWidth:1.1,radius:3.5});page.text(t,R-8,ry+13.6,{font:'helvB',size:7.8,color:c,align:'right',spacing:0.8});ry+=26;}
  ry+=4;const valW=Math.max(60,...v.meta.map(([,x])=>textWidth(x,FB,9)));
  for(const [k,x] of v.meta){page.text(k,R-valW-12,ry+9,{font:F,size:9,color:MUTED_RGB,align:'right'});page.text(x,R,ry+9,{font:FB,size:9,color:INK_RGB,align:'right'});ry+=14;}
  y=Math.max(ly,ry)+12;
  page.line(M,y,R,y,contraste?{color:acc,width:2.2}:{color:RULE_C,width:0.7});y+=16;

  // ---------- Client et introduction ----------
  const BW=(W-16)/2,inner=terroir?BW-12:BW;
  const clientName=wrapText(v.clientName,FB,11,inner),clientLines=v.clientLines.flatMap(l=>wrapText(l,F,8.8,inner));
  const introLines=v.intro?v.intro.split(/\r?\n/).flatMap(l=>wrapText(l,terroir?'times':F,terroir?10.5:9,BW)):[];
  const clientH=14+clientName.length*13.5+clientLines.length*11.6,introH=introLines.length*(terroir?13.5:11.8);
  const boxH=Math.max(clientH,introH,20);
  const cx=M+(terroir?12:0);
  if(terroir)page.rect(M,y,2,boxH,{fill:acc});
  let cy=y;page.text(v.clientLabel.toUpperCase(),cx,cy+7,{font:FB,size:7,color:acc,spacing:1});cy+=14;
  cy+=para(clientName,cx,cy-2,{font:FB,size:11,lead:1.22});para(clientLines,cx,cy,{size:8.8,lead:1.32});
  if(introLines.length)para(introLines,M+BW+16,y+4,{font:terroir?'times':F,size:terroir?10.5:9,lead:terroir?1.25:1.3});
  y+=boxH+18;

  // ---------- Lignes ----------
  const vat=v.vatCol!==false;
  const rest=vat?[['Quantité',72,'right'],['PU HT',72,'right'],['TVA',44,'right'],['Montant HT',80,'right']]:[['Quantité',72,'right'],['PU HT',72,'right'],['Montant HT',80,'right']];
  const COLS=[['Désignation',W-rest.reduce((s,c)=>s+c[1],0),'left'],...rest];
  const xs=COLS.reduce((a,c,i)=>(a.push(i?a[i-1]+COLS[i-1][1]:M),a),[]);
  const headRule=contraste?1.6:0.8;
  const tableHead=()=>{COLS.forEach(([h,w,al],i)=>page.text(h.toUpperCase(),al==='right'?xs[i]+w-7:xs[i]+7,y+12,{font:FB,size:7,color:contraste?INK_RGB:MUTED_RGB,align:al,spacing:0.6}));y+=18;page.line(M,y,R,y,{color:INK_RGB,width:headRule});y+=3;};
  tableHead();
  if(!v.rows.length){page.text('Aucune ligne.',M+7,y+15,{size:9,color:MUTED_RGB});y+=24;}
  v.rows.forEach(r=>{
    const sec=r.kind==='section',sub=r.kind==='subtotal',com=r.kind==='comment';
    const label=wrapText(r.label||'—',sec||sub?FB:F,9,COLS[0][1]-14);
    const h=pad*2+label.length*11.6+(r.date?10:0);
    if(y+h>BOTTOM){newPage(true);tableHead();}
    para(label,xs[0]+7,y+pad,{font:sec||sub?FB:F,size:9,lead:1.29,color:sec?acc:com?MUTED_RGB:INK_RGB});
    if(r.date)page.text(r.date,xs[0]+7,y+pad+label.length*11.6+7,{font:F,size:7.5,color:MUTED_RGB});
    const vals=[null,`${r.qty}${r.unit?` ${r.unit}`:''}`,r.price,...(vat?[r.vat]:[]),r.total];
    vals.forEach((x,c)=>{if(c&&x)page.text(x,amountAnchor(xs[c]+COLS[c][1]-7,x,c===COLS.length-1||sub?FB:F,9),y+pad+9.5,{font:c===COLS.length-1||sub?FB:F,size:9,color:INK_RGB,align:'right'});});
    y+=h;page.line(M,y,R,y,{color:LINE_C,width:terroir?0.6:contraste?0.8:0.5,dash:terroir?[2,2]:null});
  });
  y+=14;

  // ---------- Règlement, note et totaux ----------
  const TW=232,TX=R-TW,leftW=W-TW-18,bankLabelW=Math.max(0,...v.terms.bank.map(([k])=>textWidth(k,F,8.6)))+8;
  const termLines=v.terms.lines.flatMap(l=>wrapText(l,F,8.8,leftW));
  const noteLines=v.note?v.note.split(/\r?\n/).flatMap(l=>wrapText(l,F,8.6,leftW-14)):[];
  const leftH=(noteLines.length?noteLines.length*11.2+24:0)+14+termLines.length*11.6+(v.terms.bank.length?6+v.terms.bank.length*12:0);
  const totalsH=v.totals.length*17+40+v.after.length*17+(v.missing?16:0);
  if(y+Math.max(leftH,totalsH)>BOTTOM)newPage(true);
  let ly2=y;
  if(noteLines.length){page.text('NOTE',M,ly2+8,{font:FB,size:7,color:acc,spacing:1});ly2+=12;ly2+=para(noteLines,M,ly2,{size:8.6,lead:1.3})+12;}
  page.text(v.terms.title.toUpperCase(),M,ly2+8,{font:FB,size:7,color:acc,spacing:1});ly2+=14;
  ly2+=para(termLines,M,ly2-2,{size:8.8,lead:1.32});
  for(const [k,x] of v.terms.bank){page.text(k,M,ly2+9,{font:F,size:8.6,color:MUTED_RGB});page.text(x,M+bankLabelW,ly2+9,{font:contraste?'cour':FB,size:8.6,color:INK_RGB});ly2+=12;}
  let ty=y;
  for(const [k,x] of v.totals){page.text(k,TX+8,ty+12,{size:9,color:INK_RGB});page.text(x,amountAnchor(R-8,x,'helv',9),ty+12,{size:9,color:INK_RGB,align:'right'});ty+=17;page.line(TX,ty,R,ty,{color:'#ece7db',width:0.5});}
  const TTC=contraste?22:terroir?20:17,TTCF=terroir?T:FB;
  ty+=6;page.line(TX,ty,R,ty,contraste?{color:acc,width:2.6}:{color:INK_RGB,width:1.2});ty+=8;
  page.text(v.grand[0],TX,ty+TTC*0.8,{font:FB,size:10,color:INK_RGB});page.text(v.grand[1],amountAnchor(R,v.grand[1],TTCF,TTC),ty+TTC*0.8,{font:TTCF,size:TTC,color:acc,align:'right'});ty+=TTC+12;
  v.after.forEach(([k,x],i)=>{const f=i?FB:F;page.text(k,TX+8,ty+12,{font:f,size:9,color:INK_RGB});page.text(x,amountAnchor(R-8,x,f,9),ty+12,{font:f,size:9,color:INK_RGB,align:'right'});ty+=17;});
  if(v.missing){page.text(`${v.missing} ligne${v.missing>1?'s':''} sans prix : non comptée${v.missing>1?'s':''}.`,R,ty+10,{size:8,color:'#9b3b2e',align:'right'});ty+=16;}
  y=Math.max(ty,ly2)+18;

  // ---------- Bon pour accord (devis) ----------
  if(v.agreement.length){
    const sl=v.agreement.flatMap(l=>wrapText(l,F,9,W));
    if(y+sl.length*12+34>BOTTOM)newPage(true);
    y+=para(sl,M,y,{size:9,lead:1.3})+4;
    page.rect(M,y,W,44,{stroke:RULE_C,lineWidth:0.8,radius:3});y+=56;
  }

  // ---------- Formule de remerciement ----------
  if(v.thanks){
    if(y+30>BOTTOM)newPage(true);
    page.text(v.thanks,M,y+12,{font:terroir?T:F,size:terroir?11:9.5,color:terroir?acc:INK_RGB});y+=26;
  }

  // ---------- Mentions légales et conditions ----------
  const legal=v.legal.flatMap((l,i)=>[...(i?['']:[]),...wrapText(l,F,7.6,W)]);
  const cgv=v.conditions?['',...wrapText('Conditions générales',FB,7.6,W),...v.conditions.split(/\r?\n/).flatMap(l=>wrapText(l,F,7.2,W))]:[];
  if(y+24>BOTTOM)newPage(true);
  page.line(M,y,R,y,{color:RULE_C,width:0.6});y+=6;
  for(const l of [...legal,...cgv]){if(!l){y+=3;continue;}if(y+10>BOTTOM)newPage(true);page.text(l,M,y+8,{font:F,size:7.6,color:MUTED_RGB});y+=10.2;}

  // ---------- Pied de page ----------
  const n=doc.pages.length,foot=wrapText(v.footer,F,7.4,W-110)[0]||'';
  doc.pages.forEach((p,i)=>{watermark(p);p.line(M,H-mm(15),R,H-mm(15),{color:RULE_C,width:0.5});p.text(foot,M,H-mm(10.5),{font:F,size:7.4,color:MUTED_RGB});p.text(`${v.kind} ${v.number} · page ${i+1}/${n}`,R,H-mm(10.5),{size:7.4,color:MUTED_RGB,align:'right'});});
  return doc.output();
}
