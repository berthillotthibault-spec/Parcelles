// Codes OEPP des cultures de l'application pour le registre phytosanitaire (champ cultureOepp).
// Source : référentiel « cultures et situations » du ministère de l'agriculture, fichier 156212 (notice du
// 22 septembre 2026, consultée le 18 décembre 2026). Seules les cultures que l'application connaît sont listées ;
// une culture absente garde son nom en texte, ce que la notice accepte.
// « Prairie temporaire » n'a pas de ligne dédiée dans le référentiel : elle prend le code des prairies (57001).
import {normalize} from './utils.js';

export const OEPP_SOURCE='Référentiel OEPP du ministère de l’agriculture (fichier 156212, notice du 22/09/2026).';

const CODES=Object.freeze({
  'ble':'TRZAX','ble tendre':'TRZAX','ble dur':'TRZDU','orge':'HORVX','triticale':'TTLSO','avoine':'AVESA',
  'seigle':'SECCE','sarrasin':'FAGES','colza':'BRSNN','tournesol':'HELAN','soja':'GLXMA','feverole':'VICFM',
  'pois':'PIBSX','lin':'LIUUT','mais':'ZEAMX','mais grain':'ZEAMX','mais ensilage':'ZEAMX','mais fourrage':'ZEAMX',
  'sorgho':'SORVU','betterave':'BEAVA','betterave sucriere':'BEAVA','betterave fourragere':'BEAVC',
  'pomme de terre':'SOLTU','vigne':'VITVI','vignes':'VITVI','prairie':'3GRLC','prairies':'3GRLC',
  'prairie temporaire':'3GRLC','pommier':'MABSD','poirier':'PYUCO','tomate':'LYPES'
});

/** Code OEPP d'une culture saisie dans l'application, ou '' si inconnue (le nom reste alors acceptable). */
export function oeppCodeFor(culture=''){
  const key=normalize(culture);
  if(!key)return'';
  if(CODES[key])return CODES[key];
  // « Maïs grain », « Blé tendre d’hiver » … : on prend le plus long libellé connu contenu dans la saisie.
  const match=Object.keys(CODES).filter(k=>key.startsWith(`${k} `)||key===k).sort((a,b)=>b.length-a.length)[0];
  return match?CODES[match]:'';
}

/** Valeur à écrire dans cultureOepp : code OEPP de préférence, sinon le nom saisi. */
export function oeppValueFor(culture=''){
  return oeppCodeFor(culture)||String(culture||'').trim();
}
