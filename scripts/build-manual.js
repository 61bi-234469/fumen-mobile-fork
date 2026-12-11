'use strict';

const fs = require('fs');
const path = require('path');
const { renderPage, buildSearchIndex } = require('./manual/template');
const ja = require('./manual/pages-ja');
const en = require('./manual/pages-en');

const MANUAL_DIR = path.resolve(__dirname, '..', 'resources', 'manual');
const EN_DIR = path.join(MANUAL_DIR, 'en');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function assertParity(jaPages, enPages) {
  const jaSlugs = jaPages.map((p) => p.slug);
  const enSlugs = enPages.map((p) => p.slug);
  if (JSON.stringify(jaSlugs) !== JSON.stringify(enSlugs)) {
    throw new Error(`Page slug mismatch: ja=${jaSlugs.join(',')} vs en=${enSlugs.join(',')}`);
  }
  for (let i = 0; i < jaPages.length; i += 1) {
    const jpIds = jaPages[i].sections.map((s) => s.id);
    const enIds = enPages[i].sections.map((s) => s.id);
    if (JSON.stringify(jpIds) !== JSON.stringify(enIds)) {
      throw new Error(`Section id mismatch in "${jaPages[i].slug}": ja=${jpIds.join(',')} vs en=${enIds.join(',')}`);
    }
  }
}

function writeLanguage(lang, outDir, data) {
  ensureDir(outDir);
  for (const page of data.pages) {
    const filename = `${page.slug}.html`;
    const html = renderPage({
      lang,
      page,
      pages: data.pages,
      ui: data.ui,
    });
    fs.writeFileSync(path.join(outDir, filename), html, 'utf8');
  }
  const index = buildSearchIndex(data.pages);
  const searchJs = `window.__MANUAL_SEARCH__=${JSON.stringify(index)};\n`;
  fs.writeFileSync(path.join(MANUAL_DIR, `search-${lang}.js`), searchJs, 'utf8');
}

function main() {
  assertParity(ja.pages, en.pages);
  writeLanguage('ja', MANUAL_DIR, ja);
  writeLanguage('en', EN_DIR, en);
  console.log(`Built ${ja.pages.length} Japanese pages and ${en.pages.length} English pages in ${MANUAL_DIR}`);
}

main();
