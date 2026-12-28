// n° 85 — affichage commun du moteur de marge (Pilotage, rapport, fiche Économie).
// Un montant inconnu s’affiche « — », jamais 0 €.
import {escapeHtml as e} from './utils.js';
import {MARGIN_RULES} from './pilotage.js';

const n0=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0});
export const euro=v=>v===null||v===undefined||!Number.isFinite(v)?'—':`${n0.format(v)} €`;
const STATUS={connu:'Connu',partiel:'Partiel',inconnu:'Inconnu',ignoré:'Ignoré (travaux chiffrés)',absent:'Non saisi'};

/** « Marge 18 400 € · fiable à 72 % (5 travaux sans coût) ». */
export function marginHeadline(model){
  const t=model.total;
  return t.margin===null?`Marge non calculable · ${model.reliability.label}`:`Marge ${euro(t.margin)} · ${model.reliability.label}`;
}

// n° 110 — bouton (i) « Pourquoi ? » partagé par les écrans ; le clic est traité par explain-ui.js
// (module différé chargé par LAZY_TRIGGERS ['[data-explain]'] de lazy-modules.js).
export function explainButton(kind,label,data={}){
  return `<button type="button" class="why-button" data-explain="${e(kind)}"${Object.entries(data).map(([k,v])=>` data-${k}="${e(v)}"`).join('')} aria-label="Pourquoi ? ${e(label)}" title="Pourquoi ?"><span aria-hidden="true">i</span></button>`;
}

export function marginRulesHtml(){
  return `<details class="margin-rules"><summary>Comment la marge est calculée</summary><ul>${MARGIN_RULES.map(r=>`<li>${e(r)}</li>`).join('')}</ul></details>`;
}

/** Lignes de complétude d’une parcelle (connu / partiel / inconnu). */
export function marginLinesHtml(row){
  return `<ul class="margin-lines">${row.lines.map(l=>`<li class="is-${e(l.status)}"><span>${e(l.label)}</span><strong>${e(euro(l.status==='inconnu'||l.status==='absent'?null:l.value))}</strong><small>${e(STATUS[l.status]||l.status)}${l.missing?` · ${l.missing} sans coût`:''}</small></li>`).join('')}</ul><p class="form-note">Fiabilité de la parcelle : ${row.reliability} %${row.ignoredManual?` · charges manuelles (${e(euro(row.ignoredManual))}) non appliquées car des travaux sont chiffrés`:''}.</p>`;
}
