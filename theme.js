// n° 32 : thème Auto / Clair / Sombre / Cabine de nuit (logique pure).
export const THEMES = [
  {id: 'system', label: 'Auto'},
  {id: 'light', label: 'Clair'},
  {id: 'dark', label: 'Sombre'},
  {id: 'night', label: 'Cabine de nuit'}
];
export function normalizeTheme(value) {
  return THEMES.some(item => item.id === value) ? value : 'system';
}
// Thème affiché : sombre ou non, et variante de nuit (luminosité réduite, rouges atténués).
// Refonte : le style 'champ' (Plein champ) est toujours sombre, sauf « Cabine de nuit » qui garde son effet.
export function resolveTheme(preference, systemDark = false, style = 'terroir') {
  const theme = normalizeTheme(preference);
  const champ = style === 'champ';
  const dark = champ || theme === 'dark' || theme === 'night' || (theme === 'system' && Boolean(systemDark));
  return {theme, dark, night: theme === 'night', style: champ ? 'champ' : 'terroir'};
}
// Couleur de la barre du navigateur, alignée sur le fond (--bg).
// Style Épuré (look 'epure') : parchemin #f5f5f7 en clair, noir en sombre.
export function themeColor({dark, night, style, look}) {
  if (!night && style !== 'champ' && look === 'epure') return dark ? '#000000' : '#f5f5f7';
  return night ? '#0a0d0b' : style === 'champ' ? '#0f1a14' : dark ? '#0f1411' : '#f7f5f0';
}
// Bascule rapide (palette de commandes) : clair ↔ sombre selon ce qui est affiché.
// Sous Plein champ, le thème est imposé sombre : la préférence ne bouge pas.
export function toggledTheme(preference, systemDark = false, style = 'terroir') {
  if (style === 'champ') return normalizeTheme(preference);
  return resolveTheme(preference, systemDark).dark ? 'light' : 'dark';
}
