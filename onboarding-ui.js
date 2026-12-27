// Arrivée (10.62.16) : le premier écran est la carte PAC (rpg-onboarding-ui.js). On donne sa commune, on touche ses
// parcelles ; le nom de l'exploitation se demande après, sur l'écran de fin. Le reste attend : les activités sont une
// étape de « Bien démarrer », les autres façons d'ajouter ses parcelles sont à un geste, la Découverte et la ferme
// d'exemple sont proposées sans être imposées. Module différé, contexte de app-context.js.
import {ctx} from './app-context.js';
import {activityChipsHtml, readActivityChips} from './activity-modules-ui.js';

const $ = selector => document.querySelector(selector);
const finish = () => ctx.store.setPreferences({onboardingComplete: true});
const openPacMap = () => ctx.lazy.run('rpgOnboarding', () => ctx.rpgOnboardingUI.open({commune: ctx.state().exploitation.commune || ''}));

export function openWelcome() {
  ctx.lazy.run('rpgOnboarding', () => {
    ctx.rpgOnboardingUI.open({commune: ctx.state().exploitation.commune || '', welcome: {
      links: '<div class="onboarding-links"><button type="button" class="text-button" data-action="open-demo">Ferme d’exemple</button><button type="button" class="text-button" data-onboarding="discovery">Voir la présentation</button></div>',
      leave: async commune => { if (commune) await ctx.store.setExploitation({commune}); await finish(); }
    }});
    $('[data-onboarding="discovery"]').onclick = () => { ctx.rpgOnboardingUI.dispose(); ctx.openDiscovery({first: true, onDone: openWelcome}); };
  });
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
