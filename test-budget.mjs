// Budget rapide (sans navigateur), complémentaire de tools/perf-budget.mjs (Playwright, CI non bloquante).
// Bloque toute dérive du poids chargé au démarrage et du coût des écritures sur une grosse exploitation.
// Seuils : valeur mesurée le 2026-11-13 + 5 % pour les octets, marge large (x10) pour les temps (machines CI lentes).
// Une baisse réelle doit être suivie d'une baisse du seuil, pour garder le gain.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {emptyState,planCollections} from './state.js';
import {preloadBlock,currentBlock} from './tools/modulepreload.mjs';

const root=path.dirname(fileURLToPath(import.meta.url));
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');

export const BUDGET={
  staticGraphBytes:3143100,   // 10.64.0 : 3 143 045 o mesurés (+1,2 Ko, 258 modules inchangés) : boutons « Écouter ma journée » (le matin) et « Revoir ma campagne » décidés au premier rendu de l’accueil ; leurs écrans, le registre à compléter et la recopie sont chargés à la demande. Avant, 3 142 000 o ; 10.63.0 : 3 141 877 o mesurés (+13,3 Ko, 258 modules inchangés) : premier écran du téléphone, donc rien à différer (plan du jour cadré et numéroté dans wide-layout*.js, météo sur une ligne, pastille des alertes non vues) ; la confirmation illustrée (saved-parcel.js, 5,9 Ko) est chargée au premier enregistrement. Avant, 3 128 700 o ; 10.62.17 : 3 128 613 o mesurés (+5,6 Ko, 258 modules inchangés) : la culture d’un semis vient du type du travail (quick-entry.js, quick-work.js), lue par l’accueil et le « + » dès l’ouverture. Avant, 3 123 100 o ; 10.62.16 : 3 123 032 o mesurés (+3,4 Ko) : la barre du bas passe dans la fenêtre d’outil dès la première ouverture, et les derniers outils sont retenus (apps.js, apps-ui.js) ; ni l’un ni l’autre ne peut attendre un module différé. Avant, 3 119 600 o ; 10.62.12 : 3 119 575 o mesurés (+375 o) : l’appli demande sa version au service worker avant de l’enregistrer, ce qui évite de retélécharger 3,2 Mo à chaque mise à jour ; code du démarrage. Avant, 3 119 200 o ; 10.62.6 : 3 119 097 o mesurés (+727 o) : reprise de l’ouverture quand un autre onglet écrit, code du démarrage, impossible à différer. Avant, 3 118 500 o ; 10.62.5 : 3 118 370 o mesurés contre 3 101 566 o en 10.62.4 (+16 804 o, +0,54 %, 258 modules inchangés). Contrôles synchrones nécessaires pour protéger la restauration, les saisies, changements d’espace et migrations locales. Avant : relevé à 3 101 600 o (10.62.0) : 3 101 410 o mesurés. Registre phyto officiel 2027 (phyto-register.js, oepp-codes.js : lus par les contrôles de conformité, synchrones) et traçabilité des corrections (phyto-revisions.js, appelé par state.js à chaque écriture), environ 25 Ko ; rappel du document unique (regulated-ops.js), aide, confidentialité, menus et rôles des six nouvelles fonctions, environ 21 Ko. Avant : relevé à 3 055 300 o (10.61.1) : crop-colors.js, table unique des couleurs de culture (deux copies retirées d’app.js et map.js). Avant : relevé à 3 053 400 o (10.61.0) : 3 053 262 o mesurés. Échéances d’entretien par opération (liste des engins), pastille des tas de bottes, RPG de la zone visible dans map.js, fins qui demandent un détail ; les écrans sont différés et app.js perd 2,9 ko (formulaire d’entretien sorti). Avant : relevé à 3 044 750 o (10.60.2) : 3 044 609 o mesurés. Onglet « Équipe » de Planning (team-work-ui.js : affichage dans la page, retour depuis Consignes & heures ; une ligne dans app.js) ; la grille reste différée (team-plan-ui.js). Avant : 3 043 500 o (10.60.0) : 3 043 351 o mesurés. Bouton « Planning équipe » de l’onglet Travaux et chargeur du planning (team-work-ui.js) ; grille et logique restent différées (team-plan-ui.js, team-plan.js). Avant : 3 042 500 o (10.57.1) : 3 042 139 o mesurés. Déclencheur de la fiche de compte et des réponses du support (app.js, ~200 o) ; account-presence.js reste différé. Avant : 3 042 000 o (10.55.0) : 3 041 xxx o mesurés. Entrées Demandes des clients et Mes prestataires (menus, action de parcelle, route #demandes), clé publique des notifications (config.js) et réception dans sw.js ; écrans différés (client-requests-ui.js). Demandes des clients d’une ETA : entrées (Clients, fiche client, accueil, action) et démarrage de l’écoute seulement si un lien est actif (app.js) ; écran, temps réel et page publique restent différés (client-requests-ui.js, demande.js). Avant : 3 038 500 o (10.54.0) : 3 038 410 o mesurés. Forfaits : vérification au lancement et après l’accueil (app.js, module pricing-ui.js différé). Avant (10.52.0) : 3 037 712 o mesurés. Repères colorés par type, filtrés (Tous, un type, Aucun), échéance des points « à faire » (map-points.js, lu par la carte dès son premier rendu), suppression des points « à faire » et formulaires (app.js). Avant : 3 029 000 o (10.51.2) : 3 028 307 o mesurés. Confirmation d’un repère sur la carte (épingle glissable, panneau de confirmation, apparition du point enregistré, « Précédent » de la pose en série : map.js, app.js) à la place de la fenêtre. Avant : 3 023 000 o (10.51.1) : 3 022 592 o mesurés. Vibration sur iPhone (interrupteur iOS 18, motion.js), tic au toucher des contrôles d’action (save-feedback.js), bouton « Partager » des repères ; le partage reste différé (places-share-ui.js). Avant : 3 019 000 o (10.51.0) : 3 018 006 o mesurés. Entrées Aide, Découverte, Support et Suggestions (menus, actions, Réglages) ; centre d’aide, Découverte, infographies et captures restent différés (help-center-ui.js, discovery-ui.js, help-art.js). Avant : 3 017 000 o (10.50.0) : 3 016 321 o mesurés. Déclencheur de la sélection multiple par appui long (selection-hold.js, ~3 Ko) ; barre d'actions, liste des points et partage restent différés (selection-ui.js, places-share-ui.js). Avant : 3 012 000 o (10.49.0) : 3 011 581 o mesurés. Onglet Planning, pose de points en série, gestionnaire de la recherche « partout » (l'index search-deep.js reste différé). Avant : 3 010 000 o (10.48.0) : 3 009 595 o mesurés. Style visuel « Épuré » (thème, réglages, préférence). Avant : 3 009 000 o (10.47.2) : 3 008 617 o mesurés. Index de cost-drift.js et des semis passés (accueil d'une grosse exploitation : 16 s → 0,25 s). Avant : 3 007 000 o (10.46.0) : 3 005 998 o mesurés. Sons d’interface (save-feedback), confirmation sur place et entrée en balayage (motion.js), libellés de boutons explicites, entrée « Offres et tarifs » des menus ; l’écran des tarifs (pricing.js, pricing-ui.js) reste différé. Avant : 3 001 500 o (10.44.0) : 3 000 995 o mesurés. Appli Marchés : déclaration dans le lanceur (apps.js), le catalogue de Plus et le menu profil ; ses écrans (markets-ui.js, forum-ui.js…) sont différés. Fiche RPG détaillée (rpg.js : groupes et catégories officiels), fiche cadastre complète et démarche du propriétaire particulier (map.js, basemaps.js), filtre et coloration « Aucune » : ouverts dès le toucher de la carte. Bâtiments (map-buildings.js) et propriétaires personnes morales (cadastre-owners.js) restent différés.
  staticGraphModules:258,   // 258 (10.62.0) : phyto-revisions.js (traçabilité des corrections, state.js), phyto-register.js et oepp-codes.js (registre officiel, contrôles de conformité) ; 255 (10.61.1) : crop-colors.js ; 254 (10.52.0) : map-points.js, couleurs et filtre des repères lus par la carte ; 253 (10.50.0) : selection-hold.js, déclencheur de la sélection par appui long ; 252 (intégration 10.42.0) : ndvi-advice.js, importé statiquement par satellite-ui.js ; 251 : 3 modules statiques de plus après la passe 2 (ajoutés par les accueils et les accroches de la refonte) ; 248 avant.    // 248 : +8 modules statiques de la passe 2 (app-refonte.js et ses 7 accroches app-refonte-<appli>.js, petits : homeHtml renvoie null tant que l’appli n’a pas de rendu) ; relevé de 240 à 248 pour l’accueil synchrone de renderSpace. 240 après l'unité réglementaire (reglementaire-refonte-space.js, importé par apps-ui.js ; le bouton « Règles et indicateurs » du registre passe aussi par reglementaire-refonte-registre.js) ; 239 après l'unité gestion (gestion-refonte-model.js, importé par apps-ui.js) ; 238 mesurés après l'unité matériel (2 modules ajoutés par app.js : materiel-refonte-model.js et materiel-refonte-ui.js) ; 236 avant.
  appJsBytes:433700,          // 10.62.15 : 433 305 o mesurés (accueil initial sorti dans onboarding-ui.js, une fonction morte retirée) ; avant, 439 600 o. 10.59.0 : 439 511 o mesurés (une ligne : chargement à la demande de site-links.js si l’adresse porte ?ouvrir=) ; 10.57.1 : 439 287 o mesurés (déclencheur différé de la fiche de compte et des réponses du support) ; 10.56.0 : 439 067 o mesurés (entrée « Piloter avec une IA » et reprise de la connexion MCP au lancement) ; 10.55.0 : 438 354 o mesurés (entrées des demandes des clients d’une ETA et de Mes prestataires) ; 10.54.0 : 436 612 o mesurés (vérification du forfait au lancement) ; mesuré 416 929 o auparavant
  designCssBytes:377400,  // 10.63.0 : 377 377 o mesurés (+3 Ko) : plan du jour, météo sur une ligne, confirmation illustrée ; quinze règles mortes de l’ancienne météo retirées. Avant, 374 350 o ; baissé (10.62.17) : 374 305 o mesurés, ancienne carte météo et mini-carte d’accueil retirées. Avant, 374 950 o ; relevé à 374 950 o (10.48.1) : 374 887 o mesurés, bouton principal à la couleur de l'appli, icônes d'appli en encre sombre, tuiles compactes sans débordement (« Réglementaire »). Avant : 374 150 o (10.47.2) : 374 101 o mesurés, content-visibility des lignes de #parcel-list au-delà de la 20e (liste de 500 parcelles ~35 % plus rapide). Avant : 374 000 o (10.46.0) : 373 681 o mesurés après le bloc des détails d'interface (accent du « + », flou de changement, chiffres alignés, pied de fenêtre) ; l'écran des tarifs a sa feuille différée pricing.css. Avant : relevé à 372 600 o le 2026-11-30 : 372 133 o mesurés après les prévisions de l’accueil style A (hook-a.css, 1 593 o) et la correction des tuiles de saisie ; marge de 467 o. // mesuré 364 754 o avant l'unité matériel (non touché : a.css est dans materiel-terroir.css) ; plafond relevé, à réduire par l'unité socle CSS      // mesuré 333 560 o avant la refonte ; 361 626 o après l’accueil refonte (A : Ce matin, agenda, repli ; décision utilisateur)
  cloneMs:60,                 // mesuré 6,3 ms (400 parcelles, 8 000 interventions)
  planMs:20                   // mesuré 1,6 ms
};

