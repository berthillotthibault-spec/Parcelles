import {cleanDataKeys} from './utils.js';
import {APP_VERSION, BUILD_ID, ENTITY_TYPES, clone, uid} from './utils.js';
import {assignableRoles, canMutate, normalizeRole, readFilters, roleCan, roleLabel} from './permissions.js';
import {ACCESS_END_MAX_DAYS, accessActive, accessEndWithinActor, accessLabel, assignableRolesFor, canLeave, canManageMember, canRevokeInvite, canSetAccessEnd, canTransferOwnership} from './team-roles.js';
import {canonicalData, queueStats, safeMergeEntity, sanitizeCloudError, syncRetryDelay} from './security.js';
import {syncBaseKey, threeWayMerge} from './sync-merge.js';
import {EVICTED_ATTACHMENTS_KEY} from './storage-care.js';
import {DEMO_WORKSPACE_ID} from './state.js';
// Réglages de facturation partagés et numéros (sync-exploitation.js) : chargés à la demande, hors du graphe de démarrage.
const exploitationSync=()=>import('./sync-exploitation.js');

// n° 118 : l’exploitation de démonstration n’est jamais envoyée au cloud.
export const DEMO_SYNC_MESSAGE='Mode démonstration : la synchronisation est coupée. Revenez à votre ferme pour synchroniser.';

const FIREBASE_VERSION='10.14.1';
export const CLOUD_ENTITY_TYPES=ENTITY_TYPES.filter(type=>!['syncConflicts','devices','members','assistantMessages','automationRuns','platformJobs','platformEvents'].includes(type));
const clean=value=>JSON.parse(JSON.stringify(value??null));
const emailKey=value=>String(value||'').trim().toLocaleLowerCase('fr');
// Heure serveur Firestore (Timestamp, {seconds,nanoseconds} ou nombre) en millisecondes ; null si absente.
export function serverMillis(value){
  if(value===null||value===undefined)return null;
  if(typeof value.toMillis==='function'){const ms=Number(value.toMillis());return Number.isFinite(ms)?ms:null;}
  if(typeof value==='number')return Number.isFinite(value)?value:null;
  if(typeof value.seconds==='number')return value.seconds*1000+Math.floor(Number(value.nanoseconds||0)/1e6);
  return null;
}
// n° 131 : auteur et heure de la version du cloud, pour l’écran de conflit (jamais de jeton ni d’uid).
export function conflictRemoteMeta(doc){if(!doc||typeof doc!=='object')return null;return {modifiedEmail:String(doc.modifiedEmail||'').slice(0,320),deviceId:String(doc.deviceId||'').slice(0,128),updatedAt:Number(doc.updatedAt)||null,serverUpdatedAt:serverMillis(doc.serverUpdatedAt)};}
const CURSOR_MARGIN_MS=5000;export const PAGE_SIZE=500;
// n° 137 : taille des lots d’écriture locale pendant une synchronisation (statuts de file, documents reçus).
export const SYNC_WRITE_BATCH=25;
// Lecture seule de l’état courant sans copie complète (repli sur une copie pour un magasin sans « state »).
const liveState=store=>store.state||store.snapshot();

// Firestore rejects directly nested arrays (GeoJSON coordinates, rasters).
// Only their transport representation changes; local records retain their shape.
const ARRAY_TAG='parcellesNestedArrayV1',OBJECT_TAG='parcellesEscapedObjectV1';
export function encodeCloudPayload(value){
  if(Array.isArray(value))return value.some(Array.isArray)?{[ARRAY_TAG]:JSON.stringify(value)}:value.map(encodeCloudPayload);
  if(value&&typeof value==='object'&&(Object.hasOwn(value,ARRAY_TAG)||Object.hasOwn(value,OBJECT_TAG)))return {[OBJECT_TAG]:JSON.stringify(value)};
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,encodeCloudPayload(v)]));
  return value;
}
/**
 * n° 20 (vague 12) : fiche à écrire pour une modification limitée à quelques champs (relevé de compteur de
 * l'opérateur terrain) : copie du serveur + ces champs locaux, updatedAt local et version supérieure aux deux.
 */
export function limitedCloudPayload(remotePayload,localPayload,fields){
  const base=JSON.parse(JSON.stringify(remotePayload??{})),local=localPayload||{};
  for(const field of fields)base[field]=local[field]===undefined?null:JSON.parse(JSON.stringify(local[field]));
  base.updatedAt=Number(local.updatedAt||Date.now());
  base.version=Math.max(Number(local.version||0),Number(base.version||0)+1);
  return base;
}
/** n° 20 : relevé de compteur plus haut que la valeur du serveur et que la base connue (le compteur ne fait que croître). */
export function limitedMeterAhead(remotePayload,localPayload,base,fields){
  if(fields.some(field=>field!=='currentMeter'))return false;
  const local=localPayload?.currentMeter,remote=remotePayload?.currentMeter,known=base?.currentMeter;
  return typeof local==='number'&&Number.isFinite(local)&&typeof remote==='number'&&local>remote&&(typeof known!=='number'||local>known);
}
// n° 5 : version du schéma (APP_VERSION) écrite dans chaque document cloud. Un document écrit par une version
// plus récente de Parcelles n'est ni appliqué ni écrasé : il reste en attente de la mise à jour de l'application.
// Seules les quelques versions qui suivent la nôtre sont crédibles : au-delà, la valeur est forgée (un membre qui écrit
// peut la poser) et le document suit le chemin normal, pour qu'il ne bloque ni curseurs ni envois en attente.
export const SCHEMA_LOOKAHEAD=3;
export const remoteSchemaVersion=doc=>Number(doc?.schemaVersion)||0;
export const isNewerRemoteSchema=doc=>{const v=remoteSchemaVersion(doc);return v>APP_VERSION&&v<=APP_VERSION+SCHEMA_LOOKAHEAD;};
// Curseurs après un lot avec des documents retenus : ils restent avant le plus ancien, pour être relus après la mise à jour.
export function heldCursor(cursor,last,held,key){const marks=held.map(item=>Number(item[key])||0).filter(Boolean);return marks.length?Math.max(last,Math.min(cursor,Math.min(...marks)-1)):(held.length&&key==='serverUpdatedAt'?Math.min(cursor,last):cursor);}
export function decodeCloudDocument(doc){
  if(!doc)return doc;
  if(doc.payloadEncoding!=='nested-arrays-v1')return {...doc,payload:cleanDataKeys(doc.payload)};
  // Seules les formes produites par encodeCloudPayload sont décodées : un objet échappé contient lui-même une
  // clé réservée, un tableau échappé contient un tableau, et la racine n'est jamais échappée. Sinon un payload
  // lu autrement par firestore.rules (farmKind '' ou objet) deviendrait ici une facture : document ignoré.
  const decode=(value,root=false)=>{
    if(Array.isArray(value))return value.map(v=>decode(v));
    if(value&&typeof value==='object'){
      const single=Object.keys(value).length===1;
      if(single&&typeof value[OBJECT_TAG]==='string'){if(root)throw new Error('Charge utile cloud invalide.');const result=JSON.parse(value[OBJECT_TAG]);if(!result||typeof result!=='object'||Array.isArray(result)||!(Object.hasOwn(result,OBJECT_TAG)||Object.hasOwn(result,ARRAY_TAG)))throw new Error('Objet cloud invalide.');return result;}
      if(single&&typeof value[ARRAY_TAG]==='string'){if(root)throw new Error('Charge utile cloud invalide.');const result=JSON.parse(value[ARRAY_TAG]);if(!Array.isArray(result)||!result.some(Array.isArray))throw new Error('Tableau cloud invalide.');return result;}
      return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,decode(v)]));
    }
    return value;
  };
  try{return {...doc,payload:cleanDataKeys(decode(doc.payload,true))};}
  catch(error){console.warn('[Parcelles] document cloud ignoré',doc.entityType,doc.entityId,error?.message);return {...doc,payload:null,invalidPayload:true};}
}

