import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {tutorialLanguages} from '../dist/mdlxl/tutorials/languages.js';
import {TEAM_COLORS} from '../dist/vendor/mdlxl/src/team-colors.js';
import {cataloguePage,modelPage,mdlxlPage,previewTextureFiles} from './model-pages.mjs';
import {parseMDX} from '../dist/vendor/war3-model.mjs';
import {parseCompatibleMdx} from '../dist/warcraft-mdx-compatibility.js';
import {siteAssetProblems} from './site-assets.mjs';
import {addMissingZips,updateCredits} from './zip-credits.mjs';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.join(project, 'dist');
for (const {id} of tutorialLanguages) {
  const directory=path.join(root,'mdlxl/tutorials',id==='en'?'':id);
  assert(!fs.readdirSync(directory,{recursive:true}).some(name=>/\.gif$|(?:^|-)animation-data\.js$/i.test(name)), 'Publish standalone MP4s for tutorials: '+id);
}
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const exists = name => assert(fs.existsSync(path.join(root, name)), `Missing ${name}`);
const template = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const rows = read('catalogue.json');
const armies = read('armies.json');
const textures = read('textures.json');
const ids = new Set(rows.map(row => row.id));
for (const group of read('variants.json')) {
  for (const {id} of group.variants) if (ids.has(id)) exists(`thumbs/tabs/${id}.webp`);
}
const firstModelPage = fs.readFileSync(path.join(root, 'model', rows[0].slug || rows[0].id, 'index.html'), 'utf8');
// Cloudflare also emits module preloads in HTTP Link headers, before the document base applies.
assert.doesNotMatch(firstModelPage, /<link rel="modulepreload" href="(?!\/)/, 'Model module preloads need site-root paths for nested page URLs.');
assert.doesNotMatch(firstModelPage, /<link rel="modulepreload" href="\/viewer\.js/, 'Load the viewer after its import map is installed, including on cached revisits.');
const slugs = new Set(rows.map(row => row.slug || row.id));
const modelHashes = JSON.parse(fs.readFileSync(path.join(project, 'tools/model-hashes.json'), 'utf8'));
assert.equal(fs.readFileSync(path.join(root, 'mdlxl/index.html'), 'utf8'), mdlxlPage(template), 'Stale MDLxL page. Run npm run build:model-pages.');
assert.equal(fs.readFileSync(path.join(root, 'warhammercraft/index.html'), 'utf8'), cataloguePage(template, armies, rows), 'Stale WarhammerCraft page. Run npm run build:model-pages.');
const publicPaths = ['/', '/mdlxl/', '/warhammercraft/', ...armies.map(army => `/army/${army.id}/`), ...rows.map(row => `/model/${row.slug || row.id}/`)];
const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
assert.deepEqual([...sitemap.matchAll(/<loc>https:\/\/www\.lowpolyworks\.com([^<]+)<\/loc>/g)].map(match => match[1]), publicPaths, 'Stale sitemap. Run npm run build:model-pages.');
assert.equal(modelHashes.length, rows.length, 'Model hash inventory size');
for (const entry of modelHashes) {
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'models', entry.file))).digest('hex'), entry.sha256, `Model changed: ${entry.file}`);
}
assert.equal(ids.size, rows.length, 'Duplicate catalogue IDs');
assert.equal(slugs.size, rows.length, 'Duplicate model page names');
for (const file of ['server.mjs', 'tools/check-project.mjs', 'dist/app.js', 'dist/journal.js', 'dist/viewer.js', 'dist/viewer-effects.js', 'dist/website-camera-controls.js', 'tracker/author.js', 'tracker/api/publishing.js', 'tracker/lib/publishing.js', 'tracker/lib/publishing-state.js', 'tracker/lib/publishing-mail.js']) {
  execFileSync(process.execPath, ['--check', path.join(project, file)], {stdio: 'pipe'});
}
for (const file of Object.values(textures)) exists(file);
for (const row of rows) {
  const army = armies.find(army => army.id === row.army);
  assert(army, `Unknown army for ${row.id}`);
  exists('models/' + row.file);
  const modelBytes = fs.readFileSync(path.join(root, 'models', row.file));
  const model = row.mdxCompatibility==='ribbon-color'?parseCompatibleMdx(modelBytes):parseMDX(modelBytes.buffer.slice(modelBytes.byteOffset, modelBytes.byteOffset + modelBytes.byteLength));
  for (const texture of model.Textures.filter(texture => texture.Image && ![1, 2].includes(texture.ReplaceableId))) {
    const file = row.textureFiles?.[texture.Image.toLowerCase()] || textures[texture.Image.toLowerCase()];
    assert(file, `Missing rendering texture for ${row.id}: ${texture.Image}. Run node tools/model-textures.mjs ${row.id}.`);
    exists(file);
  }
  exists('thumbs/unit-' + row.id + '.png');
  const page = `model/${row.slug || row.id}/index.html`;
  exists(page);
  assert.equal(fs.readFileSync(path.join(root, page), 'utf8'), modelPage(template, row, fs.readFileSync(path.join(root, 'thumbs', `unit-${row.id}.png`)), army, previewTextureFiles(row,model,textures)), `Stale model preview page: ${row.id}. Run npm run build:model-pages.`);
  for (const file of Object.values(row.textureFiles || {})) exists(file);
  if (row.downloadPack) exists(row.downloadPack);
  const expected = row.sha256 || row.sourceModelSha256;
  if (expected) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'models', row.file))).digest('hex').toLowerCase(), expected.toLowerCase(), `${row.id} model hash`);
}
for (const army of armies) {
  assert.equal(fs.readFileSync(path.join(root, 'army', army.id, 'index.html'), 'utf8'), cataloguePage(template, armies, rows, army), `Stale army page: ${army.id}. Run npm run build:model-pages.`);
  assert(TEAM_COLORS.some(colour => colour.rgbHex === army.colour), `Non-WC3 army colour: ${army.id}`);
  if (army.image) {
    exists(army.image);
    for (const id of army.models) assert(ids.has(id), `Unknown formation model ${id}`);
    continue;
  }
  for (const [index, id] of army.models.entries()) {
    assert(ids.has(id), `Unknown formation model ${id}`);
    exists(`thumbs/formation-${id}-${['front', 'left', 'right'][index]}.png`);
  }
}
exists('ui/human-portrait-frame.png');
exists('ui/portrait-stone-classic-v3.webp');
exists('whiteout/whiteout-paint-blp.wasm');
// Site art size caps and one cache key per script (AGENTS.md, Site art and script loading).
const siteFiles = fs.readdirSync(root, {recursive: true}).map(name => name.split(path.sep).join('/'))
  .filter(name => !/^(?:models|textures|thumbs|downloads|event-resources|model|army)\//.test(name));
const siteProblems = siteAssetProblems(name => fs.existsSync(path.join(root, name)) ? fs.readFileSync(path.join(root, name)) : null, siteFiles);
assert.deepEqual(siteProblems, [], 'Site art and script loading (AGENTS.md):\n' + siteProblems.join('\n'));
const staleCredits = [...addMissingZips(root, {check: true}), ...updateCredits(root, {check: true})];
assert.deepEqual(staleCredits, [], 'Model ZIP or Credits.txt missing or stale for your models. Run node tools/zip-credits.mjs:\n' + staleCredits.join('\n'));
console.log(`${rows.length} models, ${armies.length} armies, textures, downloads, unit cards, formation assets, site art sizes, single script loads, and application syntax verified.`);
