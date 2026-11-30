// Modèles visuels de facture : choix et valeurs par défaut, contraste de la couleur libre, instantanés
// classiques, aperçu HTML et PDF des trois modèles (Épuré, Terroir, Contraste), pagination de 25 lignes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Store,emptyState} from './state.js';
import {contrastOnWhite,accentAllowed,createDraft,createCreditNote,emitDocument,invoiceHtml,invoiceSettings,saveSettings,validateSettings} from './invoices.js';
import {invoicePdf,EURO_INK_OVERSHOOT} from './invoice-pdf.js';
import {textWidth} from './pdf-lite.js';

class MemoryStorage{constructor(){this.value=null;}async init(){}async get(){return this.value;}async set(_k,v){this.value=structuredClone(v);}async backupPut(){}async pruneBackups(){}async blobDelete(){}}
const SETTINGS={legalName:'EARL du Grand Champ',legalForm:'EARL au capital de 10 000 €',capital:'10 000 €',rcs:'Nevers 000 000 000',address:'Lieu-dit Le Grand Champ\n58000 Nevers',siret:'00000000000011',vatNumber:'FR00000000000',iban:'FR76 3000 6000 0112 3456 7890 189',bic:'FICTFRPPXXX',paymentDays:30,vatRate:20,prefix:'F',accent:'#2f6b4a',vatRegime:'normal',operationNature:'services'};
const LINES3=[{label:'Désherbage sélectif, parcelle Les Gravières',quantity:12,unit:'ha',unitPrice:85,vatRate:20,date:'2026-10-28'},{label:'Semis de blé tendre',quantity:12,unit:'ha',unitPrice:120,vatRate:20},{label:'Broyage des résidus de colza',quantity:6,unit:'ha',unitPrice:65,vatRate:20}];
const LINES25=Array.from({length:25},(_,i)=>({label:`Désherbage sélectif, parcelle n° ${i+1}`,description:`Campagne 2026/27 · lot ${i+1}`,quantity:5+(i%7),unit:'ha',unitPrice:85,vatRate:20,date:'2026-10-15'}));

