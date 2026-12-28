import assert from 'node:assert/strict';
import {test,mock,after} from 'node:test';
import {readFileSync} from 'node:fs';

class Target extends EventTarget{}
const preference=new Target();preference.matches=false;
globalThis.matchMedia=()=>preference;
const {finishBoot,BOOT_FADE_MS:FADE,BOOT_HURRY_MS:HURRY}=await import('./motion.js');
mock.timers.enable({apis:['setTimeout','Date'],now:1000});
mock.method(performance,'now',()=>Date.now());
function fixture(elapsed=0){
  let removed=false,released=false,focused=false;
  const bar={setAttribute(){},firstElementChild:{style:{}}};
  const root={dataset:{startedAt:performance.now()-elapsed},querySelector:s=>s==='[role="progressbar"]'?bar:{},contains:()=>true,remove(){removed=true;},animate(frames,options){let complete;const finished=new Promise(resolve=>complete=resolve),timer=setTimeout(complete,options.duration);return {finished,cancel(){clearTimeout(timer);complete();}};}};
  globalThis.document={activeElement:root,querySelector:()=>null,getElementById:id=>id==='app-boot'?root:id==='main'?{focus(){focused=true;}}:{removeAttribute(){released=true;}}};
  return {get removed(){return removed;},get released(){return released;},get focused(){return focused;}};
}
async function tick(ms){mock.timers.tick(ms);await Promise.resolve();await Promise.resolve();}

test('default startup opens as soon as the app is ready: short signature catch-up, then the fade, without a click',async()=>{
  const view=fixture(),done=finishBoot();
  await tick(0);assert.equal(view.released,true,'the app is usable from the start of the exit');assert.equal(view.focused,true);assert.equal(view.removed,false);
  await tick(HURRY);await tick(FADE-1);assert.equal(view.removed,false);
  await tick(1);await done;assert.equal(view.removed,true);
});
test('an explicit 3.5 second choice is honoured, fade included',async()=>{
  const view=fixture(),done=finishBoot({duration:3500});
  await tick(3500-FADE-1);assert.equal(view.released,false);await tick(1);assert.equal(view.released,true);
  await tick(FADE-1);assert.equal(view.removed,false);await tick(1);await done;assert.equal(view.removed,true);
});
test('a custom shorter duration also opens automatically',async()=>{
  const view=fixture(),done=finishBoot({duration:1200});await tick(1200-FADE-1);assert.equal(view.released,false);await tick(1);assert.equal(view.released,true);await tick(FADE);await done;assert.equal(view.removed,true);
});
test('slow real initialization receives no extra presentation delay',async()=>{
  const view=fixture(5000),done=finishBoot({duration:3500});await tick(0);assert.equal(view.released,true);await tick(FADE);await done;assert.equal(view.removed,true);
});
test('reduced motion skips the delay and reacts to live preference changes',async()=>{
  preference.matches=true;const initial=fixture();await finishBoot({duration:3500});assert.equal(initial.removed,true);
  preference.matches=false;const live=fixture(),done=finishBoot({duration:3500});preference.matches=true;const event=new Event('change');event.matches=true;preference.dispatchEvent(event);await done;assert.equal(live.removed,true);preference.matches=false;
});
after(()=>{mock.timers.reset();mock.restoreAll();delete globalThis.document;delete globalThis.matchMedia;});

// Première visite (10.69) : l'écran d'attente se suffit à lui-même, les feuilles de style viennent après lui.
test('écran d’attente : style dans la page, feuilles après lui, toutes annoncées d’avance dans l’ordre',()=>{
  const html=readFileSync('index.html','utf8'),[head,body]=html.split('</head>');
  assert.doesNotMatch(head,/<link rel="stylesheet"/,'une feuille dans l’en-tête retarde le premier affichage');
  for(const rule of ['.app-boot{','.boot-identity{','.boot-mark{','.boot-note{','.app-boot .motion-track{'])assert.ok(head.includes(rule),rule);
  const sheets=[...body.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m=>m[1]);
  assert.ok(sheets.length>=25);assert.ok(body.indexOf('id="app-boot"')<body.indexOf(sheets[0]));assert.ok(body.indexOf(sheets.at(-1))<body.indexOf('id="app"'));
  assert.match(sheets.at(-1),/design-v3\.css/);
  assert.deepEqual([...head.matchAll(/<link rel="preload" as="style" href="([^"]+)"/g)].map(m=>m[1]),sheets);
  for(const file of ['motion.css','personalization.css','style-epure.css'])assert.doesNotMatch(readFileSync(file,'utf8').replace(/\/\*[\s\S]*?\*\//g,'').replace('.app-boot *,',''),/\.boot-|\.app-boot/,`${file} : l'écran d'attente n'a qu'une feuille, celle de la page`);
});
test('changer la version d’une feuille la change partout, annonce comprise',async()=>{
  const {bumpCssVersion}=await import('./tools/release.mjs');
  const page='<link rel="preload" as="style" href="./a.css?v=4.60"><link rel="stylesheet" href="./a.css?v=4.60">',text=bumpCssVersion(page,page,'a.css').html;
  assert.equal(new Set(text.match(/v=[\d.]+/g)).size,1);assert.doesNotMatch(text,/v=4\.60/);
});
