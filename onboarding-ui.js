// Arrivée (10.62.15) : un seul écran avant l'appli (nom et commune), puis la carte PAC. Le reste attend :
// les activités sont une étape de « Bien démarrer », les autres façons d'ajouter ses parcelles sont à un geste,
// la Découverte et la ferme d'exemple sont proposées sans être imposées. Module différé, contexte de app-context.js.
import {ctx} from './app-context.js';
import {activityChipsHtml, readActivityChips} from './activity-modules-ui.js';
import {escapeHtml as e} from './utils.js';

const $ = selector => document.querySelector(selector);
const finish = () => ctx.store.setPreferences({onboardingComplete: true});
const openPacMap = () => ctx.lazy.run('rpgOnboarding', () => ctx.rpgOnboardingUI.open({commune: ctx.state().exploitation.commune || ''}));

export function openWelcome() {
  const farm = ctx.state().exploitation;
  ctx.modal('Bienvenue dans Parcelles', 'Deux informations, puis vos parcelles sur la carte.',
    `<form id="onboarding-farm" class="form-grid" novalidate>
      <label class="span-2">Nom de l’exploitation<input name="nom" data-autofocus maxlength="120" value="${e(farm.nom === 'Mon exploitation' ? '' : farm.nom)}" placeholder="Mon exploitation" autocomplete="organization"></label>
      <label class="span-2">Commune<input name="commune" maxlength="120" value="${e(farm.commune || '')}" placeholder="Commune principale" autocomplete="address-level2"></label>
      <p class="form-note span-2">La carte s’ouvre ensuite sur cette commune : touchez vos parcelles PAC, elles sont ajoutées d’un coup, avec leur contour et leur surface.</p>
    </form>
    <div class="onboarding-links"><button type="button" class="text-button" data-action="open-demo">Explorer une ferme d’exemple</button><button type="button" class="text-button" data-onboarding="discovery">Voir la présentation</button></div>`,
    '<button class="button secondary" id="onboarding-skip">Plus tard</button><button class="button primary" id="onboarding-next">Retrouver mes parcelles</button>', 'small');
  const save = async () => {
    const v = Object.fromEntries(new FormData($('#onboarding-farm')));
    await ctx.store.setExploitation({nom: String(v.nom).trim() || 'Mon exploitation', commune: String(v.commune).trim()});
  };
  $('#onboarding-farm').onsubmit = event => { event.preventDefault(); $('#onboarding-next').click(); };
  $('#onboarding-skip').onclick = async () => { await save(); await finish(); ctx.closeModal(); };
  $('#onboarding-next').onclick = async () => { await save(); await finish(); openPacMap(); };
  $('[data-onboarding="discovery"]').onclick = async () => { await save(); ctx.openDiscovery({first: true, onDone: openWelcome}); };
}

/** Les autres chemins : ouverts depuis la carte PAC (« Autre méthode »). */
export function openChoices() {
  const choice = (attrs, title, detail, cls = '') => `<button class="choice-card${cls}" ${attrs}><strong>${title}</strong><small>${detail}</small></button>`;
  ctx.modal('Ajoutez vos parcelles', 'Depuis un fichier, un autre logiciel ou à la main.', `<div class="onboarding-choices">
      ${choice('data-action="open-telepac-import"', 'Depuis telepac', 'ZIP SHP de vos parcelles déclarées, guidé en 3 étapes')}
      ${choice('id="onboarding-import"', 'Importer un fichier', 'Excel, SHP, GeoJSON, CSV ou XML')}
      ${choice('data-action="open-history-import"', 'Je viens d’un autre logiciel', 'Mes Parcelles, Smag, Geofolia… parcelles et historique des travaux')}
      ${choice('id="onboarding-create"', 'Créer à la main', 'Saisir les informations puis dessiner sur la carte')}
      ${choice('data-action="open-demo"', 'Explorer une ferme d’exemple', 'Ferme fictive, à parcourir sans risque · vos données restent à part', ' choice-card-demo')}
    </div>`, '<button class="button secondary" data-action="close-modal">Plus tard</button><button class="button primary" id="onboarding-rpg">Carte PAC</button>', 'small');
  $('#onboarding-rpg').onclick = openPacMap;
  $('#onboarding-import').onclick = () => { ctx.closeModal(); $('#import-file-input').click(); };
  $('#onboarding-create').onclick = () => { ctx.closeModal(); ctx.openParcelForm(); };
}

/** n° 116 : « Que faites-vous sur l'exploitation ? ». Rien n'est coché d'avance : un choix, pas un tri. */
export function openActivities() {
  const prefs = ctx.state().preferences, chosen = prefs.activitiesChosenAt || Array.isArray(prefs.activeModules);
  ctx.modal('Que faites-vous sur l’exploitation ?', 'Parcelles n’affichera que les outils utiles. Vous pourrez changer d’avis dans Personnaliser.',
    `<div id="onboarding-activities">${activityChipsHtml(chosen ? prefs.activeModules : [])}</div>`,
    '<button class="button secondary" id="onboarding-activities-all">Tout afficher</button><button class="button primary" id="onboarding-activities-save">Enregistrer</button>', 'small');
  const root = $('#onboarding-activities');
  root.onclick = event => {
    const chip = event.target.closest('[data-activity]');
    if (chip) chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true'));
  };
  const save = async value => { await ctx.store.setPreferences({activeModules: value, activitiesChosenAt: Date.now()}); ctx.closeModal(); };
  $('#onboarding-activities-all').onclick = () => save('all');
  $('#onboarding-activities-save').onclick = () => { const value = readActivityChips(root); return save(value.length ? value : 'all'); }; // rien de coché : tout reste visible
}
