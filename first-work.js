// @ts-check
// « Qu'avez-vous fait hier ? » (10.68) : à la fin de l'arrivée par la carte PAC, les travaux de saison qui vont avec les
// cultures de la ferme. Logique pure ; la fenêtre est dans rpg-onboarding-ui.js, la saisie dans quick-work-ui.js.
import {normalize} from './utils.js';
import {workFitsCrop} from './quick-start.js';

const LIMIT = 3; // avec « Autre travail », deux rangées de deux
// Du plus courant au moins courant, par mois. Récolte et Fauche dépendent en plus de la culture (HARVEST).
const SEASON = [
  ['Fertilisation', 'Travail du sol', 'Traitement'], ['Fertilisation', 'Traitement', 'Semis', 'Travail du sol'],
  ['Semis', 'Fertilisation', 'Traitement', 'Travail du sol'], ['Semis', 'Traitement', 'Fertilisation', 'Travail du sol'],
  ['Traitement', 'Fauche', 'Semis', 'Fertilisation'], ['Fauche', 'Traitement', 'Récolte', 'Fertilisation'],
  ['Récolte', 'Fauche', 'Travail du sol', 'Traitement'], ['Récolte', 'Travail du sol', 'Fauche', 'Fertilisation'],
  ['Semis', 'Récolte', 'Travail du sol', 'Fauche', 'Fertilisation'], ['Semis', 'Récolte', 'Travail du sol', 'Traitement', 'Fertilisation'],
  ['Travail du sol', 'Récolte', 'Semis', 'Traitement', 'Fertilisation'], ['Travail du sol', 'Fertilisation', 'Traitement']
];
// Mois de récolte par famille de cultures ; une culture inconnue se récolte en été.
/** @type {[RegExp, number[]][]} */
const HARVEST = [[/mais|soja|tournesol|sorgho|betterave|pomme de terre|vigne/, [8, 9, 10, 11]], [/prairie|jachere|luzerne|trefle/, []], [/./, [6, 7, 8]]];

const live = list => (list || []).filter(item => item && !item.deletedAt);
const fields = state => live(state?.parcelles).filter(p => !p.archived);

/** @param {any} parcel @param {string} type @param {number} month */
function possible(parcel, type, month) {
  const crop = normalize(parcel.culture || '') || 'culture';
  if (!workFitsCrop(type, parcel.culture)) return false;
  return type !== 'Récolte' || Boolean(HARVEST.find(([pattern]) => pattern.test(crop))?.[1].includes(month));
}

/** @param {any} state @param {string} today date ISO */
export function firstWorkTypes(state, today) {
  const month = Number(String(today).slice(5, 7)), parcels = fields(state);
  const types = SEASON[month - 1].filter(type => parcels.some(p => possible(p, type, month)));
  // Une ferme tout en herbe n'a presque rien en hiver : le traitement (chardons, rumex) complète.
  for (const type of ['Fertilisation', 'Traitement']) if (types.length < 2 && !types.includes(type)) types.push(type);
  return types.slice(0, LIMIT);
}

/** Premier travail seulement : une ferme qui en a déjà noté un n'est plus interrogée. @param {any} state */
export const asksFirstWork = state => fields(state).length > 0 && !live(state?.interventions).length;
