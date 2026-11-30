// Modèles visuels de facture (aperçu HTML) : Épuré, Terroir, Contraste. Même contenu que invoiceView
// (invoices.js), fond blanc uniquement, aucun bandeau plein. Le modèle « classique » (factures émises avant
// l’arrivée de ces modèles, instantanés sans modèle) reste dessiné dans invoices.js. Logique pure : aucun DOM.
import {printCss,printDocument} from './dossier.js';

const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const lines2=v=>esc(v).replace(/\n/g,'<br>');
const FAM={sans:"'Instrument Sans',system-ui,sans-serif",serif:"'Instrument Serif',Georgia,serif",mono:"ui-monospace,Menlo,Consolas,monospace"};
const DENSITY={aeree:{pad:'3.4mm',fs:'9.8pt'},normale:{pad:'2.2mm',fs:'9.4pt'},compacte:{pad:'1.2mm',fs:'8.8pt'}};
// Toutes les dimensions de la feuille sont exprimées en mm et pt (impression A4). À l’écran, la feuille est mise à
// l’échelle de sa boîte : chaque mm vaut var(--mm) (1mm en impression, min(1mm, largeur/210) à l’écran), ce qui
// réduit la feuille entière, proportionnellement, dans la largeur disponible (visionneuse de téléphone).
const mmScale=css=>css.replace(/(\d*\.?\d+)mm\b/g,(_,n)=>`calc(${n} * var(--mm))`).replace(/(\d*\.?\d+)pt\b/g,(_,n)=>`calc(${n} * 0.3528 * var(--mm))`);
const SCREEN_CSS=`.mdl-wrap{--mm:1mm}
@media screen{.mdl-wrap{container-type:inline-size;--mm:min(1mm,calc((100cqw - 24px) / 210))}.page.mdl{width:calc(210 * var(--mm));max-width:none;min-height:calc(297 * var(--mm));margin:20px auto}}`;

