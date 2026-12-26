import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Publication à plat : index.html, modules, CSS et icônes sont tous à la racine.
const root=path.dirname(fileURLToPath(import.meta.url));
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
const html=read('index.html');
const sw=read('sw.js');
const core=new Set([...sw.match(/const CORE=\[([\s\S]*?)\];/)[1].matchAll(/'(\.\/[^']*)'/g)].map(m=>m[1]));

// Pas de doublon ni de trou (« ,, ») dans CORE : ce serait le signe d'une fusion mal résolue.
const coreSrc=sw.match(/const CORE=\[([\s\S]*?)\];/)[1];
const coreList=[...coreSrc.matchAll(/'([^']*)'/g)].map(m=>m[1]);
assert.equal(coreList.length,core.size,`CORE contient des doublons : ${coreList.filter((x,i)=>coreList.indexOf(x)!==i).join(', ')}`);
assert.ok(!/,\s*,/.test(coreSrc),'CORE contient une entrée vide (« ,, »)');

// Chaque entrée du précache doit exister, sinon l'installation du service worker échoue.
for(const ref of core){if(ref==='./')continue;assert.ok(fs.existsSync(path.join(root,ref)),`CORE référence ${ref}, absent du dépôt`);}

// Chaque ressource locale d'index.html doit exister et être précachée.
const htmlRefs=[...html.matchAll(/(?:src|href)=["']\.\/([^"'#?]+)/g)].map(m=>m[1]);
for(const rel of htmlRefs){
  assert.ok(fs.existsSync(path.join(root,rel)),`index.html référence ./${rel}, absent du dépôt`);
  assert.ok(core.has(`./${rel}`),`./${rel} (index.html) doit figurer dans CORE de sw.js`);
}

// Tous les modules atteignables depuis app.js (imports statiques et dynamiques) sont précachés.
const seen=new Set();
const visit=rel=>{
  if(seen.has(rel))return;seen.add(rel);
  const src=read(rel);
  for(const m of src.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]\.\/([^'"]+\.js)['"]/g)){
    assert.ok(fs.existsSync(path.join(root,m[1])),`${rel} importe ./${m[1]}, absent du dépôt`);
    assert.ok(core.has(`./${m[1]}`),`./${m[1]} (importé par ${rel}) doit figurer dans CORE de sw.js`);
    visit(m[1]);
  }
};
visit('app.js');
assert.ok(seen.size>20,'le graphe de modules doit être parcouru');

// Le numéro de build est identique aux trois endroits.
const build=sw.match(/const BUILD='([^']+)'/)[1];
assert.equal(html.match(/<meta name="parcelles-build" content="([^"]+)"/)[1],build,'meta parcelles-build ≠ BUILD de sw.js');
assert.equal(read('utils.js').match(/BUILD_ID = '([^']+)'/)[1],build,'BUILD_ID de utils.js ≠ BUILD de sw.js');

// design-v3.css reste la dernière feuille chargée.
const sheets=[...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m=>m[1]);
assert.match(sheets.at(-1),/^\.\/design-v3\.css/);
// Le dépôt EST le site publié : seules des extensions de site sont admises à la racine.
// Un export de parcellaire (.shp, .dbf, .zip…) ou un tableur ne doit jamais y réapparaître.
const SERVED_EXT=new Set(['.html','.js','.mjs','.css','.json','.webmanifest','.md','.txt','.xml','.rules','.png','.svg','.ico','.jpg','.jpeg','.webp','.woff','.woff2']);
const ROOT_DIRS=new Set(['site','tools','fixtures','tests-visual','node_modules','audit','dist-github-root','graphify-out']); // graphify-out : index local de l'outil graphify, ignoré par git, jamais publié
for(const entry of fs.readdirSync(root,{withFileTypes:true})){
  if(entry.name.startsWith('.'))continue;
  const isDir=entry.isDirectory()||(entry.isSymbolicLink()&&fs.statSync(path.join(root,entry.name)).isDirectory());
  if(isDir){assert.ok(ROOT_DIRS.has(entry.name),`dossier inattendu à la racine publiée : ${entry.name}/`);continue;}
  const ext=path.extname(entry.name).toLowerCase();
  assert.ok(SERVED_EXT.has(ext),`${entry.name} : extension ${ext||'(aucune)'} interdite à la racine publiée (données réelles ou fichier non servi ?)`);
}
// 10.59 : site vitrine (site/) : extensions de site, vidéos WebM comprises, et rien d'autre (ni données ni sources des médias).
const SITE_EXT=new Set(['.html','.js','.css','.jpg','.webp','.webm','.woff2','.txt']);
const siteFiles=fs.readdirSync(path.join(root,'site'),{recursive:true,withFileTypes:true}).filter(e=>e.isFile()).map(e=>path.relative(path.join(root,'site'),path.join(e.parentPath??e.path,e.name)));
for(const f of siteFiles)assert.ok(SITE_EXT.has(path.extname(f).toLowerCase()),`site/${f} : extension interdite dans le site vitrine`);
// Une image ou une police à la racine doit être citée par un fichier servi : une capture d'écran oubliée
// (s.png, publié avec la 10.26.0) partirait sinon en ligne au téléversement.
const MEDIA_EXT=new Set(['.png','.svg','.ico','.jpg','.jpeg','.webp','.woff','.woff2']);
const servedText=fs.readdirSync(root).filter(f=>/\.(html|js|css|json|webmanifest)$/.test(f)).map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n');
const orphans=fs.readdirSync(root).filter(f=>MEDIA_EXT.has(path.extname(f).toLowerCase())&&!new RegExp(`(^|[^\\w.-])${f.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}`).test(servedText));
assert.deepEqual(orphans,[],`image ou police non référencée à la racine publiée : ${orphans.join(', ')}`);
// 10.45.3 : pas de lien cassé dans les pages statiques (href/src locaux ; /Parcelles/ = racine du site publié).
for(const page of ['index.html','cgu.html','confidentialite.html','404.html','partage.html','demande.html','admin.html','terrain.html']){
  const src=read(page);
  for(const [,url] of src.matchAll(/\b(?:href|src)="([^"#]+)"/g)){
    if(/^(?:[a-z]+:|\/\/|data:|\$\{)/i.test(url))continue;
    const file=url.replace(/^\/Parcelles\//,'./').replace(/[?].*$/,'').replace(/^\.\//,'')||'index.html';
    assert.ok(fs.existsSync(path.join(root,file.endsWith('/')?file+'index.html':file)),`${page} : lien cassé ${url}`);
  }
}
const ogImage=html.match(/<meta property="og:image" content="https:\/\/berthillotthibault-spec\.github\.io\/Parcelles\/([^"]+)"/);
assert.ok(ogImage&&fs.existsSync(path.join(root,ogImage[1])),'aperçu réseaux sociaux (og:image) absent ou introuvable');
// Régression visuelle (n° 146) : tests-visual/ ne contient que la configuration, les scénarios (.mjs), les polices des photos
// et les références PNG de __screenshots__ ; les sorties d'exécution (.resultats, .rapport) sont ignorées par git.
const VISUAL_DIR=path.join(root,'tests-visual');
if(fs.existsSync(VISUAL_DIR))for(const e of fs.readdirSync(VISUAL_DIR,{withFileTypes:true})){
  if(e.name.startsWith('.'))continue;
  if(e.isDirectory()){
    assert.equal(e.name,'__screenshots__',`tests-visual/${e.name}/ : dossier inattendu`);
    for(const png of fs.readdirSync(path.join(VISUAL_DIR,e.name)))assert.match(png,/^[a-z0-9-]+-linux\.png$/,`tests-visual/__screenshots__/${png} : référence mal nommée, ou prise hors de l'image officielle (npm run visual:linux)`);
    continue;
  }
  if(e.name!=='polices-linux.conf')assert.match(e.name,/\.mjs$/,`tests-visual/${e.name} : seuls des modules .mjs sont attendus`);
}
// Données géographiques, archives et tableurs : uniquement la fixture anonymisée explicitement autorisée
// (générée par tools/make-fixture.mjs), nulle part ailleurs dans les dossiers publiés.
const DATA_EXT=/\.(shp|shx|dbf|prj|cpg|qmd|sbn|sbx|zip|geojson|kml|kmz|gpx|csv|xlsx?|ods|xml)$/i;
const FIXTURES=new Set(['fixtures/parcelles-fictives.shp','fixtures/parcelles-fictives.shx','fixtures/parcelles-fictives.dbf','fixtures/parcelles-fictives.prj','fixtures/parcelles-fictives.zip']);
const walk=dir=>fs.readdirSync(path.join(root,dir),{withFileTypes:true}).flatMap(e=>{
  const rel=dir?`${dir}/${e.name}`:e.name;
  if(e.isDirectory()||(e.isSymbolicLink()&&fs.statSync(path.join(root,rel)).isDirectory()))return['node_modules','audit','dist-github-root','graphify-out'].includes(rel)||e.name.startsWith('.')?[]:walk(rel); // dossiers cachés (.git, .claude…) : jamais publiés
  return[rel];
});
const dataFiles=walk('').filter(rel=>DATA_EXT.test(rel)&&rel!=='sitemap.xml'); // 10.45.3 : plan du site, seul .xml admis
for(const rel of dataFiles)assert.ok(FIXTURES.has(rel.normalize('NFC')),`${rel} : fichier de données publié hors fixture anonymisée autorisée`);
for(const rel of FIXTURES)assert.ok(fs.existsSync(path.join(root,rel)),`fixture anonymisée ${rel} absente (tools/make-fixture.mjs)`);
console.log(`✓ Publication à plat : ${core.size} entrées CORE, ${seen.size} modules précachés, build ${build} cohérent.`);