async function store(template={}){
  const s=new Store(new MemoryStorage());await s.init();await s.setPreferences({autoBackup:false,fuelPrice:null});
  await s.upsert('clients',{id:'c1',name:'GAEC des Trois Chênes',address:'12 route de Saint-Martin\n45000 Orléans'});
  await saveSettings(s,{...SETTINGS,template});
  return s;
}
const issued=async(s,lines,docType='facture')=>{const d=await createDraft(s,{clientId:'c1',lines,docType,today:'2026-11-03'});return emitDocument(s,d.id,{today:'2026-11-03'});};
const pdfText=bytes=>Buffer.from(bytes).toString('latin1');
// Pages et textes du flux PDF (streams non compressés).
const pdfPages=bytes=>(pdfText(bytes).match(/\/Type \/Page \//g)||[]).length;
// Ordonnées (repère PDF, depuis le bas) de chaque positionnement de texte.
const pdfTd=bytes=>[...pdfText(bytes).matchAll(/(-?[\d.]+) (-?[\d.]+) Td/g)].map(m=>Number(m[2]));

test('choix et valeurs par défaut : Terroir, densité normale, logo à gauche, textes proposés',()=>{
  const d=invoiceSettings(emptyState()).template;
  assert.equal(d.model,'terroir');assert.equal(d.density,'normale');assert.equal(d.logoPos,'gauche');
  assert.equal(d.intro,'');assert.equal(d.thanks,'Merci de votre confiance.');
  const bad=invoiceSettings({exploitation:{invoicing:{template:{model:'bandeau',density:'x',logoPos:'haut'}}}}).template;
  assert.deepEqual([bad.model,bad.density,bad.logoPos],['terroir','normale','gauche'],'valeurs inconnues ramenées au défaut');
  const kept=invoiceSettings({exploitation:{invoicing:{template:{model:'contraste',density:'compacte',logoPos:'droite',intro:'Bonjour',thanks:''}}}}).template;
  assert.deepEqual([kept.model,kept.density,kept.logoPos,kept.intro,kept.thanks],['contraste','compacte','droite','Bonjour','']);
});

test('couleur libre : refusée sous 4,5 : 1 sur blanc, acceptée au-dessus, palette conforme',()=>{
  assert.ok(Math.abs(contrastOnWhite('#ffffff')-1)<1e-9);assert.ok(contrastOnWhite('#000000')>20);assert.ok(contrastOnWhite('#ff9900')<4.5);
  assert.equal(accentAllowed('#ff9900'),false);assert.equal(accentAllowed('#2c5a85'),true);
  const err=validateSettings({...SETTINGS,accent:'#ff9900'}).error;assert.match(err,/Couleur d’accent refusée/);assert.match(err,/4,5 : 1/);
  assert.equal(validateSettings({...SETTINGS,accent:'#2c5a85'}).value.accent,'#2c5a85');
});

test('couleur libre refusée à l’enregistrement, et couleur ancienne non conforme sans blocage des autres réglages',async()=>{
  const s=await store();
  await assert.rejects(saveSettings(s,{accent:'#ff9900'}),/contraste/);
  s.state.exploitation.invoicing.accent='#ffcc00';// couleur ancienne (avant contrôle)
  await saveSettings(s,{legalName:'EARL du Grand Champ bis'},{partial:true});
  assert.equal(invoiceSettings(s.state).accent,'#2f6b4a','repli sur la couleur par défaut');
});

test('instantané sans modèle (facture émise avant ces modèles) : mise en page classique, PDF inchangé',async()=>{
  const s=await store({model:'contraste'});
  const f=await issued(s,LINES3);
  assert.match(invoiceHtml(s.state,f),/mdl-contraste/,'nouvelle facture : modèle choisi');
  const old={...f,seller:{...f.seller,template:Object.fromEntries(Object.entries(f.seller.template).filter(([k])=>!['model','density','logoPos','intro','thanks'].includes(k)))}};
  const html=invoiceHtml(s.state,old);
  assert.match(html,/class="page inv-doc"/,'instantané sans modèle : rendu classique');assert.doesNotMatch(html,/mdl-contraste/);
  assert.match(pdfText(invoicePdf(s.state,old)),/\(FACTURE\)/,'PDF classique inchangé');
});

test('aperçu HTML : chaque modèle, avec mentions légales, devis et avoir',async()=>{
  for(const model of ['epure','terroir','contraste']){
    const s=await store({model,intro:'Bonjour à tous',thanks:'Merci de votre confiance.'});
    const f=await issued(s,LINES3),q=await issued(s,LINES3,'devis');
    const avoir=await createCreditNote(s,f.id,{today:'2026-11-20'});
    const html=invoiceHtml(s.state,f),quote=invoiceHtml(s.state,q),credit=invoiceHtml(s.state,avoir);
    assert.match(html,new RegExp(`class="page mdl mdl-${model}"`));
    for(const h of [html,quote]){assert.match(h,/Pénalités de retard/);assert.match(h,/40 €/);assert.match(h,/escompte/);}
    for(const h of [html,quote,credit]){
      assert.match(h,/TVA/);assert.match(h,/Merci de votre confiance/);assert.match(h,/Bonjour à tous/);
      assert.doesNotMatch(h,/class="inv-table"/,'pas de mise en page classique');
    }
    assert.match(quote,/Total TTC du devis/);assert.match(quote,/Bon pour accord/);
    assert.match(credit,/Total TTC de l’avoir/);assert.match(credit,/Avoir sur la facture/);
    assert.match(html,/Total TTC/);
  }
});

test('PDF : chaque modèle est un PDF valide ; chasse fixe en Courier, serif en Times',async()=>{
  for(const model of ['epure','terroir','contraste']){
    const s=await store({model});const f=await issued(s,LINES3);
    const bytes=invoicePdf(s.state,f);assert.equal(pdfText(bytes).slice(0,8),'%PDF-1.4');assert.ok(pdfText(bytes).trimEnd().endsWith('%%EOF'));
    assert.match(pdfText(bytes),/\(Facture\)/);assert.match(pdfText(bytes),/Pénalités de retard|P\\351nalit\\351s de retard/);
  }
  const mono=await store({model:'epure'});mono.state.exploitation.invoicing.template.font='mono';
  const fm=await issued(mono,LINES3);assert.match(pdfText(invoicePdf(mono.state,fm)),/\/BaseFont \/Courier/);
  const serif=await store({model:'terroir',font:'serif'});const fs2=await issued(serif,LINES3);assert.match(pdfText(invoicePdf(serif.state,fs2)),/\/BaseFont \/Times-Roman/);
});

test('25 lignes : trois feuilles, en-tête « suite » répété, « page n/N », aucune ligne perdue ni hors page',async()=>{
  for(const model of ['epure','terroir','contraste']){
    const s=await store({model});const f=await issued(s,LINES25);
    const bytes=invoicePdf(s.state,f),text=pdfText(bytes),n=pdfPages(bytes);
    assert.equal(n,3,`${model} : trois pages (${n})`);
    assert.equal(text.split('suite\\)').length-1,n-1,'en-tête de suite sur chaque page suivante');
    for(let i=1;i<=n;i++)assert.ok(text.includes(`page ${i}/${n})`),`page ${i}/${n}`);
    // Chaque ligne commence par « Désherbage sélectif » (é en WinAnsi, \351) : 25 occurrences, aucune perdue.
    assert.equal((text.match(/sherbage s\\351lectif/g)||[]).length,25,'25 lignes');
    // Position verticale : le corps s’arrête au-dessus du pied (pied à 29,8 pt du bas, corps ≥ 59 pt).
    const body=pdfTd(bytes).filter(y=>y>35);
    assert.ok(Math.min(...body)>=50,`${model} : texte sous le pied (${Math.min(...body)})`);
    assert.ok(text.includes('Total TTC'),'totaux sur la dernière page');
  }
});

test('montants alignés à droite : le bord d’encre du TTC tombe sur la marge, y compris à 7 chiffres',async()=>{
  // A4 : largeur 595,28 pt, marge de 15 mm (42,52 pt) : bord droit à 552,76 pt.
  const R=595.28-42.52;
  const cases={epure:{size:17,font:'helvB',key:'F2'},terroir:{size:20,font:'times',key:'F3'},contraste:{size:22,font:'helvB',key:'F2'}};
  for(const [model,c] of Object.entries(cases)){
    const s=await store({model});
    const d=await createDraft(s,{clientId:'c1',lines:[{label:'Grosse prestation',quantity:1,unit:'forfait',unitPrice:1234567.89,vatRate:20}],today:'2026-11-03'});
    const f=await emitDocument(s,d.id,{today:'2026-11-03'});
    const text=pdfText(invoicePdf(s.state,f));
    const block=text.split('BT ').find(b=>b.includes('481,47')&&new RegExp(`/${c.key} ${c.size} Tf`).test(b));
    assert.ok(block,`${model} : bloc du TTC trouvé`);
    const x=Number(block.match(/(-?[\d.]+) (-?[\d.]+) Td/)[1]);
    const anchor=x+textWidth('1 481 481,47 €',c.font,c.size);
    assert.ok(Math.abs(anchor-(R-EURO_INK_OVERSHOOT[c.font]*c.size))<0.01,`${model} : ancre ${anchor.toFixed(2)}`);
    assert.ok(anchor<=R+0.01,`${model} : pas au-delà de la marge`);
  }
});