// Modules chargés avant le premier affichage : imports statiques seulement (les import() sont paresseux).
export function staticGraph(entry='app.js'){
  const seen=new Set();let bytes=0;
  const visit=rel=>{
    if(seen.has(rel))return;seen.add(rel);
    const src=read(rel);bytes+=Buffer.byteLength(src);
    for(const m of src.matchAll(/(?:^|[;\s}])(?:import|export)\s[^'"();]*?from\s*['"]\.\/([^'"]+\.js)['"]|(?:^|[;\s])import\s*['"]\.\/([^'"]+\.js)['"]/gm))visit(m[1]||m[2]);
  };
  visit(entry);
  return {modules:seen.size,bytes};
}

export function bigFarm(parcels=400,works=8000){
  const st=emptyState();
  for(let i=0;i<parcels;i++)st.parcelles.push({id:`p${i}`,name:`Parcelle ${i}`,area:5,geometry:{type:'Polygon',coordinates:[[[0,0],[1,0],[1,1],[0,1],[0,0]].map(([x,y])=>[x+i*0.001,y])]}});
  for(let i=0;i<works;i++)st.interventions.push({id:`w${i}`,parcelId:`p${i%parcels}`,type:'traitement',date:'2026-05-01',notes:'Passage de printemps, conditions correctes',products:[{name:'Produit A',dose:1}]});
  return st;
}
// Médiane de passes mesurées une à une : un pic de charge (tests en parallèle) ne fausse pas le seuil.
const bench=(fn,runs=10)=>{fn();const ts=[];for(let i=0;i<runs;i++){const t=performance.now();fn();ts.push(performance.now()-t);}ts.sort((a,b)=>a-b);return ts[Math.floor(runs/2)];};