// Police : le réglage s’applique au corps ; les titres du modèle Terroir restent en serif sauf chasse fixe.
export function modelCss(v){
  const f=FAM[v.font]?v.font:'sans',d=DENSITY[v.density]||DENSITY.normale;
  const titles=v.model==='terroir'&&f==='sans'?FAM.serif:FAM[f];
  return mmScale(`.mdl{--acc:${v.accent};--ink:#172019;--muted:#5d655f;--rule:#1c211e;--hair:#e4e1d8;--fam:${FAM[f]};--tfam:${titles};--pad:${d.pad};position:relative;overflow:hidden;background:#fff;color:var(--ink);font-family:var(--fam);font-size:${d.fs};line-height:1.35;box-sizing:border-box;display:flex;flex-direction:column}
.mdl .mdl-body{display:flex;flex-direction:column;flex:1}
.mdl h1{margin:0;font-family:var(--tfam);color:var(--acc);line-height:1}
.mdl p{margin:0}
.mdl .mdl-logo{display:block;max-width:58mm;max-height:20mm;width:auto;height:auto;object-fit:contain;margin-bottom:4mm}
.mdl .mdl-title{text-align:right}
.mdl .mdl-no{font-weight:600;margin-top:2mm}
.mdl .mdl-meta{display:grid;grid-template-columns:auto auto;justify-content:end;gap:1mm 6mm;margin:4mm 0 0 auto;font-size:8.6pt}
.mdl dt{color:var(--muted);text-align:right}.mdl dd{margin:0;font-weight:600;text-align:right}
.mdl .mdl-stamp{display:inline-block;margin-top:2mm;padding:1mm 3mm;border:1.2px solid currentColor;border-radius:3px;font-size:7.6pt;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
.mdl .mdl-stamp.is-draft{color:#9b3b2e}.mdl .mdl-stamp.is-paid{color:#2f6b4a}
.mdl .mdl-lab{display:block;font-size:6.8pt;letter-spacing:.12em;text-transform:uppercase;color:var(--acc);font-weight:700;margin-bottom:1.5mm}
.mdl .mdl-intro{color:#3d443f;font-size:9pt}
.mdl table{border-collapse:collapse;width:100%;font-size:inherit;line-height:inherit;color:inherit}
.mdl thead{display:table-header-group}.mdl tr{break-inside:avoid}
.mdl th{white-space:nowrap;font-size:6.8pt;text-transform:uppercase;letter-spacing:.1em;color:var(--muted);font-weight:600;text-align:right;padding:0 2mm 2mm;border-bottom:1px solid var(--rule)}
.mdl th.l{text-align:left;padding-left:0}
.mdl td{padding:var(--pad) 2mm var(--pad) 0;border-bottom:.4pt solid var(--hair);text-align:right;vertical-align:top;font-variant-numeric:tabular-nums}
.mdl td.l{text-align:left}
.mdl .num{white-space:nowrap}
.mdl .des{display:block;font-weight:600}
.mdl .det{display:block;font-size:7.8pt;color:var(--muted);margin-top:.4mm}
.mdl tr.is-section td{font-weight:700;color:var(--acc);border-bottom:0;padding-top:calc(var(--pad)*1.5)}
.mdl tr.is-subtotal td{font-weight:700}
.mdl tr.is-comment td{font-style:italic;color:var(--muted)}
.mdl .mdl-bottom{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8mm;align-items:end;margin-top:7mm;break-inside:avoid}
.mdl .mdl-pay p{margin:0 0 1mm;font-size:8.8pt}
.mdl .mdl-bank{display:grid;grid-template-columns:auto 1fr;gap:.6mm 3mm;margin:1.5mm 0 0;font-size:8.6pt}
.mdl .mdl-bank dt{color:var(--muted);text-align:left}.mdl .mdl-bank dd{margin:0;font-weight:600;text-align:left;letter-spacing:.02em}
.mdl .mdl-bank.is-mono dd{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:8.2pt}
.mdl .mdl-qr{display:flex;align-items:center;gap:3mm;margin-top:3mm}.mdl .mdl-qr svg{width:26mm;height:26mm;flex:none}.mdl .mdl-qr small{font-size:7.5pt;color:var(--muted)}
.mdl .mdl-note{margin:0 0 4mm;padding:2mm 3mm;border-left:2.4pt solid var(--acc);font-size:8.8pt}
.mdl .mdl-totals{margin-left:auto;width:86mm;max-width:100%}
.mdl .mdl-totals .row{display:flex;justify-content:space-between;gap:4mm;padding:1.4mm 0;border-bottom:.4pt solid var(--hair);font-size:9pt;color:#3d443f}
.mdl .mdl-totals .row.is-net{font-weight:700;color:var(--ink)}
.mdl .mdl-grand{display:flex;justify-content:space-between;align-items:baseline;gap:4mm;margin-top:2.5mm;padding-top:2.5mm;border-top:1.4pt solid var(--rule)}
.mdl .mdl-grand span:first-child{font-weight:700;font-size:10pt}
.mdl .mdl-grand span:last-child{font-family:var(--tfam);font-size:20pt;font-weight:600;color:var(--acc);letter-spacing:-.01em;white-space:nowrap}
.mdl .mdl-sign{margin-top:6mm;border:1px dashed var(--muted);border-radius:3px;padding:3mm 4mm;min-height:20mm;font-size:9pt}
.mdl .mdl-thanks{margin-top:4mm;font-family:var(--tfam);font-size:11pt;color:var(--acc)}
.mdl .mdl-legal{margin-top:5mm;font-size:7.6pt;color:var(--muted);line-height:1.4}
.mdl .mdl-legal p{margin:0 0 1mm}
.mdl .mdl-cgv{margin-top:2.5mm;white-space:pre-line}
.mdl .mdl-foot{display:flex;justify-content:space-between;gap:6mm;border-top:.4pt solid var(--muted);padding-top:2mm;margin-top:4mm;font-size:7pt;color:var(--muted)}
.mdl .mdl-mark{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;font:700 84pt ${FAM.sans};letter-spacing:.1em;color:rgba(155,59,46,.09);transform:rotate(-30deg);z-index:1}
.mdl-epure{padding:15mm 16mm 13mm}
.mdl-epure .mdl-top{display:grid;grid-template-columns:1fr 1fr;gap:8mm;align-items:start}
.mdl-epure .mdl-seller strong{font-size:13pt;font-weight:600;letter-spacing:-.01em}
.mdl-epure .mdl-seller p{color:var(--muted);font-size:8.4pt}
.mdl-epure h1{font-size:30pt;font-weight:600;letter-spacing:-.025em}
.mdl-epure .mdl-parties{display:grid;grid-template-columns:1fr 1fr;gap:8mm;margin:9mm 0 6mm;padding-top:5mm;border-top:1px solid var(--rule)}
.mdl-epure .mdl-client strong{font-size:11pt;font-weight:600}
.mdl-epure th{text-align:right}
.mdl-terroir{padding:15mm 16mm 13mm}
.mdl-terroir::before{content:'';position:absolute;inset:7mm;border:1px solid #c9c2ae;pointer-events:none}
.mdl-terroir .mdl-top{display:grid;grid-template-columns:1fr 1fr;gap:8mm;align-items:start;padding-bottom:4mm;border-bottom:1px solid var(--rule)}
.mdl-terroir .mdl-seller strong{display:block;font-family:var(--tfam);font-size:17pt;font-weight:400;line-height:1.1}
.mdl-terroir .mdl-seller p{color:var(--muted);font-size:8.6pt}
.mdl-terroir h1{font-size:30pt;font-weight:400}
.mdl-terroir .mdl-no{font-family:var(--tfam);color:var(--acc);font-size:12pt}
.mdl-terroir .mdl-meta{margin-top:4mm}
.mdl-terroir .mdl-parties{display:grid;grid-template-columns:1fr 1fr;gap:8mm;margin:7mm 0 6mm;align-items:start}
.mdl-terroir .mdl-client{border-left:2px solid var(--acc);padding-left:3mm}
.mdl-terroir .mdl-client strong{font-size:11pt;font-weight:700}
.mdl-terroir .mdl-intro{font-family:var(--tfam);font-size:11pt;line-height:1.3;padding-top:1mm}
.mdl-terroir th{color:var(--muted)}
.mdl-terroir td{border-bottom:.6pt dashed #b9b3a2}
.mdl-terroir .mdl-grand span:last-child{font-size:22pt}
.mdl-terroir .mdl-foot{margin-top:4mm}
.mdl-contraste{padding:15mm 16mm 13mm}
.mdl-contraste .mdl-top{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8mm;align-items:end;padding-bottom:4mm;border-bottom:3px solid var(--acc)}
.mdl-contraste .mdl-seller strong{font-size:13pt;font-weight:700}
.mdl-contraste .mdl-seller p{color:var(--muted);font-size:8.4pt}
.mdl-contraste .mdl-title h1{font-size:56pt;font-weight:700;letter-spacing:-.035em;line-height:.95}
.mdl-contraste .mdl-no{font-weight:700;font-size:12pt}
.mdl-contraste .mdl-meta{margin-top:4mm;font-size:8.6pt}
.mdl-contraste .mdl-parties{display:grid;grid-template-columns:1fr 1fr;gap:8mm;margin:7mm 0 6mm}
.mdl-contraste .mdl-client strong{font-size:11pt;font-weight:700}
.mdl-contraste th{color:var(--ink);border-bottom:2px solid var(--ink)}
.mdl-contraste td{border-bottom:1px solid #cfcabb}
.mdl-contraste .mdl-totals .row{font-size:9.6pt}
.mdl-contraste .mdl-grand{border-top:3px solid var(--acc)}
.mdl-contraste .mdl-grand span:last-child{font-size:26pt;font-weight:700;font-family:var(--fam)}
.mdl-contraste .mdl-bank dd{font-family:ui-monospace,Menlo,Consolas,monospace}
@media print{.mdl{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`)+SCREEN_CSS;
}

