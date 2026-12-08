// @ts-check
// 10.49 : recherche « partout ». Logique pure (testable sous Node) : couches de la carte, sections des
// paramètres et réglages ciblés, chacun avec sa destination précise. « cadastre » ouvre la carte, la feuille
// Couches, et met en évidence l'interrupteur du cadastre.
import {normalize} from './utils.js';

/**
 * Destinations : `layer:<sélecteur CSS dans la feuille Couches>` ou `settings:<texte du filtre des Paramètres>`.
 * [mots-clés, libellé, description, destination, icône]
 * @type {ReadonlyArray<readonly [string, string, string, string, string]>}
 */
export const DEEP_TARGETS = Object.freeze([
  ['cadastre limites sections numeros reference cadastrale ign', 'Afficher le cadastre', 'Carte › Couches', 'layer:[data-ly="cadastre"]', 'layers'],
  ['opacite cadastre transparence', 'Opacité du cadastre', 'Carte › Couches › Cadastre', 'layer:[data-ly="cadastre"]', 'layers'],
  ['batiments cadastre contours', 'Bâtiments du cadastre', 'Carte › Couches', 'layer:[data-ly="buildings"]', 'layers'],
  ['rpg pac registre parcellaire graphique ilots voisins', 'Parcelles PAC/RPG', 'Carte › Couches', 'layer:[data-ly="rpg"]', 'layers'],
  ['fond de carte photo aerienne ortho ign', 'Fond Photo IGN', 'Carte › Couches › Fond de carte', 'layer:[data-ly="base"][data-value="ign-photo"]', 'layers'],
  ['fond de carte plan ign routes chemins lieux dits', 'Fond Plan IGN', 'Carte › Couches › Fond de carte', 'layer:[data-ly="base"][data-value="ign-plan"]', 'layers'],
  ['fond de carte satellite esri image', 'Fond Satellite', 'Carte › Couches › Fond de carte', 'layer:[data-ly="base"][data-value="satellite"]', 'layers'],
  ['fond de carte osm openstreetmap', 'Fond OpenStreetMap', 'Carte › Couches › Fond de carte', 'layer:[data-ly="base"][data-value="osm"]', 'layers'],
  ['colorer couleur carte culture etat legende', 'Colorer la carte', 'Carte › Couches › Colorer par', 'layer:[data-ly="color"]', 'layers'],
  ['ndvi vigueur satellite sentinel tendance', 'Vigueur (NDVI) sur la carte', 'Carte › Couches › Colorer par', 'layer:[data-ly="color"][data-value="ndvi"]', 'layers'],
  ['cours d eau bcae bande tampon riviere ruisseau', 'Cours d’eau BCAE', 'Carte › Couches › Réglementaire', 'layer:[data-reg="bcae"]', 'layers'],
  ['hydrographie bd topo riviere eau fosse', 'Hydrographie', 'Carte › Couches › Réglementaire', 'layer:[data-reg="hydro"]', 'layers'],
  ['natura 2000 habitats sic zsc environnement', 'Natura 2000 – habitats', 'Carte › Couches › Réglementaire', 'layer:[data-reg="natura-sic"]', 'layers'],
  ['natura 2000 oiseaux zps environnement', 'Natura 2000 – oiseaux', 'Carte › Couches › Réglementaire', 'layer:[data-reg="natura-zps"]', 'layers'],
  ['zones vulnerables nitrates directive azote zv', 'Zones vulnérables nitrates', 'Carte › Couches › Réglementaire', 'layer:[data-reg="zv"]', 'layers'],
  ['pentes relief denivele erosion', 'Pentes agricoles', 'Carte › Couches › Réglementaire', 'layer:[data-reg="pentes"]', 'layers'],
  ['photos geolocalisees images carte', 'Photos sur la carte', 'Carte › Couches', 'layer:[data-ly="photos"]', 'layers'],
  ['noms etiquettes parcelles carte libelles', 'Noms des parcelles sur la carte', 'Carte › Couches', 'layer:[data-ly="labels"]', 'layers'],
  ['imprimer plan a4 pdf carte papier', 'Imprimer un plan', 'Carte › Couches', 'layer:[data-plan="open"]', 'layers'],
  ['rendement cartes rendement satellite agricole', 'Satellite agricole et rendement', 'Carte › Couches', 'layer:details.ly-more', 'layers'],
  ['theme sombre clair auto nuit cabine apparence affichage mode', 'Thème : Auto, Clair, Sombre, Cabine de nuit', 'Paramètres › Affichage', 'settings:affichage', 'settings'],
  ['grands boutons texte agrandi contraste confort lisible', 'Grands boutons et texte plus lisible', 'Paramètres › Affichage', 'settings:confort', 'settings'],
  ['exploitation nom commune siege latitude longitude adresse', 'Nom et commune de l’exploitation', 'Paramètres › Exploitation', 'settings:exploitation', 'settings'],
  ['operateur par defaut chauffeur', 'Opérateur par défaut', 'Paramètres › Exploitation', 'settings:opérateur', 'settings'],
  ['prix carburant gazole gnr fioul litre', 'Prix du carburant', 'Paramètres › Exploitation', 'settings:carburant', 'settings'],
  ['accueil cartes blocs ecran d accueil', 'Blocs de l’accueil', 'Paramètres › Accueil', 'settings:accueil', 'settings'],
  ['itineraire gps navigation waze google plans', 'Application d’itinéraire', 'Paramètres › Carte', 'settings:itinéraire', 'settings'],
  ['meteo jours prevision 7 14 seuil vent pluie', 'Prévisions et seuils météo', 'Paramètres › Météo', 'settings:météo', 'settings'],
  ['ecran veille allume gps localisation terrain', 'Écran allumé et GPS', 'Paramètres › Terrain', 'settings:terrain', 'settings'],
  ['synchronisation cloud sauvegarde automatique', 'Sauvegarde et synchronisation', 'Paramètres › Données', 'settings:synchronisation', 'settings'],
  ['assistant ia intelligence artificielle voix endpoint', 'Assistant et voix', 'Paramètres › Assistant', 'settings:assistant', 'settings'],
  ['satellite configuration connexion etat worker', 'Connexion satellite', 'Paramètres › Connexions', 'settings:satellite', 'settings']
]);

/** Index au format de spotlight.js (matchCommands) : action commune `search-goto`, destination dans `goto`. */
export function buildDeepIndex(targets = DEEP_TARGETS) {
  return targets.map(([keywords, label, description, goto, iconName]) => ({
    label, action: 'search-goto', goto, description, icon: iconName, kind: 'deep',
    text: normalize(`${label} ${keywords} ${description}`)
  }));
}

/** Découpe une destination : {kind:'layer'|'settings', value}. Destination inconnue : null. @param {string} goto */
export function parseGoto(goto) {
  const match = /^(layer|settings):(.+)$/.exec(String(goto || ''));
  return match ? {kind: match[1], value: match[2]} : null;
}