test('budget : poids chargé au démarrage', ()=>{
  const g=staticGraph();
  assert.ok(g.bytes<=BUDGET.staticGraphBytes,`Graphe statique d’app.js : ${g.bytes} o > ${BUDGET.staticGraphBytes} o. Charger le nouveau module à la demande (lazy-modules.js) ou relever le seuil en le justifiant.`);
  assert.ok(g.modules<=BUDGET.staticGraphModules,`${g.modules} modules statiques > ${BUDGET.staticGraphModules}`);
  const app=fs.statSync(path.join(root,'app.js')).size;
  assert.ok(app<=BUDGET.appJsBytes,`app.js : ${app} o > ${BUDGET.appJsBytes} o`);
  const css=fs.statSync(path.join(root,'design-v3.css')).size;
  assert.ok(css<=BUDGET.designCssBytes,`design-v3.css : ${css} o > ${BUDGET.designCssBytes} o`);
});

test('budget : copie et empreintes de l’état sur une grosse exploitation', ()=>{
  const st=bigFarm();
  const cloneMs=bench(()=>structuredClone(st));
  const planMs=bench(()=>planCollections(st,null));
  assert.ok(cloneMs<=BUDGET.cloneMs,`Copie de l’état : ${cloneMs.toFixed(1)} ms > ${BUDGET.cloneMs} ms`);
  assert.ok(planMs<=BUDGET.planMs,`Empreintes des collections : ${planMs.toFixed(1)} ms > ${BUDGET.planMs} ms`);
});

test('budget : tous les modules du démarrage sont préchargés (index.html)', ()=>{
  assert.equal(currentBlock(read('index.html')),preloadBlock(root),'Bloc modulepreload périmé : node tools/modulepreload.mjs --write');
});