async function loadScript(src){
  if([...document.scripts].some(s=>s.src===src))return;
  await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=src;script.async=true;script.onload=resolve;script.onerror=()=>reject(new Error(`Impossible de charger ${src}`));document.head.append(script);});
}
async function ensureFirebase(){
  if(window.firebase?.auth&&window.firebase?.firestore&&window.firebase?.storage)return window.firebase;
  const base=`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
  await loadScript(`${base}/firebase-app-compat.js`);await loadScript(`${base}/firebase-auth-compat.js`);await loadScript(`${base}/firebase-firestore-compat.js`);await loadScript(`${base}/firebase-storage-compat.js`);
  return window.firebase;
}
function safeLocalGet(key,fallback=''){try{return localStorage.getItem(key)??fallback;}catch{return fallback;}}
function safeLocalSet(key,value){try{localStorage.setItem(key,value);return true;}catch{return false;}}
function localDeviceId(){const key='parcelles:device-id';let id=safeLocalGet(key);if(!id){id=uid('device');safeLocalSet(key,id);}return id;}
function defaultDeviceName(){const mobile=/iPhone|iPad|Android/i.test(navigator.userAgent||'');const platform=navigator.userAgentData?.platform||navigator.platform||'';return `${mobile?'Mobile':'Ordinateur'}${platform?` · ${platform}`:''}`;}
function connectionKind(){const c=navigator.connection||navigator.mozConnection||navigator.webkitConnection;return String(c?.type||c?.effectiveType||'unknown').toLowerCase();}

export class SyncService{
  constructor(store){
    this.store=store;this.status={configured:false,connected:false,message:'Synchronisation non configurée : les données restent sur cet appareil.'};
    this.user=null;this.db=null;this.auth=null;this.storage=null;this.member=null;this.workspace=null;this.deviceId=null;this.lastResult=null;this.syncPromise=null;
  }
  get demoActive(){return Boolean(this.store?.isDemo)||this.store?.workspaceId===DEMO_WORKSPACE_ID;}
  requireNotDemo(){if(this.demoActive)throw new Error(DEMO_SYNC_MESSAGE);}
  // n° 137 : accesseurs en lecture seule, sans copie complète de l’état (appelés plusieurs fois par opération envoyée).
  get workspaceId(){if(this.demoActive)return '';return liveState(this.store).preferences?.workspaceId||'';}
  get role(){const p=liveState(this.store).preferences||{};if(this.status.connected&&this.workspaceId)return this.member?.role||'viewer';if(p.syncEnabled&&p.workspaceId&&p.cloudRole)return p.cloudRole;return 'owner';}
  get roleName(){return roleLabel(this.role);}
  // n° 129 : périmètre de lecture des curseurs ('advisor' : requêtes bornées, 'all' : collection entière). Un curseur
  // avancé sous le périmètre conseiller a dépassé des documents jamais lus : s'il s'élargit (promotion), pull complet.
  get readScope(){return readFilters(this.role)?'advisor':'all';}
  get cursorScopeWidened(){return liveState(this.store).metadata?.syncCursorScopes?.[this.workspaceId]==='advisor'&&this.readScope==='all';}
  get syncCursor(){if(this.cursorScopeWidened)return 0;return Number(liveState(this.store).metadata?.syncCursors?.[this.workspaceId]||0);}
  // Curseur fondé sur l’heure du serveur (serverUpdatedAt) : 0 tant que la transition n’a pas eu lieu sur cet appareil.
  get serverCursor(){if(this.cursorScopeWidened)return 0;return Number(liveState(this.store).metadata?.syncServerCursors?.[this.workspaceId]||0);}
  firebaseSdk(){return this.firebase||(typeof window!=='undefined'?window.firebase:null)||null;}
  serverTimestamp(){return this.firebaseSdk()?.firestore?.FieldValue?.serverTimestamp?.()??null;}
  serverTimeAt(ms){return this.firebaseSdk()?.firestore?.Timestamp?.fromMillis?.(ms)??null;}
  can(capability){return roleCan(this.role,capability);}
  canWriteEntity(entity,action,farmKind,fields,{record=null,previous=null}={}){if(['preferences','assistantMessages','syncConflicts'].includes(entity))return true;return canMutate(this.role,{entity,action,farmKind,fields,record,previous,uid:this.user?.uid||'',email:this.user?.email||''});}
  queueSummary(){return queueStats(liveState(this.store).queue);}
  networkAllows({attachments=false,live=false}={}){const p=liveState(this.store).preferences,kind=connectionKind();if(!navigator.onLine)return false;if((p.syncWifiOnly||attachments&&p.syncAttachmentsWifiOnly||live&&p.syncLiveWifiOnly)&&['cellular','2g','3g','4g','5g'].includes(kind))return false;return true;}

  async init(){
    if(this.demoActive){this.reset(DEMO_SYNC_MESSAGE);return this.status;}
    const prefs=liveState(this.store).preferences;
    if(!prefs.syncEnabled){this.reset('Synchronisation désactivée.');return this.status;}
    const config=window.PARCELLES_FIREBASE_CONFIG;
    if(!config?.apiKey||!config?.projectId){this.reset('Synchronisation demandée, mais Firebase n’est pas configuré.',true);return this.status;}
    try{
      const firebase=await ensureFirebase();this.firebase=firebase;if(!firebase.apps?.length)firebase.initializeApp(config);
      this.auth=firebase.auth();this.db=firebase.firestore();this.storage=firebase.storage();try{this.db.settings({ignoreUndefinedProperties:true});}catch{}
      try{this.auth.languageCode='fr';}catch{}
      if(safeLocalGet('parcelles:auth-redirect'))await import('./sync-auth.js').then(m=>m.completeRedirect(this)).catch(()=>{});/* 10.53 : retour Google/Apple */
      this.user=this.auth.currentUser||await new Promise(resolve=>{let done=false;const stop=this.auth.onAuthStateChanged(user=>{if(done)return;done=true;stop();resolve(user);});setTimeout(()=>{if(!done){done=true;stop();resolve(this.auth.currentUser);}},2500);});
      if(!this.user){this.status={configured:true,connected:false,message:'Firebase configuré. Connectez-vous pour synchroniser.'};return this.status;}
      this.deviceId=localDeviceId();await this.refreshMembership();await this.heartbeat().catch(()=>{});
      this.status={configured:true,connected:Boolean(this.workspaceId&&this.member),message:this.workspaceId&&this.member?`Connecté · ${this.user.email||this.user.uid} · ${this.roleName}`:'Connecté au compte. Choisissez ou créez une exploitation cloud.'};return this.status;
    }catch(error){this.status={configured:true,connected:false,message:`Cloud indisponible : ${sanitizeCloudError(error)}`};return this.status;}
  }
  reset(message,configured=false){this.user=null;this.db=null;this.auth=null;this.storage=null;this.member=null;this.workspace=null;this.status={configured,connected:false,message};}

  // 10.53 : toute connexion finit ici (e-mail ci-dessous ; Google, Apple, clé d’accès : sync-auth.js, chargé à la demande).
  async afterSignIn(user,method){this.user=user;this.deviceId=localDeviceId();await this.refreshMembership();await this.heartbeat().catch(()=>{});await this.audit('sign-in','security',this.deviceId,{method});return this.init();}
  async signIn(email,password){this.requireNotDemo();if(!this.auth)await this.init();if(!this.auth)throw new Error('Firebase non configuré.');const result=await this.auth.signInWithEmailAndPassword(String(email).trim(),String(password));return this.afterSignIn(result.user,'e-mail');}
  async signUp(email,password){this.requireNotDemo();if(!this.auth)await this.init();if(!this.auth)throw new Error('Firebase non configuré.');if(String(password||'').length<8)throw new Error('Utilisez un mot de passe d’au moins 8 caractères.');const result=await this.auth.createUserWithEmailAndPassword(String(email).trim(),String(password));this.user=result.user;this.deviceId=localDeviceId();try{await result.user?.sendEmailVerification?.();this.verificationSent=true;}catch{this.verificationSent=false;}return this.init();}
  async signOut(){if(this.auth&&this.user)await this.audit('sign-out','security',this.deviceId||'');if(this.auth)await this.auth.signOut();this.user=null;this.member=null;this.workspace=null;await this.store.switchWorkspace?.('local');await this.store.setPreferences({workspaceId:'',cloudRole:null});this.status={configured:true,connected:false,message:'Déconnecté · espace local actif.'};return this.status;}

  async listWorkspaces(){if(!this.user||!this.db)return[];const snap=await this.db.collection('users').doc(this.user.uid).collection('workspaces').get();return snap.docs.map(doc=>({id:doc.id,...doc.data()})).sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'fr'));}
  async createWorkspace(name){this.requireNotDemo();if(!this.user||!this.db)throw new Error('Connectez-vous d’abord.');const seed=this.store.snapshot(),ref=this.db.collection('workspaces').doc(),workspace={name:String(name||'Mon exploitation').trim()||'Mon exploitation',ownerUid:this.user.uid,createdAt:Date.now(),updatedAt:Date.now()};const batch=this.db.batch();batch.set(ref,workspace);batch.set(ref.collection('members').doc(this.user.uid),{uid:this.user.uid,email:emailKey(this.user.email),role:'owner',joinedAt:Date.now(),displayName:this.user.displayName||''});batch.set(this.db.collection('users').doc(this.user.uid).collection('workspaces').doc(ref.id),{workspaceId:ref.id,name:workspace.name,role:'owner',updatedAt:Date.now()});await batch.commit();await this.store.switchWorkspace?.(ref.id,{seed,name:workspace.name});await this.store.setPreferences({workspaceId:ref.id,syncEnabled:true});await this.refreshMembership();await this.heartbeat().catch(()=>{});await this.audit('workspace-create','workspace',ref.id,{localIsolation:true});return ref.id;}
  async selectWorkspace(id){this.requireNotDemo();const target=String(id||'').trim();if(!target)throw new Error('Exploitation cloud invalide.');const list=await this.listWorkspaces();const ws=list.find(item=>item.id===target);await this.store.switchWorkspace?.(target,{name:ws?.name||''});await this.store.setPreferences({workspaceId:target,syncEnabled:true});await this.refreshMembership();await this.heartbeat().catch(()=>{});return this.workspace;}

  async refreshMembership(){this.member=null;this.workspace=null;const id=this.workspaceId;if(!this.user||!this.db)return;if(!id){this.status={configured:true,connected:false,message:'Compte connecté. Choisissez ou créez une exploitation cloud.'};return;}const [workspaceRead,member]=await Promise.all([this.db.collection('workspaces').doc(id).get().catch(error=>({error})),this.db.collection('workspaces').doc(id).collection('members').doc(this.user.uid).get()]);if(member.exists&&!accessActive(member.data())){this.status={configured:true,connected:false,accessEnded:true,message:`${accessLabel(member.data())} : demandez au propriétaire de prolonger votre accès. Vos données locales restent sur cet appareil.`};return;}if(workspaceRead.error)throw workspaceRead.error;const workspace=workspaceRead;if(!workspace.exists||!member.exists){await this.store.setPreferences({workspaceId:'',cloudRole:null});this.status={configured:true,connected:false,message:'Accès à cette exploitation cloud introuvable.'};return;}this.workspace={id,...workspace.data()};this.member={id:this.user.uid,...member.data()};const previousRole=this.store.snapshot().preferences.cloudRole;await this.store.setPreferences({cloudRole:this.member.role||'viewer'});if(previousRole&&previousRole!==(this.member.role||'viewer'))this.db.collection('users').doc(this.user.uid).collection('workspaces').doc(id).set({role:this.member.role||'viewer',updatedAt:Date.now()},{merge:true}).catch(()=>{});this.status={configured:true,connected:true,message:`Connecté · ${this.user.email||this.user.uid} · ${roleLabel(this.member.role||'viewer')}`};}

  // Phase 6 : forfait déclaré de l'exploitation (aucun paiement), écrit par le propriétaire seul (firestore.rules : validSubscription).
  async setSubscription(sub){this.requireNotDemo();if(!this.db||!this.workspaceId||this.member?.role!=='owner')throw new Error('Seul le propriétaire de l’exploitation choisit le forfait.');const subscription={...sub,declaredBy:this.user.uid};await this.db.collection('workspaces').doc(this.workspaceId).update({subscription,updatedAt:Date.now()});this.workspace={...this.workspace,subscription};await this.audit('subscription-declare','workspace',this.workspaceId,{plan:subscription.plan,cycle:subscription.cycle}).catch(()=>{});return subscription;}
  async listMembers(){if(!this.db||!this.workspaceId)return[];const ref=this.db.collection('workspaces').doc(this.workspaceId).collection('members');if(readFilters(this.role)){const d=await ref.doc(this.user?.uid||'').get();return d.exists?[{id:d.id,...d.data()}]:[];}const snap=await ref.get();return snap.docs.map(d=>({id:d.id,...d.data()}));}
  async listDevices(){if(!this.db||!this.workspaceId)return[];const ref=this.db.collection('workspaces').doc(this.workspaceId).collection('devices');if(readFilters(this.role)){if(!this.deviceId)return[];const d=await ref.doc(this.deviceId).get();return d.exists?[{id:d.id,...d.data()}]:[];}const snap=await ref.orderBy('lastSeen','desc').limit(50).get();return snap.docs.map(d=>({id:d.id,...d.data()}));}
  async listActivity(limit=50){if(!this.db||!this.workspaceId||readFilters(this.role))return[];const snap=await this.db.collection('workspaces').doc(this.workspaceId).collection('audit').orderBy('createdAt','desc').limit(limit).get();return snap.docs.map(d=>({id:d.id,...d.data(),createdAt:serverMillis(d.data().createdAt)||0}));}

  async heartbeat(){if(!this.user||!this.db||!this.workspaceId)return;this.deviceId=this.deviceId||localDeviceId();const stamp=this.serverTimestamp();await this.db.collection('workspaces').doc(this.workspaceId).collection('devices').doc(this.deviceId).set({deviceId:this.deviceId,name:String(safeLocalGet('parcelles:device-name')||defaultDeviceName()).slice(0,120),userId:this.user.uid,email:emailKey(this.user.email),lastSeen:Date.now(),build:BUILD_ID,userAgent:String(navigator.userAgent||'').slice(0,300),...(stamp?{serverSeenAt:stamp}:{})},{merge:true});}
  // Décalage d’horloge de l’appareil : heure serveur posée par le heartbeat, comparée au milieu de l’aller-retour.
  // deviceOffsetMs > 0 : l’appareil avance ; < 0 : il retarde. Un échec de lecture n’interrompt pas la synchronisation.
  async measureClockOffset(){
    const t0=Date.now();await this.heartbeat();const t1=Date.now();
    if(!this.user||!this.db||!this.workspaceId||!this.serverTimestamp())return null;
    try{
      const snap=await this.db.collection('workspaces').doc(this.workspaceId).collection('devices').doc(this.deviceId).get(),server=serverMillis(snap.data()?.serverSeenAt);
      if(server===null)return null;
      this.clockSkew={deviceOffsetMs:Math.round((t0+t1)/2-server),uncertaintyMs:Math.max(0,Math.round((t1-t0)/2)),measuredAt:Date.now()};return this.clockSkew;
    }catch{return null;}
  }
  async renameDevice(name){const value=String(name||'').trim();if(!value)throw new Error('Nom requis.');if(!safeLocalSet('parcelles:device-name',value))throw new Error('Impossible d’enregistrer le nom de l’appareil localement.');await this.heartbeat();await this.audit('device-rename','device',this.deviceId,{name:value});}
  async removeDeviceRecord(deviceId){if(!this.db||!this.workspaceId)throw new Error('Cloud indisponible.');const devices=await this.listDevices(),device=devices.find(x=>x.id===deviceId);if(!device)throw new Error('Appareil introuvable.');if(device.userId!==this.user?.uid&&!this.can('manage-members'))throw new Error('Droit insuffisant.');await this.db.collection('workspaces').doc(this.workspaceId).collection('devices').doc(deviceId).delete();await this.audit('device-remove','device',deviceId,{note:'Suppression de la fiche appareil uniquement ; ne révoque pas la session Firebase distante.'});}

  async createInvite(email,role='editor',{memberExpiresAt=null}={}){this.requireTeamOnline();if(!assignableRolesFor(this.role).length)throw new Error('Seuls le propriétaire et les responsables peuvent inviter des membres.');const target=emailKey(email);if(!target||!target.includes('@'))throw new Error('Adresse email invalide.');if(!assignableRoles().includes(role))throw new Error('Rôle invalide.');if(!assignableRolesFor(this.role).includes(role))throw new Error(`Votre grade ne permet pas d’inviter un ${roleLabel(role).toLocaleLowerCase('fr')}.`);const token=[...crypto.getRandomValues(new Uint32Array(4))].map(n=>n.toString(36)).join('').slice(0,28),invite={workspaceId:this.workspaceId,workspaceName:this.workspace?.name||'Parcelles',email:target,role,createdBy:this.user.uid,createdAt:Date.now(),expiresAt:Date.now()+7*86400000};if(memberExpiresAt!==null&&memberExpiresAt!==undefined){const end=Number(memberExpiresAt);if(!(end>Date.now())||end>Date.now()+ACCESS_END_MAX_DAYS*86400000)throw new Error('Date de fin d’accès invalide.');invite.memberExpiresAt=end;}const beyond=accessEndWithinActor(this.member?.memberExpiresAt,invite.memberExpiresAt??null);if(beyond)throw new Error(beyond);await this.db.collection('invites').doc(token).set(invite);await this.audit('invite-create','member',target,{role,...(invite.memberExpiresAt?{memberExpiresAt:invite.memberExpiresAt}:{})});return{token,...invite};}
  async acceptInvite(token){this.requireNotDemo();if(!this.user||!this.db)throw new Error('Connectez-vous avant d’accepter une invitation.');const ref=this.db.collection('invites').doc(String(token||'').trim()),snap=await ref.get();if(!snap.exists)throw new Error('Invitation introuvable ou expirée.');const invite=snap.data();if(invite.expiresAt<Date.now())throw new Error('Cette invitation a expiré.');if(!accessActive(invite))throw new Error('La période d’accès prévue par cette invitation est déjà terminée.');if(emailKey(invite.email)!==emailKey(this.user.email))throw new Error('Cette invitation est destinée à une autre adresse email.');if(!assignableRoles().includes(invite.role))throw new Error('Invitation invalide : rôle non attribuable. Demandez une nouvelle invitation au propriétaire.');if(this.user?.uid&&invite.workspaceId){const existing=await this.db.collection('workspaces').doc(invite.workspaceId).collection('members').doc(this.user.uid).get().catch(()=>null);if(existing?.exists)throw new Error('Vous êtes déjà membre de cette exploitation.');}const ws=this.db.collection('workspaces').doc(invite.workspaceId),member=ws.collection('members').doc(this.user.uid),userWs=this.db.collection('users').doc(this.user.uid).collection('workspaces').doc(invite.workspaceId);const batch=this.db.batch();batch.set(member,{uid:this.user.uid,email:emailKey(this.user.email),role:invite.role,joinedAt:Date.now(),inviteToken:ref.id,...(invite.memberExpiresAt?{memberExpiresAt:invite.memberExpiresAt}:{})});batch.set(userWs,{workspaceId:invite.workspaceId,name:invite.workspaceName||'Parcelles',role:invite.role,updatedAt:Date.now()});batch.delete(ref);await batch.commit();await this.store.switchWorkspace?.(invite.workspaceId,{name:invite.workspaceName||'Parcelles'});await this.store.setPreferences({workspaceId:invite.workspaceId,syncEnabled:true});await this.refreshMembership();await this.heartbeat();await this.audit('invite-accept','member',this.user.uid);return this.workspace;}
  // Équipe et autorisations : mêmes règles que firestore.rules (team-roles.js), vérifiées ici pour refuser tôt.
  requireTeamOnline(){if(!this.db||!this.workspaceId||!this.user)throw new Error('Exploitation cloud indisponible.');if(typeof navigator!=='undefined'&&navigator.onLine===false)throw new Error('Hors connexion : la gestion de l’équipe reprendra au retour du réseau.');}
  async memberRecord(uidValue){const snap=await this.db.collection('workspaces').doc(this.workspaceId).collection('members').doc(String(uidValue||'')).get();if(!snap.exists)throw new Error('Membre introuvable.');return{id:snap.id,...snap.data()};}
  async updateMemberRole(uidValue,role){this.requireTeamOnline();if(uidValue===this.user.uid)throw new Error('Vous ne pouvez pas modifier votre propre grade.');if(!assignableRoles().includes(role))throw new Error('Rôle invalide.');const target=await this.memberRecord(uidValue);if(!canManageMember(this.role,target.role))throw new Error('Votre grade ne permet pas de gérer ce membre.');if(!assignableRolesFor(this.role).includes(role))throw new Error(`Votre grade ne permet pas d’attribuer le grade ${roleLabel(role)}.`);const ref=this.db.collection('workspaces').doc(this.workspaceId).collection('members').doc(uidValue);await ref.set({role,updatedAt:Date.now(),updatedBy:this.user.uid},{merge:true});await this.audit('member-role','member',uidValue,{role,previousRole:normalizeRole(target.role),email:target.email||''});}
  async removeMember(uidValue){this.requireTeamOnline();if(uidValue===this.user.uid)throw new Error('Pour partir, utilisez « Quitter l’exploitation ».');const target=await this.memberRecord(uidValue);if(!canManageMember(this.role,target.role))throw new Error('Votre grade ne permet pas de retirer ce membre.');await this.db.collection('workspaces').doc(this.workspaceId).collection('members').doc(uidValue).delete();await this.audit('member-remove','member',uidValue,{role:normalizeRole(target.role),email:target.email||''});}
  async listInvites(){if(!this.db||!this.workspaceId||!assignableRolesFor(this.role).length)return[];const snap=await this.db.collection('invites').where('workspaceId','==',this.workspaceId).get();return snap.docs.map(d=>({token:d.id,...d.data()}));}
  async revokeInvite(token){this.requireTeamOnline();const ref=this.db.collection('invites').doc(String(token||'').trim()),snap=await ref.get();if(!snap.exists)throw new Error('Invitation introuvable ou déjà utilisée.');const invite=snap.data();if(invite.workspaceId!==this.workspaceId||!canRevokeInvite(this.role,invite.role))throw new Error('Votre grade ne permet pas de révoquer cette invitation.');await ref.delete();await this.audit('invite-revoke','member',invite.email||'',{role:invite.role});}
  // Départ volontaire : le journal est écrit avant (après, on n’est plus membre). Les données de cet appareil restent en local.
  async leaveWorkspace(){this.requireTeamOnline();if(!canLeave(this.role))throw new Error('Le propriétaire doit d’abord transférer la propriété avant de quitter l’exploitation.');const id=this.workspaceId,uidValue=this.user.uid;await this.audit('member-leave','member',uidValue,{role:normalizeRole(this.role)});await this.db.collection('workspaces').doc(id).collection('members').doc(uidValue).delete();await this.db.collection('users').doc(uidValue).collection('workspaces').doc(id).delete().catch(()=>{});this.member=null;this.workspace=null;await this.store.switchWorkspace?.('local');await this.store.setPreferences({workspaceId:'',cloudRole:null});this.status={configured:true,connected:false,message:'Vous avez quitté l’exploitation · espace local actif.'};return id;}
  // Transfert atomique : ownerUid, nouveau propriétaire et ancien propriétaire rétrogradé responsable dans un seul lot.
  // n° 129 : fin d'accès d'un membre (ms), ou null pour un accès illimité. Même contrôle que firestore.rules.
  async updateMemberAccessEnd(uidValue,memberExpiresAt){this.requireTeamOnline();if(uidValue===this.user.uid)throw new Error('Vous ne pouvez pas modifier votre propre accès.');const target=await this.memberRecord(uidValue);if(!canSetAccessEnd(this.role,target.role))throw new Error('Votre grade ne permet pas de gérer ce membre.');const end=memberExpiresAt===null||memberExpiresAt===undefined?null:Number(memberExpiresAt);if(end!==null&&(!(end>Date.now())||end>Date.now()+ACCESS_END_MAX_DAYS*86400000))throw new Error('Date de fin d’accès invalide.');const beyond=accessEndWithinActor(this.member?.memberExpiresAt,end);if(beyond)throw new Error(beyond);const FieldValue=this.firebaseSdk()?.firestore?.FieldValue;if(end===null&&!FieldValue?.delete)throw new Error('Suppression de la date indisponible.');const ref=this.db.collection('workspaces').doc(this.workspaceId).collection('members').doc(uidValue);await ref.set({memberExpiresAt:end===null?FieldValue.delete():end,updatedAt:Date.now(),updatedBy:this.user.uid},{merge:true});await this.audit('member-access-end','member',uidValue,{role:normalizeRole(target.role),email:target.email||'',memberExpiresAt:end});}
  async transferOwnership(uidValue,confirmEmail){this.requireTeamOnline();const target=await this.memberRecord(uidValue);if(target.memberExpiresAt)throw new Error('Retirez d’abord la date de fin d’accès de ce membre avant de lui transférer la propriété.');if(!canTransferOwnership(this.role,target.role,{self:uidValue===this.user.uid}))throw new Error('Seul le propriétaire peut transférer la propriété à un autre membre.');if(!target.email||emailKey(confirmEmail)!==emailKey(target.email))throw new Error('L’adresse saisie ne correspond pas au nouveau propriétaire.');const ws=this.db.collection('workspaces').doc(this.workspaceId),members=ws.collection('members'),at=Date.now(),batch=this.db.batch();batch.update(ws,{ownerUid:uidValue,updatedAt:at});batch.set(members.doc(uidValue),{role:'owner',updatedAt:at,updatedBy:this.user.uid},{merge:true});batch.set(members.doc(this.user.uid),{role:'manager',updatedAt:at,updatedBy:this.user.uid},{merge:true});await batch.commit();await this.db.collection('users').doc(this.user.uid).collection('workspaces').doc(this.workspaceId).set({role:'manager',updatedAt:at},{merge:true}).catch(()=>{});await this.refreshMembership();await this.audit('ownership-transfer','member',uidValue,{role:'owner',email:target.email||'',previousOwner:this.user.uid});}

  async audit(action,entity='',entityId='',details=null){if(!this.db||!this.workspaceId||!this.user||liveState(this.store).preferences?.securityAuditEnabled===false)return;try{await this.db.collection('workspaces').doc(this.workspaceId).collection('audit').add({action,entity,entityId,userId:this.user.uid,email:emailKey(this.user.email),deviceId:this.deviceId||'',build:BUILD_ID,details:details?clean(details):null,createdAt:this.serverTimestamp()});}catch{}}
  remoteRef(entity,entityId){return this.db.collection('workspaces').doc(this.workspaceId).collection('data').doc(`${entity}__${entityId}`);}
  // updatedAt reste la date métier (horloge de l’appareil) ; serverUpdatedAt est posée par le serveur et sert au curseur.
  async writeRemoteEntity(entity,entityId,payload,action='update'){const safe=clean(payload),stamp=this.serverTimestamp(),doc={entityType:entity,entityId,payload:encodeCloudPayload(safe),payloadEncoding:'nested-arrays-v1',version:Number(safe?.version||0),updatedAt:Number(safe?.updatedAt||safe?.deletedAt||Date.now()),deletedAt:safe?.deletedAt||null,modifiedBy:this.user.uid,modifiedEmail:emailKey(this.user.email),deviceId:this.deviceId||'',build:BUILD_ID,schemaVersion:APP_VERSION,action};if(stamp)doc.serverUpdatedAt=stamp;if(this.schemaFieldRefused)delete doc.schemaVersion;const ref=this.remoteRef(entity,entityId);
    // Règles cloud pas encore redéployées (elles refusent la clé schemaVersion) : un essai sans elle, retenu pour la session.
    try{await ref.set(doc,{merge:false});}catch(error){if(error?.code!=='permission-denied'||!('schemaVersion' in doc))throw error;const {schemaVersion,...older}=doc;try{await ref.set(older,{merge:false});}catch{throw error;}this.schemaFieldRefused=true;console.warn('[Parcelles] Règles Firestore antérieures à schemaVersion : redéployez firestore.rules.');}}
  // Le document distant a-t-il changé depuis le dernier pull ? Heure serveur quand elle est connue (document et curseur),
  // sinon l’ancienne règle (horloge des appareils). Une écriture de cet appareil, dernière en date, n’est pas un changement distant.
  remoteChangedSinceLastPull(remoteData,lastSyncAt){
    const remoteServer=serverMillis(remoteData?.serverUpdatedAt),cursor=this.serverCursor;
    if(remoteServer!==null&&cursor>1)return remoteServer>cursor&&!(remoteData.modifiedBy===this.user?.uid&&remoteData.deviceId===(this.deviceId||''));
    return Number(remoteData?.updatedAt||0)>Number(lastSyncAt||0);
  }

  // Réglages de facturation partagés, numéros et transfert : logique dans sync-exploitation.js (chargé à la demande ;
  // resolveInvoicingConflict, planTransfer et transferLocalData s'appellent depuis ce module).
  async syncInvoicingSettings(){return (await exploitationSync()).syncInvoicingSettings(this);}
  async claimInvoiceNumber(entityId,record){return (await exploitationSync()).claimInvoiceNumber(this,entityId,record);}
  async bootstrapWorkspace(){if(!this.db||!this.workspaceId||this.syncCursor>0)return{seeded:0,remoteEmpty:false};if(readFilters(this.role))return{seeded:0,remoteEmpty:false};const ref=this.db.collection('workspaces').doc(this.workspaceId).collection('data'),probe=await ref.limit(1).get();if(!probe.empty)return{seeded:0,remoteEmpty:false};if(!this.can('write'))return{seeded:0,remoteEmpty:true};let seeded=0;const snapshot=this.store.snapshot();for(const type of CLOUD_ENTITY_TYPES){if(!this.canWriteEntity(type,'create'))continue;for(const entity of(snapshot[type]||[])){if(!entity?.id)continue;await this.writeRemoteEntity(type,entity.id,entity,'bootstrap');await this.saveBase(type,entity);seeded++;}}if(seeded)await this.audit('bootstrap','workspace',this.workspaceId,{seeded});return{seeded,remoteEmpty:true};}

  // n° 137 : pendant pushPending, les statuts sont gardés en mémoire (queueStatusBuffer) puis appliqués
  // en une seule mutation par lot ; hors envoi, chaque statut est appliqué tout de suite comme avant.
  async markQueueDone(id){await this.setQueueStatus({id,status:'done'});}
  async markQueueConflict(id){await this.setQueueStatus({id,status:'conflict'});}
  // Opération refusée par le rôle : l'état « error » la rend visible (file d'envoi, compteur) au lieu de la marquer « faite ».
  async markQueueRejected(id,message){await this.setQueueStatus({id,status:'error',message:String(message||'Refusé par le rôle.'),at:Date.now()});}
  async markQueueFailure(id,error){const message=sanitizeCloudError(error);await this.setQueueStatus({id,status:'failure',message,at:Date.now()});return message;}
  async setQueueStatus(update){if(Array.isArray(this.queueStatusBuffer)){this.queueStatusBuffer.push(update);return;}await this.applyQueueStatuses([update]);}
  // Applique les statuts en attente ; en cas d’échec d’enregistrement ils restent en mémoire pour une nouvelle tentative.
  async flushQueueStatuses(){const buffer=this.queueStatusBuffer;if(!buffer?.length)return;const lot=buffer.slice();await this.applyQueueStatuses(lot);buffer.splice(0,lot.length);}
  async applyQueueStatuses(updates){
    if(!updates?.length)return;
    const labels={done:'Opération synchronisée.',conflict:'Opération en conflit.',failure:'Échec temporaire de synchronisation.',error:'Opération refusée par le rôle.'};
    await this.store.mutate(updates.length===1?labels[updates[0].status]:'Opérations synchronisées.',state=>{
      const p=state.preferences||{},max=Math.max(1,Number(p.syncRetryMax||5)),base=Math.max(5,Number(p.syncRetryBaseSeconds||15));
      for(const update of updates){
        const item=state.queue.find(q=>q.id===update.id);if(!item)continue;
        if(update.status==='failure'){item.attempts=Number(item.attempts||0)+1;item.lastError=update.message;item.lastAttemptAt=update.at;item.nextRetryAt=update.at+syncRetryDelay(item.attempts,base);item.status=item.attempts>=max?'error':'pending';}
        else{item.status=update.status;item.lastError=update.status==='error'?(update.message||null):null;item.nextRetryAt=0;}
      }
    },{queue:false,log:false,bypassPermissions:true});
  }
  async retryFailed(){await this.store.mutate('Nouvelle tentative de synchronisation.',state=>{for(const item of state.queue){if(item.status==='error'){item.status='pending';item.attempts=0;item.lastError=null;item.nextRetryAt=0;}}},{queue:false,log:false,bypassPermissions:true});}
  async createConflict(entity,entityId,local,remote,remoteDoc=null,suggested=null){const exists=this.store.list('syncConflicts').find(c=>c.status==='open'&&c.entity===entity&&c.entityId===entityId);if(exists)return exists;const suggestion=suggested||safeMergeEntity(local,remote);return this.store.upsert('syncConflicts',{entity,entityId,local:clone(local),remote:clone(remote),remoteMeta:conflictRemoteMeta(remoteDoc),suggestedMerge:suggestion.canMerge?suggestion.merged:null,conflictFields:suggestion.conflicts,...(suggestion.threeWay?{autoFields:suggestion.autoFields,mergeMode:'three-way'}:{}),status:'open',detectedAt:Date.now()},{label:'Conflit de synchronisation détecté.',queue:false});}

  // n° 134 : base de fusion = dernière version connue identique des deux côtés. Jamais bloquante.
  baseKey(entity,entityId){return syncBaseKey(this.workspaceId,entity,entityId);}
  async loadBase(entity,entityId){try{return (await this.store.storage?.syncBaseGet?.(this.baseKey(entity,entityId)))??null;}catch{return null;}}
  async saveBase(entity,payload){if(!payload?.id)return;try{await this.store.storage?.syncBasePut?.(this.baseKey(entity,payload.id),clean(payload));}catch{}}
  // Fusion à trois voies quand la base est connue ; sinon l’ancienne fusion sûre (valeurs vides complétées).
  async suggestMerge(entity,entityId,local,remote){const base=await this.loadBase(entity,entityId),three=base?threeWayMerge(base,clean(local),clean(remote)):null;return three?{...three,threeWay:true}:{...safeMergeEntity(local,remote),threeWay:false};}

  async pushPending(){
    const snapshot=this.store.snapshot(),now=Date.now(),pending=snapshot.queue.filter(item=>item.status==='pending'&&Number(item.nextRetryAt||0)<=now);let sent=0,conflicts=0,merged=0,errors=0,waiting=snapshot.queue.filter(item=>item.status==='pending'&&Number(item.nextRetryAt||0)>now).length;
    if(!this.can('sync')||this.demoActive)return{sent,conflicts,merged,errors,waiting};
    // n° 137 : statuts accumulés, une mutation par lot de SYNC_WRITE_BATCH, puis le reste en fin de boucle (même après une erreur).
    this.queueStatusBuffer=[];
    try{for(const operation of pending){
      try{
        if(!CLOUD_ENTITY_TYPES.includes(operation.entity)){await this.markQueueDone(operation.id);continue;}const queuedLocal=this.store.get?.(operation.entity,operation.entityId,{includeDeleted:true}),farmKind=operation.payload?.farmKind??queuedLocal?.farmKind;if(!this.canWriteEntity(operation.entity,operation.action,farmKind,operation.fields,{record:queuedLocal||operation.payload||null})){await this.markQueueRejected(operation.id,`Refusé par le rôle « ${this.roleName} » : ${operation.entity} ne peut pas être envoyé. Demandez à un responsable de rétablir la modification.`);continue;}
        const localEntity=this.store.get(operation.entity,operation.entityId,{includeDeleted:true});const localPayload=localEntity||operation.payload||{id:operation.entityId,deletedAt:Date.now()};const remote=await this.remoteRef(operation.entity,operation.entityId).get(),remoteData=remote.exists?decodeCloudDocument(remote.data()):null;
        if(remoteData&&isNewerRemoteSchema(remoteData)){this.flagNewerSchema([{entityType:operation.entity,entityId:operation.entityId,schemaVersion:remoteSchemaVersion(remoteData)}]);continue;}
        // n° 20 (vague 12) : rôle limité à quelques champs (relevé de compteur de l'opérateur terrain) : seuls ces champs
        // partent, posés sur la fiche du serveur (firestore.rules refuse tout autre changement), puis la copie locale s'aligne.
        // Facture ou devis : numéro réservé en ligne avant l’envoi (un numéro déjà pris ailleurs bloque cette fiche, visiblement).
        if(operation.entity==='integrationImports'){const claim=await this.claimInvoiceNumber(operation.entityId,localPayload);if(!claim.ok){await this.markQueueRejected(operation.id,claim.message);errors++;continue;}}
        if(Array.isArray(operation.fields)&&operation.fields.length&&!this.canWriteEntity(operation.entity,operation.action,farmKind)){
          if(!remoteData?.payload||remoteData.deletedAt||remoteData.payload.deletedAt)throw new Error('Fiche absente du cloud : un responsable doit d’abord la synchroniser.');
          // Relevé concurrent : un autre appareil a changé ces champs depuis le dernier pull (base de fusion, sinon copie locale).
          // Un compteur plus haut que celui du serveur et que la base reste un relevé valable ; sinon conflit, rien n'est écrasé.
          if(this.remoteChangedSinceLastPull(remoteData,snapshot.metadata.lastSyncAt)){const base=await this.loadBase(operation.entity,operation.entityId),same=(a,b)=>canonicalData(a??null)===canonicalData(b??null);const concurrent=operation.fields.filter(field=>!same(remoteData.payload[field],localPayload[field])&&(!base||!same(remoteData.payload[field],base[field])));if(concurrent.length&&!limitedMeterAhead(remoteData.payload,localPayload,base,concurrent)){await this.createConflict(operation.entity,operation.entityId,localPayload,remoteData.payload,remoteData,{canMerge:false,merged:null,conflicts:concurrent});await this.markQueueConflict(operation.id);conflicts++;continue;}}
          const limited=limitedCloudPayload(remoteData.payload,localPayload,operation.fields);
          await this.writeRemoteEntity(operation.entity,operation.entityId,limited,operation.action);await this.saveBase(operation.entity,limited);await this.store.applyRemote(operation.entity,limited,{expectedQueueId:operation.id});await this.markQueueDone(operation.id);await this.audit(operation.action,operation.entity,operation.entityId);sent++;continue;
        }
        if(remoteData?.payload&&this.remoteChangedSinceLastPull(remoteData,snapshot.metadata.lastSyncAt)&&canonicalData(remoteData.payload)!==canonicalData(clean(localPayload))){const suggestion=await this.suggestMerge(operation.entity,operation.entityId,localPayload,remoteData.payload);if(snapshot.preferences.syncAutoMerge!==false&&suggestion.canMerge){await this.writeRemoteEntity(operation.entity,operation.entityId,suggestion.merged,'auto-merge');await this.saveBase(operation.entity,suggestion.merged);await this.store.applyRemote(operation.entity,suggestion.merged,{expectedQueueId:operation.id});await this.markQueueDone(operation.id);await this.audit('auto-merge',operation.entity,operation.entityId);sent++;merged++;continue;}await this.createConflict(operation.entity,operation.entityId,localPayload,remoteData.payload,remoteData,suggestion);await this.markQueueConflict(operation.id);conflicts++;continue;}
        await this.writeRemoteEntity(operation.entity,operation.entityId,localPayload,operation.action);await this.saveBase(operation.entity,localPayload);await this.markQueueDone(operation.id);await this.audit(operation.action,operation.entity,operation.entityId);sent++;
      }catch(error){await this.markQueueFailure(operation.id,error);errors++;}
      if(this.queueStatusBuffer.length>=SYNC_WRITE_BATCH)await this.flushQueueStatuses();
    }}finally{try{await this.flushQueueStatuses();}finally{this.queueStatusBuffer=null;}}
    return{sent,conflicts,merged,errors,waiting};
  }

  // n° 129 : requêtes de lecture bornées au périmètre du rôle (readFilters) ; sans restriction, la collection entière.
  // Le conseiller / technicien n'a le droit de lire que ces périmètres : une requête plus large serait refusée en bloc.
  scopedQueries(ref){const filters=readFilters(this.role);return filters?filters.map(conds=>conds.reduce((q,[field,op,value])=>q.where(field,op,value),ref)):[ref];}
  async collectScoped(ref,build){const docs=[];for(const q of this.scopedQueries(ref)){const next=await this.collectDocs(build(q));if(docs.length+next.length>20000)throw new Error('Synchronisation suspendue : lot de fiches trop volumineux.');docs.push(...next);}return docs;}
  async collectDocs(query){const docs=[];let lastDocument=null;while(true){const snap=await (lastDocument?query.startAfter(lastDocument):query).get();if(docs.length+snap.docs.length>20000)throw new Error('Synchronisation suspendue : trop de fiches pour ce lot. Les données locales sont conservées.');docs.push(...snap.docs);if(snap.docs.length<PAGE_SIZE)break;lastDocument=snap.docs[snap.docs.length-1];}return docs;}

  // Deux lectures complémentaires :
  // - curseur serveur (serverUpdatedAt > dernier curseur serveur) : insensible à l’horloge des appareils ;
  // - ancien curseur (updatedAt, horloge des appareils) : documents écrits par des versions pas encore à jour.
  // Premier passage à l’heure serveur sur cet appareil : l’ancien curseur repart de zéro une fois (pull complet),
  // ce qui rattrape aussi les documents manqués autrefois à cause d’une horloge en retard.
  async pullRemote(){
    this.requireNotDemo();
    const last=this.syncCursor,serverLast=this.serverCursor,scope=this.readScope,data=this.db.collection('workspaces').doc(this.workspaceId).collection('data');
    const serverReady=Boolean(this.serverTimeAt(0)),transition=serverReady&&serverLast<=0;
    const legacyDocs=await this.collectScoped(data,q=>q.where('updatedAt','>',transition?0:Math.max(0,last-CURSOR_MARGIN_MS)).orderBy('updatedAt','asc').limit(PAGE_SIZE));
    const serverDocs=serverReady?await this.collectScoped(data,q=>q.where('serverUpdatedAt','>',this.serverTimeAt(Math.max(0,serverLast-CURSOR_MARGIN_MS))).orderBy('serverUpdatedAt','asc').limit(PAGE_SIZE)):[];
    let cursor=last,serverCursor=serverLast;
    for(const doc of legacyDocs)cursor=Math.max(cursor,Number(doc.data()?.updatedAt)||0);
    // Le curseur serveur ne s’appuie que sur la lecture ordonnée par serverUpdatedAt (aucun trou possible).
    for(const doc of serverDocs)serverCursor=Math.max(serverCursor,serverMillis(doc.data()?.serverUpdatedAt)||0);
    if(transition)serverCursor=Math.max(serverCursor,1);
    // Un même document lu deux fois n’est traité qu’une fois (version la plus récente, lue en dernier).
    const docs=new Map();for(const doc of [...legacyDocs,...serverDocs])docs.set(doc.id,doc);
    const applied=await this.applyPulledDocs([...docs.values()],{last,serverLast});
    if(!applied.held.length)this.newerSchema=null;
    return{...applied,cursor:heldCursor(cursor,last,applied.held,'updatedAt'),serverCursor:heldCursor(serverCursor,serverLast,applied.held,'serverUpdatedAt'),scope};
  }

  // Chemin d’application commun au pull et au temps réel (n° 136) : fusion à trois voies, conflits, applyRemote.
  // changes : ce qui a réellement changé ici (pour le toast et le liseré), avec l’état local d’avant.
  flagNewerSchema(held){const version=Math.max(...held.map(item=>item.schemaVersion),this.newerSchema?.version||0);this.newerSchema={version,count:held.length,at:Date.now()};try{this.onNewerSchema?.(this.newerSchema);}catch{}}
  async applyPulledDocs(docList,{last=this.syncCursor,serverLast=this.serverCursor}={}){
    let pulled=0,conflicts=0,merged=0;const changes=[],held=[],rejected=[];
    // n° 137 : les documents à appliquer sont regroupés (un seul enregistrement et un seul rendu par lot) ;
    // la suite (base de fusion, réécriture fusionnée, compteurs) n’a lieu qu’une fois le lot réellement appliqué.
    let batch=[];
    const flush=async()=>{
      if(!batch.length)return;const lot=batch;batch=[];
      const items=lot.map(({type,entity,expectedQueueId})=>({type,entity,expectedQueueId}));
      const results=await this.store.applyRemoteMany(items);
      // Une fiche distante invalide (contrôle de state.js) est écartée et journalisée : elle ne bloque plus le pull
      // ni le curseur, donc les autres fiches (clients, animaux, séjours…) arrivent quand même.
      for(let index=0;index<lot.length;index++){const result=results[index]||{};if(result.error){rejected.push({entityType:lot[index].type,entityId:lot[index].entity?.id??null,message:String(result.error.message||result.error).slice(0,300)});continue;}if(result.applied)await lot[index].onApplied();}
    };
    const apply=(type,entity,expectedQueueId,onApplied)=>{batch.push({key:`${type}:${entity.id}`,type,entity,expectedQueueId,onApplied});return batch.length>=SYNC_WRITE_BATCH?flush():null;};
    try{
    for(const doc of docList){
      const remote=decodeCloudDocument(doc.data());
      if(!CLOUD_ENTITY_TYPES.includes(remote.entityType)||!remote.payload?.id)continue;
      if(isNewerRemoteSchema(remote)){held.push({entityType:remote.entityType,entityId:remote.entityId,schemaVersion:remoteSchemaVersion(remote),updatedAt:Number(remote.updatedAt)||0,serverUpdatedAt:serverMillis(remote.serverUpdatedAt)||0});continue;}
      // Une même fiche déjà en attente dans le lot : on l’applique d’abord pour comparer à la bonne copie locale.
      if(batch.some(item=>item.key===`${remote.entityType}:${remote.entityId}`||item.key===`${remote.entityType}:${remote.payload.id}`))await flush();
      // Retry failures and unresolved conflicts are still unsent local edits.
      const p=liveState(this.store).queue.find(q=>['pending','error','conflict'].includes(q.status)&&q.entity===remote.entityType&&q.entityId===remote.entityId);
      const local=this.store.get(remote.entityType,remote.entityId,{includeDeleted:true});
      const differs=canonicalData(clean(local||p?.payload))!==canonicalData(clean(remote.payload));
      // Fraîcheur serveur et version identifient le successeur, sans comparer deux horloges clientes.
      const remoteServer=serverMillis(remote.serverUpdatedAt),fresh=remoteServer!==null&&remoteServer>serverLast;
      const datedBeforeLocal=Boolean(local)&&Number(remote.updatedAt||0)<Number(local.updatedAt||0);
      const successor=Boolean(local)&&Number(remote.payload.version||remote.version||0)>Number(local.version||0);
      const canWrite=this.canWriteEntity(remote.entityType,'update');
      const ambiguous=!p&&fresh&&local&&differs&&!successor&&canWrite;
      if((p&&differs)||(last===0&&local&&differs&&canWrite)||ambiguous){
        const suggestion=await this.suggestMerge(remote.entityType,remote.entityId,local||p?.payload,remote.payload);
        if(liveState(this.store).preferences?.syncAutoMerge!==false&&suggestion.canMerge){
          await apply(remote.entityType,suggestion.merged,p?.id||null,async()=>{if(canWrite)await this.writeRemoteEntity(remote.entityType,remote.entityId,suggestion.merged,'auto-merge');await this.saveBase(remote.entityType,canWrite?suggestion.merged:remote.payload);merged++;pulled++;changes.push({entityType:remote.entityType,entityId:remote.entityId,before:local||null,after:suggestion.merged,modifiedBy:remote.modifiedBy||'',modifiedEmail:remote.modifiedEmail||'',deviceId:remote.deviceId||'',action:remote.action||'update',merged:true});});
          continue;
        }
        await this.createConflict(remote.entityType,remote.entityId,local||p?.payload,remote.payload,remote,suggestion);conflicts++;continue;
      }
      // Copie locale déjà identique : rien à écrire (évite un enregistrement complet par document relu).
      if(local&&!differs){await this.saveBase(remote.entityType,remote.payload);continue;}
      if(!local||(remoteServer===null&&!datedBeforeLocal)||(!p&&fresh&&(successor||!canWrite))){
        await apply(remote.entityType,remote.payload,p?.id||null,async()=>{await this.saveBase(remote.entityType,remote.payload);pulled++;changes.push({entityType:remote.entityType,entityId:remote.entityId,before:local||null,after:remote.payload,modifiedBy:remote.modifiedBy||'',modifiedEmail:remote.modifiedEmail||'',deviceId:remote.deviceId||'',action:remote.action||'update'});});
      }
    }
    await flush();
    }catch(error){
      // Ce qui a déjà été lu et validé n’est pas perdu : le lot en attente est appliqué avant de signaler l’erreur.
      try{await flush();}catch(flushError){console.warn('[Parcelles] application du lot distant impossible.',flushError);}
      throw error;
    }
    if(changes.length)try{this.onRemoteChanges?.(changes);}catch{}
    if(held.length)this.flagNewerSchema(held);
    if(rejected.length){try{this.store.log?.('sync-rejected',`${rejected.length} fiche${rejected.length>1?'s':''} reçue${rejected.length>1?'s':''} du cloud écartée${rejected.length>1?'s':''} (données invalides).`,{items:rejected.slice(0,20)});}catch{}}
    return{pulled,conflicts,merged,changes,held,rejected};
  }

  // Temps réel (n° 136) : documents dont serverUpdatedAt dépasse le curseur serveur. Ne fait rien si une
  // synchronisation complète est en cours (elle relira ces documents) ; avance le curseur serveur ensuite.
  liveQuery(){if(!this.db||!this.workspaceId)return null;const from=this.serverTimeAt(Math.max(0,this.serverCursor-CURSOR_MARGIN_MS));if(!from)return null;const build=q=>q.where('serverUpdatedAt','>',from).orderBy('serverUpdatedAt','asc'),ref=this.db.collection('workspaces').doc(this.workspaceId).collection('data');return readFilters(this.role)?this.scopedQueries(ref).map(build):build(ref);}
  async applyLiveDocs(docs){
    if(this.syncPromise||!docs?.length||this.serverCursor<=0)return{pulled:0,conflicts:0,merged:0,changes:[],skipped:true};
    const own=doc=>{const d=doc.data?.()||{};return d.modifiedBy===this.user?.uid&&d.deviceId===(this.deviceId||'');};
    const serverLast=this.serverCursor;let serverCursor=serverLast;
    for(const doc of docs)serverCursor=Math.max(serverCursor,serverMillis(doc.data?.()?.serverUpdatedAt)||0);
    const result=await this.applyPulledDocs(docs.filter(doc=>!own(doc)),{serverLast});
    serverCursor=heldCursor(serverCursor,serverLast,result.held||[],'serverUpdatedAt');
    if(serverCursor>serverLast&&this.workspaceId){const ws=this.workspaceId;await this.store.mutate('Modifications reçues en direct.',state=>{state.metadata.syncServerCursors={...(state.metadata.syncServerCursors||{}),[ws]:Math.max(serverCursor,Number(state.metadata.syncServerCursors?.[ws]||0))};},{queue:false,log:false,bypassPermissions:true});}
    return result;
  }

  // Télécharge la copie cloud d’une pièce jointe (vérification avant libération, rechargement à la demande).
  async fetchCloudBlob(entity){
    if(!this.storage||!entity?.cloudPath)throw new Error('Copie cloud indisponible.');
    const url=await this.storage.ref(entity.cloudPath).getDownloadURL(),response=await fetch(url);
    if(!response.ok)throw new Error(`Téléchargement refusé (${response.status}).`);
    return response.blob();
  }

  async syncAttachmentBlobs(){
    const prefs=liveState(this.store).preferences;if(!this.storage||!prefs.syncAttachments)return{uploaded:0,downloaded:0,attachmentErrors:0,attachmentsDeferred:false};if(!this.networkAllows({attachments:true}))return{uploaded:0,downloaded:0,attachmentErrors:0,attachmentsDeferred:true};
    // n° 135 : les pièces libérées volontairement de l’appareil ne sont pas retéléchargées d’office.
    const evicted=new Set((await this.store.storage.get(EVICTED_ATTACHMENTS_KEY).catch(()=>null))||[]);
    let uploaded=0,downloaded=0,attachmentErrors=0;for(const type of ['photos','documents'])for(const entity of this.store.list(type)){try{const localBlob=await this.store.storage.blobGet(entity.id);if(localBlob&&!entity.cloudPath&&this.canWriteEntity(type,'update')){const path=`workspaces/${this.workspaceId}/attachments/${type}/${entity.id}`,ref=this.storage.ref(path);await ref.put(localBlob,{contentType:localBlob.type||entity.mime||'application/octet-stream',customMetadata:{entityId:entity.id,entityType:type}});const updated={...entity,cloudPath:path,cloudSyncedAt:Date.now(),updatedAt:Date.now(),version:Number(entity.version||0)+1};await this.store.applyRemote(type,updated);await this.writeRemoteEntity(type,entity.id,updated,'attachment');await this.saveBase(type,updated);uploaded++;}else if(!localBlob&&entity.cloudPath&&!evicted.has(entity.id)){const url=await this.storage.ref(entity.cloudPath).getDownloadURL(),response=await fetch(url);if(response.ok){await this.store.storage.blobPut(entity.id,await response.blob());downloaded++;}}}catch{attachmentErrors++;}}
    return{uploaded,downloaded,attachmentErrors,attachmentsDeferred:false};
  }

  async _sync({force=false}={}){
    this.requireNotDemo();
    if(!force&&Number(liveState(this.store).metadata.syncBackoffUntil||0)>Date.now())throw new Error('Synchronisation automatique temporairement différée après un échec réseau.');
    if(!this.status.connected||!this.user||!this.db||!this.workspaceId)throw new Error('Synchronisation indisponible : compte et exploitation cloud requis.');if(!this.networkAllows())throw new Error('Synchronisation différée par le réglage réseau.');
    await this.refreshMembership();if(!this.member)throw new Error('Vous n’êtes plus membre de cette exploitation.');await this.measureClockOffset();
    try{
      const bootstrap=await this.bootstrapWorkspace(),pushed=await this.pushPending(),pulled=await this.pullRemote(),settings=await this.syncInvoicingSettings().catch(error=>({error:sanitizeCloudError(error)})),attachments=await this.syncAttachmentBlobs(),completedAt=Date.now();
      await this.store.mutate('Synchronisation terminée.',state=>{for(const conflict of state.syncConflicts||[]){if(conflict.status==='open'&&canonicalData(conflict.local)===canonicalData(conflict.remote)){conflict.status='resolved';conflict.resolution='identical';conflict.resolvedAt=completedAt;for(const item of state.queue){if(item.status==='conflict'&&item.entity===conflict.entity&&item.entityId===conflict.entityId){item.status='pending';item.nextRetryAt=0;}}}}state.metadata.lastSyncAt=completedAt;state.metadata.lastSyncError=null;state.metadata.syncFailureCount=0;state.metadata.syncBackoffUntil=null;state.metadata.syncCursors=state.metadata.syncCursors||{};state.metadata.syncCursors[this.workspaceId]=pulled.cursor;state.metadata.syncServerCursors={...(state.metadata.syncServerCursors||{}),[this.workspaceId]:pulled.serverCursor};state.metadata.syncCursorScopes={...(state.metadata.syncCursorScopes||{}),[this.workspaceId]:pulled.scope};if(this.clockSkew)state.metadata.clockSkew=clone(this.clockSkew);state.queue=state.queue.filter(item=>item.status!=='done');},{queue:false,log:false,bypassPermissions:true});
      const {changes:_changes,...pulledSummary}=pulled;this.lastResult={...bootstrap,...pushed,...pulledSummary,...attachments,settings,at:completedAt,queue:this.queueSummary()};return this.lastResult;
    }catch(error){const message=sanitizeCloudError(error);await this.store.mutate('Synchronisation interrompue.',state=>{state.metadata.lastSyncError=message;state.metadata.syncFailureCount=Number(state.metadata.syncFailureCount||0)+1;state.metadata.syncBackoffUntil=Date.now()+syncRetryDelay(Math.min(8,state.metadata.syncFailureCount),15);},{queue:false,log:false,bypassPermissions:true});await this.audit('sync-error','sync',this.workspaceId,{message});throw new Error(message);}
  }
  async sync(options={}){if(this.syncPromise)return this.syncPromise;this.syncPromise=this._sync(options).finally(()=>{this.syncPromise=null;});return this.syncPromise;}
}