function head(v){
  const logo=v.logo&&v.logoPos!=='aucun'?`<img class="mdl-logo" src="${esc(v.logo)}" alt="${esc(`Logo ${v.sellerName}`)}">`:'';
  const seller=`<div class="mdl-seller">${v.logoPos==='gauche'?logo:''}<strong>${esc(v.sellerName)}</strong>${v.sellerLines.map(l=>`<p>${esc(l)}</p>`).join('')}</div>`;
  const title=`<div class="mdl-title">${v.logoPos==='droite'?logo:''}<h1>${esc(v.kind)}</h1><p class="mdl-no">N° ${esc(v.number)}</p>${v.stamp?`<span class="mdl-stamp is-${esc(v.stamp.tone)}">${esc(v.stamp.text)}</span>`:''}</div>`;
  const meta=`<dl class="mdl-meta">${v.meta.map(([k,x])=>`<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join('')}</dl>`;
  return `<header class="mdl-top">${seller}${title}</header>${meta}`;
}

function parties(v){
  const client=`<div class="mdl-client"><span class="mdl-lab">${esc(v.clientLabel)}</span><strong>${esc(v.clientName)}</strong>${v.clientLines.map(l=>`<p>${esc(l)}</p>`).join('')}</div>`;
  return `<section class="mdl-parties">${client}${v.intro?`<p class="mdl-intro">${lines2(v.intro)}</p>`:'<div></div>'}</section>`;
}

function table(v){
  const showVat=v.vatCol!==false,cols=showVat?5:4;
  const body=v.rows.map(r=>r.kind==='section'||r.kind==='comment'?`<tr class="is-${r.kind}"><td colspan="${cols}" class="l">${esc(r.label)}</td></tr>`
    :r.kind==='subtotal'?`<tr class="is-subtotal"><td colspan="${cols-1}" class="l">${esc(r.label)}</td><td class="num">${esc(r.total)}</td></tr>`
    :`<tr><td class="l"><span class="des">${esc(r.label)}</span>${r.date?`<span class="det">${esc(r.date)}</span>`:''}</td><td class="num">${esc(r.qty)}${r.unit?` ${esc(r.unit)}`:''}</td><td class="num">${esc(r.price)}</td>${showVat?`<td class="num">${esc(r.vat)}</td>`:''}<td class="num"><strong>${esc(r.total)}</strong></td></tr>`).join('');
  return `<table><thead><tr><th class="l">Désignation</th><th>Quantité</th><th>PU HT</th>${showVat?'<th>TVA</th>':''}<th>Montant HT</th></tr></thead><tbody>${body||`<tr><td colspan="${cols}" class="l">Aucune ligne.</td></tr>`}</tbody></table>`;
}

function bottom(v){
  const bank=v.terms.bank.length?`<dl class="mdl-bank${v.font==='mono'?'':' is-mono'}">${v.terms.bank.map(([k,x])=>`<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join('')}</dl>`:'';
  const qr=v.qrSvg&&/^<svg[\s>]/.test(v.qrSvg)?`<div class="inv-qr mdl-qr">${v.qrSvg}<small>Virement SEPA : scannez avec l’application de votre banque.</small></div>`:'';
  const pay=`<div class="mdl-pay"><span class="mdl-lab">${esc(v.terms.title)}</span>${v.terms.lines.map(l=>`<p>${esc(l)}</p>`).join('')}${bank}${qr}</div>`;
  const note=v.note?`<p class="mdl-note"><strong>Note</strong><br>${lines2(v.note)}</p>`:'';
  const totals=`<div class="mdl-totals">${v.totals.map(([k,x])=>`<div class="row"><span>${esc(k)}</span><span class="num">${esc(x)}</span></div>`).join('')}<div class="mdl-grand"><span>${esc(v.grand[0])}</span><span>${esc(v.grand[1])}</span></div>${v.after.map(([k,x],i)=>`<div class="row${i?' is-net':''}"><span>${esc(k)}</span><span class="num">${esc(x)}</span></div>`).join('')}${v.missing?`<p class="mdl-note">${v.missing} ligne${v.missing>1?'s':''} sans prix : non comptée${v.missing>1?'s':''}.</p>`:''}</div>`;
  return `<section class="mdl-bottom"><div>${note}${pay}</div>${totals}</section>`;
}

// Document complet (aperçu HTML et impression) pour un modèle non classique.
export function modelHtml(v,{assetBase='',qrSvg=''}={}){
  const css=printCss({assetBase,footer:`${v.seller.legalName} · ${v.kind} ${v.number}`,cover:false})+modelCss(v);
  const sign=v.agreement.length?`<div class="mdl-sign">${v.agreement.map(l=>`<p>${esc(l)}</p>`).join('')}</div>`:'';
  const legal=`<div class="mdl-legal">${v.legal.map(l=>`<p>${esc(l)}</p>`).join('')}${v.conditions?`<div class="mdl-cgv"><strong>Conditions générales</strong>\n${esc(v.conditions)}</div>`:''}</div>`;
  const thanks=v.thanks?`<p class="mdl-thanks">${esc(v.thanks)}</p>`:'';
  const mark=v.draft?'<div class="mdl-mark" aria-hidden="true">Brouillon</div>':'';
  // Le filigrane « Brouillon » est DANS la feuille (position absolue relative à .mdl) : hors de la feuille il sortait à gauche.
  const body=`<div class="mdl-wrap"><main class="page mdl mdl-${v.model}">${mark}<div class="mdl-body">${head(v)}${parties(v)}${table(v)}${bottom(v)}${sign}${thanks}${legal}</div><footer class="mdl-foot"><span>${esc(v.footer)}</span><span>${esc(v.kind)} ${esc(v.number)}${v.status?` · ${esc(v.status)}`:''}</span></footer></main></div>`;
  return printDocument({title:v.title,css,body});
}
