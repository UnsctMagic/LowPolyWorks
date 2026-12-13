import {mdlxlSections,tutorialSlugs} from '../dist/mdlxl-routes.js';
import {syncModelUpdates} from './model-updates.mjs';
import {parseMDX} from '../dist/vendor/war3-model.mjs';
import {parseCompatibleMdx} from '../dist/warcraft-mdx-compatibility.js';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const site = 'https://www.lowpolyworks.com';
const cataloguePath = '/warhammercraft/';
const catalogueTitle = 'Warhammer Fantasy Models for Warcraft III — WarhammerCraft';
const catalogueDescription = 'Browse Warhammer Fantasy armies, preview animated models in 3D, and download models for Warcraft III Classic.';
const armyPath = army => `/army/${army.id}/`;
const modelPath = row => `/model/${row.slug || row.id}/`;
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));

function pageHead(template, title, description, metadata) {
  return template.replace(/<link rel="canonical" href="[^"]*">/, '')
    .replace(/<title>.*?<\/title>/, () => `<title>${escape(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${escape(description)}">`)
    .replace('</head>', () => `${metadata}\n</head>`);
}

function pageContent(template, content) {
  return template.replace(/(<main id="app"[^>]*>)[\s\S]*?(<\/main>)/, (_, open, close) => `${open}${content}${close}`);
}

export function cataloguePage(template, armies, rows, army) {
  const title = army ? `${army.name} Models for Warcraft III — LowPolyWorks` : catalogueTitle;
  const heading = army ? army.name : 'Warhammer Fantasy Models for Warcraft III';
  const description = army
    ? `Preview and download ${army.name} models for Warcraft III Classic from the WarhammerCraft catalogue.`
    : catalogueDescription;
  const url = site + (army ? armyPath(army) : cataloguePath);
  const links = army
    ? rows.filter(row => row.army === army.id).map(row => `<li><a href="${modelPath(row)}">${escape(row.name)}</a></li>`)
    : armies.map(entry => `<li><a href="${armyPath(entry)}">${escape(entry.name)}</a></li>`);
  const back = army ? `<p><a href="${cataloguePath}">All WarhammerCraft armies</a></p>` : '';
  const content = `<section class="project-heading"><h1>${escape(heading)}</h1><p>${escape(description)}</p>${back}<ul>\n${links.join('\n')}\n</ul></section>`;
  return pageContent(pageHead(template, title, description, `<link rel="canonical" href="${url}">`), content);
}

export function previewTextureFiles(row, model, textures) {
  const files = {};
  for (const texture of model.Textures) {
    if (!texture.Image || [1, 2].includes(texture.ReplaceableId)) continue;
    const key = texture.Image.toLowerCase();
    const file = row.textureFiles?.[key] || row.textureFiles?.[key.replaceAll('\\', '/')] || textures[key];
    if (!file) throw Error(`Unresolved preview texture: ${row.id}: ${texture.Image}`);
    files[key] = file;
  }
  return files;
}

