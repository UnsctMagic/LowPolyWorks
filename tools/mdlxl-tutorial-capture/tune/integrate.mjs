// Adds the XFER Tune guide (six clips cut from the owner's own recording by build.py) to every tutorial language page
// (EN/ES/RU/ZH/FR/DE) and the Mordor page. The clips are the English recording in every language: each language folder
// gets its own copy, as the site expects. Running it again replaces the earlier card, article and index entries.
// Control names are the app's own labels from MDLxL's src/locales/<language>.json. LPW_PAGES=en,es,... limits the pages.
import fs from 'node:fs'; import crypto from 'node:crypto';
const SITE = process.env.LPW_SITE || 'D:/Claude/LowPolyWorks-tune-tutorial/dist/mdlxl/tutorials';
const APP = process.env.LPW_APP || 'D:/Claude/MDLxL';
const KEY = 'tune', SLUG = 'xfer-tune', CARD = 'tune-card.png', W = 1600, H = 840;
const CLIPS = ['tune-open', 'tune-limb', 'tune-body', 'tune-other-arm', 'tune-motion', 'tune-save'];
const LANGS = ['en', 'es', 'ru', 'zh', 'fr', 'de'], PAGES = process.env.LPW_PAGES ? process.env.LPW_PAGES.split(',') : [...LANGS, 'mordor'];
const TEXT = JSON.parse(fs.readFileSync(new URL('./guide-text.json', import.meta.url), 'utf8'));
const folder = page => SITE + '/' + (page === 'en' ? '' : page + '/');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16);
const s = label => `<strong>${label}</strong>`;
const strip = html => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const escapeAttr = text => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
const dict = lang => lang === 'en' ? {} : JSON.parse(fs.readFileSync(APP + '/src/locales/' + lang + '.json', 'utf8'));
const missing = {};
const filler = lang => {
  const d = dict(lang), l = name => { if (!(name in d) && lang !== 'en' && name !== 'XFER') (missing[lang] ||= new Set()).add(name); return d[name] ?? name; };
  return text => text.replace(/\{\{([^}]+)\}\}/g, (_, name) => l(name)).replace(/\{([^}]+)\}/g, (_, name) => s(l(name)));
};
// Frame timings straight from the MP4 (the same reading as tools/tutorial-loading.test.mjs).
function mp4Durations(bytes) {
  const child = ([start, end], tag) => { for (let p = start; p < end;) { const length = bytes.readUInt32BE(p), type = bytes.toString('ascii', p + 4, p + 8); if (type === tag) return [p + 8, p + length]; p += length; } throw Error('Missing MP4 box ' + tag); };
  const media = child(child(child([0, bytes.length], 'moov'), 'trak'), 'mdia'), [header] = child(media, 'mdhd');
  const timescale = bytes.readUInt32BE(header + (bytes[header] === 1 ? 20 : 12)), [timing] = child(child(child(media, 'minf'), 'stbl'), 'stts');
  const count = bytes.readUInt32BE(timing + 4), out = [];
  for (let n = 0; n < count; n++) { const e = timing + 8 + n * 8, frames = bytes.readUInt32BE(e), ms = bytes.readUInt32BE(e + 4) * 1000 / timescale; for (let i = 0; i < frames; i++) out.push(ms); }
  return out;
}
function markup(lang, page, index) {
  const t = TEXT[lang], fill = filler(lang), langAttr = page === lang ? '' : ` lang="${lang}"`;
  const card = '/mdlxl/tutorials/' + (page === 'en' ? '' : page + '/') + CARD + '?v=' + hash(folder(page) + CARD);
  const steps = CLIPS.map((clip, i) => {
    const [heading0, text] = t.list[i], heading = fill(heading0).replace(/<[^>]+>/g, ''), id = clip + '-title', url = index[clip]?.url, body = fill(text);
    if (!url) throw Error('No clip ' + page + '/' + clip);
    return `      <section class="demo-step" aria-labelledby="${id}">
        <h4 id="${id}">${heading}</h4>
        <figure class="gif-player" data-animation="${clip}"><video class="player-frame" data-tutorial-video="${url}" muted loop playsinline controls width="${W}" height="${H}" preload="metadata" aria-label="${escapeAttr(heading + '. ' + strip(body))}"></video></figure>
        <p>${body}</p>
      </section>`;
  }).join('\n');
  const cardHtml = `<a class="tutorial-card" id="tab-${KEY}" aria-controls="tutorial-${KEY}" data-tutorial="${KEY}" href="/mdlxl/tutorials/${SLUG}/?lang=${page}"${langAttr}>
          <span class="tutorial-card-media" aria-hidden="true"><img src="${card}" width="960" height="504" alt=""></span>
          <span class="tutorial-card-copy">
            <span class="tutorial-card-category">${t.category}</span>
            <span class="tutorial-card-title">${t.title}</span>
            <span class="tutorial-card-description">${t.description}</span>
            <span class="tutorial-card-footer"><span>${t.steps}</span><span class="tutorial-card-open">${t.open} →</span></span>
          </span>
        </a>
`;
  const article = `<article class="tutorial-panel" role="region" id="tutorial-${KEY}" aria-labelledby="tab-${KEY}" hidden${langAttr}>
      <p class="sample-note">${t.category}</p>
      <h3 id="${KEY}-title">${t.title}</h3>
      <p>${fill(t.intro)}</p>
${steps}
    </article>
`;
  return { cardHtml, article };
}
for (const page of PAGES) {
  const lang = page === 'mordor' ? 'en' : page, dir = folder(page), indexFile = dir + 'animation-index.json';
  const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
  for (const name of [...CLIPS.map(c => c + '.mp4'), CARD]) if (page !== 'en') fs.copyFileSync(SITE + '/' + name, dir + name);
  for (const clip of CLIPS) {
    const file = dir + clip + '.mp4', durations = mp4Durations(fs.readFileSync(file));
    index[clip] = { durations, ranges: [{ start: 0, end: durations.length, phase: 'clip' }], cues: [], url: '/mdlxl/tutorials/' + (page === 'en' ? '' : page + '/') + clip + '.mp4?v=' + hash(file) };
  }
  fs.writeFileSync(indexFile, JSON.stringify(index) + '\n');
  const file = dir + 'content.html';
  let html = fs.readFileSync(file, 'utf8');
  html = html.replace(new RegExp(`<a class="tutorial-card" id="tab-${KEY}"[\\s\\S]*?<\\/a>\\n`), '').replace(new RegExp(`<article class="tutorial-panel" role="region" id="tutorial-${KEY}"[\\s\\S]*?<\\/article>\\n`), '');
  const m = markup(lang, page, index);
  if (!html.includes('</nav>')) throw Error('No card list in ' + file);
  html = html.replace('</nav>', m.cardHtml + '</nav>');
  html = (html.endsWith('\n') ? html : html + '\n') + m.article;
  fs.writeFileSync(file, html);
  console.log('Added XFER Tune to ' + page);
}
for (const [lang, names] of Object.entries(missing)) console.log('Labels not in the ' + lang + ' catalog (shown as in English): ' + [...names].join(', '));
