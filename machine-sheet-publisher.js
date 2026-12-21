import {validSheetPage} from './machine-sheet-page.js';

export async function publishQrPage(user, request, {
  endpoint = globalThis.PARCELLES_PASSKEY_ENDPOINT, fetchImpl = globalThis.fetch
} = {}) {
  const base = String(endpoint || '').replace(/\/+$/, '');
  if (!base) throw new Error('La publication de fiches QR nécessite le serveur de publication.');
  if (!validSheetPage(request?.page)) throw new Error('Fiches QR invalides ou trop volumineuses.');
  const idToken = await user.getIdToken();
  let response;
  try {
    response = await fetchImpl(`${base}/sheets/publish`, {method: 'POST', credentials: 'omit',
      referrerPolicy: 'no-referrer', headers: {'content-type': 'application/json'}, body: JSON.stringify({...request, idToken})});
  } catch {
    throw Object.assign(new Error('Publication non confirmée. Vérifiez le QR avant de réessayer.'), {uncertain:true});
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok !== true || data.token !== request.token) {
    throw Object.assign(new Error(data.error || 'Publication non confirmée. Vérifiez le QR avant de réessayer.'), {status: response.status, uncertain:response.ok || response.status>=500 || response.status===408});
  }
  return data;
}