export function modelPage(template, row, thumbnail, army, textureFiles = {}) {
  const url = site + modelPath(row);
  const image = `${site}/thumbs/unit-${row.id}.png${row.imageVersion ? '?v=' + encodeURIComponent(row.imageVersion) : ''}`;
  const description = (row.searchDescription ?? row.description).replace(/\s+/g, ' ').trim();
  const width = thumbnail.readUInt32BE(16), height = thumbnail.readUInt32BE(20);
  const metadata = [
    // HTTP Link headers can reach the browser before the import map. Only hint standalone vendor modules here.
    '<link rel="modulepreload" href="/vendor/three.core.js">',
    '<link rel="modulepreload" href="/vendor/three.module.js">',
    '<link rel="modulepreload" href="/vendor/war3-model.mjs">',
    ...(Object.values(textureFiles).some(file => /\.blp(?:\?|$)/i.test(file)) ? [
      '<link rel="modulepreload" href="/whiteout/whiteout-paint-blp.js">',
      '<link rel="preload" as="fetch" crossorigin href="/whiteout/whiteout-paint-blp.wasm">',
    ] : []),
    `<template id="model-preview-assets" data-id="${escape(row.id)}" data-file="${escape(row.file)}" data-revision="${escape(row.sha256 || '')}">`,
    `<link rel="preload" as="fetch" crossorigin href="${escape('models/' + row.file + (row.sha256 ? '?v=' + row.sha256 : ''))}">`,
    ...Object.entries(textureFiles).map(([name, file]) => `<link rel="preload" as="fetch" crossorigin data-texture="${escape(name)}" href="${escape(file)}">`),
    '</template>',
    ...(row.unlisted ? ['<meta name="robots" content="noindex, nofollow">'] : []),
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="LowPolyWorks">`,
    `<meta property="og:title" content="${escape(row.name)}">`,
    `<meta property="og:description" content="${escape(description)}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${image}">`,
    `<meta property="og:image:type" content="image/png">`,
    `<meta property="og:image:width" content="${width}">`,
    `<meta property="og:image:height" content="${height}">`,
    `<meta property="og:image:alt" content="${escape(row.name)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escape(row.name)}">`,
    `<meta name="twitter:description" content="${escape(description)}">`,
    `<meta name="twitter:image" content="${image}">`,
  ].join('\n');
  const title = `${row.name} — Warcraft III Model — LowPolyWorks`;
  const summary = row.searchDescription ?? `Preview and download ${row.name}, a Warhammer Fantasy model for Warcraft III Classic.`;
  const content = [
    `<div class="model-title"><h1>${escape(row.name)}</h1></div>`,
    '<div class="model-layout">',
    '<section class="viewer slab" aria-label="Model preview"><div class="viewport">',
    `<noscript><img src="${image.slice(site.length)}" alt="${escape(row.name)}" width="${width}" height="${height}" style="display:block;width:100%;height:100%;object-fit:contain"></noscript>`,
    '</div></section>',
    '<section class="details slab"><div class="tab-content">',
    `<p>${escape(summary)} <a href="${armyPath(army)}">${escape(army.name)}</a></p>`,
    '<div class="lore">',
    ...row.description.trim().split(/\r?\n\s*\r?\n/).filter(text => text !== summary).map(text => `<p>${escape(text.trim()).replace(/\r?\n/g, '<br>')}</p>`),
    '</div>',
    '</div></section>',
    '</div>',
  ].join('\n');
  const modelTemplate = template.replace('<body class="journal">', '<body>');
  return pageContent(pageHead(modelTemplate, title, summary, metadata), content);
}

export function generateSearchFiles(root, rows, armies) {
  const urls = ['/', '/mdlxl/', cataloguePath, ...armies.map(armyPath), ...rows.map(modelPath)].map(route => site + route);
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(url => `  <url><loc>${escape(url)}</loc></url>`).join('\n')}\n</urlset>\n`;
  fs.writeFileSync(path.join(root, 'sitemap.xml'), sitemap);
  fs.writeFileSync(path.join(root, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`);
  return urls.length;
}

export function mdlxlPage(template, section='updates', tutorial) {
  const sectionNames={about:'About MDLxL',preview:'Preview',tutorials:'Tutorials',credits:'Credits'},guideNames={anchor:'Anchor',align:'Align',live:'Live Select',corpse:'Auto Corpse',glow:'Glow Up',emtr:'EMTR ribbons',optixl:'OptimizeXL',fx:'FX',uvgrid:'UV grid',spread:'Spread pieces',animated:'Animated',eachpiece:'Each Piece',cut:'Cut',fit:'Fit',forge:'Call Upon Forge',fskel:'Focused Skeleton',pose:'POSE',xfer:'XFER',tune:'XFER Tune'};
  const title = section==='updates'?'MDLxL — Warcraft III Model Editor — LowPolyWorks':(tutorial?guideNames[tutorial]+' tutorial':sectionNames[section])+' — MDLxL — LowPolyWorks';
  const description = "Download MDLxL, a Warcraft 3 SD model editor inspired by MDLVis. Edit meshes, UV maps and animations, and read the latest patch notes.";
  const url = `${site}/mdlxl/${section==='updates'?'':section+'/'}${tutorial?tutorialSlugs[tutorial]+'/':''}`;
  const metadata = [
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="LowPolyWorks">`,
    `<meta property="og:title" content="${escape(title)}">`,
    `<meta property="og:description" content="${escape(description)}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${site}/ui/mdlxl-icon.png">`,
    `<meta name="twitter:card" content="summary">`,
  ].join('\n');
  return pageContent(pageHead(template, title, description, metadata), '<p class="loading">Loading…</p>');
}

export function generateModelPages(root) {
  syncModelUpdates(root);
  const template = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const rows = JSON.parse(fs.readFileSync(path.join(root, 'catalogue.json'), 'utf8'));
  const armies = JSON.parse(fs.readFileSync(path.join(root, 'armies.json'), 'utf8'));
  const writePage = (route, html) => {
    const directory = path.join(root, route);
    fs.mkdirSync(directory, {recursive:true});
    fs.writeFileSync(path.join(directory, 'index.html'), html);
  };
  writePage(cataloguePath, cataloguePage(template, armies, rows));
  for (const army of armies) writePage(armyPath(army), cataloguePage(template, armies, rows, army));
  const secret = path.join(root, 'model/krell/unit.json');
  const textures = JSON.parse(fs.readFileSync(path.join(root, 'textures.json'), 'utf8'));
  const modelPages = fs.existsSync(secret) ? [...rows, JSON.parse(fs.readFileSync(secret, 'utf8'))] : rows;
  for (const row of modelPages) {
    const army = armies.find(entry => entry.id === row.army);
    const thumbnail = fs.readFileSync(path.join(root, 'thumbs', `unit-${row.id}.png`));
    const bytes = fs.readFileSync(path.join(root, 'models', row.file));
    const model = row.mdxCompatibility === 'ribbon-color' ? parseCompatibleMdx(bytes) : parseMDX(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    writePage(modelPath(row), modelPage(template, row, thumbnail, army, previewTextureFiles(row, model, textures)));
  }
  fs.mkdirSync(path.join(root, 'mdlxl'), {recursive:true});
  fs.writeFileSync(path.join(root, 'mdlxl', 'index.html'), mdlxlPage(template));
  for(const section of mdlxlSections.filter(section=>section!=='updates')){const directory=path.join(root,'mdlxl',section);fs.mkdirSync(directory,{recursive:true});fs.writeFileSync(path.join(directory,'index.html'),mdlxlPage(template,section));}
  for(const tutorial of Object.keys(tutorialSlugs)){const directory=path.join(root,'mdlxl','tutorials',tutorialSlugs[tutorial]);fs.mkdirSync(directory,{recursive:true});fs.writeFileSync(path.join(directory,'index.html'),mdlxlPage(template,'tutorials',tutorial));}
  generateSearchFiles(root, rows, armies);
  return rows.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve('dist');
  const {default: sharp} = await import('sharp');
  const variants = JSON.parse(fs.readFileSync(path.join(root, 'variants.json'), 'utf8'));
  const publishedIds = new Set(JSON.parse(fs.readFileSync(path.join(root, 'catalogue.json'), 'utf8')).map(row => row.id));
  const directory = path.join(root, 'thumbs', 'tabs');
  fs.mkdirSync(directory, {recursive: true});
  for (const id of new Set(variants.flatMap(group => group.variants.map(variant => variant.id)))) {
    if (!publishedIds.has(id)) continue;
    const source = path.join(root, 'thumbs', `unit-${id}.png`);
    await sharp(source).resize({width: 136, height: 136, fit: 'inside'}).webp({lossless: true}).toFile(path.join(directory, `${id}.webp`));
  }
  console.log(`Generated preview pages for ${generateModelPages(root)} models.`);
}
