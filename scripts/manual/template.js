'use strict';

const fs = require('fs');
const path = require('path');

const PRODUCTION_URL = 'https://61bi-234469.github.io/fumen-mobile-fork/';

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripTags(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function pagePublicPath(lang, slug) {
  const prefix = lang === 'en' ? 'manual/en/' : 'manual/';
  return slug === 'index' ? prefix : `${prefix}${slug}.html`;
}

function pageHref(slug) {
  return slug === 'index' ? './index.html' : `./${slug}.html`;
}

function siblingLangHref(lang, slug) {
  if (lang === 'ja') {
    return `./en/${slug}.html`;
  }
  return `../${slug}.html`;
}

function renderField() {
  const rows = [
    '..........',
    '....t.....',
    '...ttt....',
    '..........',
    '..........',
    '..........',
    '......l...',
    '.ss...loo.',
    'ssj..lloo.',
    'jjj..iiii.',
  ];
  const cells = rows.join('').split('').map(piece =>
    piece === '.' ? '<i></i>' : `<i style="--cell:var(--mino-${piece})"></i>`
  );
  return `<div class="field-art" aria-hidden="true">${cells.join('')}</div>`;
}

function renderShot(lang, options) {
  const imgPrefix = lang === 'en' ? '../images/en/' : './images/';
  // Reserve the PNG's dimensions so lazy loading cannot move a linked section.
  const png = fs.readFileSync(path.join(__dirname, '../../resources/manual/images', lang === 'en' ? 'en' : '', options.file));
  const dimensions = `width="${png.readUInt32BE(16)}" height="${png.readUInt32BE(20)}"`;
  const zoomHint = lang === 'en' ? 'Click to zoom' : 'クリックで拡大';
  const pins = Array.isArray(options.pins) ? options.pins : [];
  const annotatedAttr = pins.length > 0 ? ' data-annotated="true"' : '';

  const pinButtons = pins.map((pin) => (
    `      <button type="button" class="pin" data-pin="${pin.id}" style="left:${pin.x}%;top:${pin.y}%;" aria-label="${escapeHtml(`${pin.id}. ${pin.label}`)}">${pin.id}</button>`
  )).join('\n');

  const legend = pins.length > 0
    ? `    <ol class="pin-legend">\n${pins.map((pin) => (
        `      <li data-pin="${pin.id}"><span class="pin-num">${pin.id}</span><span><strong>${escapeHtml(pin.label)}</strong>${pin.desc ? ` — ${escapeHtml(pin.desc)}` : ''}</span></li>`
      )).join('\n')}\n    </ol>`
    : '';

  return [
    `  <figure class="shot"${annotatedAttr}>`,
    `    <div class="shot-frame">`,
    `      <img src="${imgPrefix}${options.file}" ${dimensions} alt="${escapeHtml(options.alt)}" loading="lazy" tabindex="0" role="button" aria-haspopup="dialog" aria-label="${escapeHtml(zoomHint + ' · ' + options.alt)}">`,
    pinButtons,
    `      <span class="shot-zoom-hint">${escapeHtml(zoomHint)}</span>`,
    `    </div>`,
    `    <figcaption>${options.caption}</figcaption>`,
    legend,
    `  </figure>`,
  ].filter(Boolean).join('\n');
}

function renderPage({ lang, page, pages, ui }) {
  const isEn = lang === 'en';
  const assetPrefix = isEn ? '../' : './';
  const appPrefix = isEn ? '../../' : '../';
  const canonicalUrl = PRODUCTION_URL + pagePublicPath(lang, page.slug);
  const jaUrl = PRODUCTION_URL + pagePublicPath('ja', page.slug);
  const enUrl = PRODUCTION_URL + pagePublicPath('en', page.slug);
  const ogImage = `${PRODUCTION_URL}manual/images/${isEn ? 'en/' : ''}${page.ogImage || 'editor.png'}`;
  const ogImageAlt = page.ogImageAlt || (isEn ? 'Fumen Mobile Fork editor' : 'Fumen Mobile ForkのEdit画面');

  const pageTitle = page.slug === 'index'
    ? ui.siteTitle
    : `${page.title} | ${ui.siteTitle}`;

  // Sidebar navigation grouped cleanly
  const groups = ui.navGroups;
  const sidebarHtml = groups.map((group) => {
    const items = group.slugs.map((slug) => {
      const target = pages.find((p) => p.slug === slug);
      if (!target) return '';
      const active = target.slug === page.slug ? ' active" aria-current="page' : '';
      return `          <li><a class="nav-link${active}" href="${pageHref(target.slug)}"><span class="nav-dot" style="background:${target.color}"></span><span>${escapeHtml(target.navTitle || target.title)}</span></a></li>`;
    }).join('\n');
    return `      <div class="sidebar-group-title">${escapeHtml(group.label)}</div>\n      <ul class="nav-list">\n${items}\n      </ul>`;
  }).join('\n');

  // Right TOC & mobile TOC from sections
  const tocItems = [];
  for (const sec of page.sections) {
    tocItems.push({ id: sec.id, title: sec.title, sub: false });
    if (Array.isArray(sec.subHeadings)) {
      for (const sub of sec.subHeadings) {
        tocItems.push({ id: sub.id, title: sub.title, sub: true });
      }
    }
  }

  const tocListHtml = tocItems.map((item) => (
    `        <li${item.sub ? ' class="toc-sub"' : ''}><a href="#${item.id}">${escapeHtml(item.title)}</a></li>`
  )).join('\n');

  const mobileTocHtml = tocItems.length > 0
    ? `      <details class="mobile-toc">\n        <summary>${escapeHtml(ui.onThisPage)}</summary>\n        <ul>\n${tocListHtml}\n        </ul>\n      </details>`
    : '';

  // Sections HTML
  const sectionsHtml = page.sections.map((sec, i) => (
    `      <section class="doc-section" id="${sec.id}">\n        <h2><a href="#${sec.id}"><span aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>${escapeHtml(sec.title)}</a></h2>\n${sec.html}\n      </section>`
  )).join('\n\n');

  // Prev / Next pager
  const idx = pages.findIndex((p) => p.slug === page.slug);
  const prevPage = idx > 0 ? pages[idx - 1] : null;
  const nextPage = idx >= 0 && idx < pages.length - 1 ? pages[idx + 1] : null;
  const pagerHtml = (prevPage || nextPage)
    ? `      <nav class="pager" aria-label="${escapeHtml(ui.pagerAria)}">\n`
      + (prevPage ? `        <a class="pager-link prev" href="${pageHref(prevPage.slug)}"><span class="pager-dir">← ${escapeHtml(ui.prevLabel)}</span><span class="pager-title">${escapeHtml(prevPage.title)}</span></a>\n` : '')
      + (nextPage ? `        <a class="pager-link next" href="${pageHref(nextPage.slug)}"><span class="pager-dir">${escapeHtml(ui.nextLabel)} →</span><span class="pager-title">${escapeHtml(nextPage.title)}</span></a>\n` : '')
      + `      </nav>`
    : '';

  // Header block: hero for home, clean doc header for subpages
  const headerBlock = page.heroHtml
    ? page.heroHtml
    : `      <div class="breadcrumbs"><a href="./index.html">${escapeHtml(ui.homeLabel)}</a> <span>/</span> <span>${escapeHtml(page.title)}</span></div>\n`
      + `      <header class="page-header">\n`
      + `        <div class="page-kicker">${escapeHtml(page.kicker || ui.manualBadge)}</div>\n`
      + `        <h1>${escapeHtml(page.title)}</h1>\n`
      + `        <p class="page-lead">${page.lead}</p>\n`
      + `      </header>`;

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escapeHtml(page.description)}">
  <title>${escapeHtml(pageTitle)}</title>
  <link rel="canonical" href="${canonicalUrl}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="Fumen Mobile Fork">
  <meta property="og:title" content="${escapeHtml(pageTitle)}">
  <meta property="og:description" content="${escapeHtml(page.description)}">
  <meta property="og:url" content="${canonicalUrl}">
  <meta property="og:image" content="${ogImage}">
  <meta property="og:image:alt" content="${escapeHtml(ogImageAlt)}">
  <meta property="og:locale" content="${isEn ? 'en_US' : 'ja_JP'}">
  <meta property="og:locale:alternate" content="${isEn ? 'ja_JP' : 'en_US'}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(pageTitle)}">
  <meta name="twitter:description" content="${escapeHtml(page.description)}">
  <meta name="twitter:image" content="${ogImage}">
  <link rel="alternate" hreflang="ja" href="${jaUrl}">
  <link rel="alternate" hreflang="en" href="${enUrl}">
  <link rel="alternate" hreflang="x-default" href="${jaUrl}">
  <link rel="stylesheet" href="${assetPrefix}style.css">
  <script src="${assetPrefix}search-${lang}.js" defer></script>
  <script src="${assetPrefix}manual.js" defer></script>
</head>
<body>
<a class="skip-link" href="#main-content">${escapeHtml(ui.skipToContent)}</a>

<header class="topbar">
  <div class="topbar-left">
    <button type="button" id="menu-toggle" class="icon-btn menu-toggle" aria-label="${escapeHtml(ui.openMenu)}" aria-controls="sidebar" aria-expanded="false">☰</button>
    <a class="brand-link" href="./index.html">
      <span class="brand-mark" aria-hidden="true">
        <span class="m-empty"></span><span class="m-t"></span><span class="m-empty"></span>
        <span class="m-i"></span><span class="m-t"></span><span class="m-s"></span>
      </span>
      <span>Fumen Mobile Fork</span>
      <span class="brand-badge">${escapeHtml(ui.manualBadge)}</span>
    </a>
  </div>
  <div class="topbar-spacer"></div>
  <div class="topbar-actions">
    <button type="button" class="pill-btn search-trigger" data-open-search aria-label="${escapeHtml(ui.searchLabel)}">
      <span class="search-label"><span aria-hidden="true" class="magnifier"></span><span class="search-text">${escapeHtml(ui.searchPlaceholderShort)}</span></span>
      <kbd>Ctrl K</kbd>
    </button>
    <button type="button" id="theme-toggle" class="icon-btn" aria-label="${escapeHtml(ui.toggleTheme)}" aria-pressed="false"><span data-theme-icon aria-hidden="true">☾</span></button>
    <a class="pill-btn" data-language href="${siblingLangHref(lang, page.slug)}">${escapeHtml(ui.otherLangLabel)}</a>
    <a class="pill-btn primary" href="${appPrefix}index.html">${escapeHtml(ui.openApp)}</a>
  </div>
</header>

<div id="sidebar-backdrop" class="sidebar-backdrop"></div>

<div class="shell">
  <aside id="sidebar" class="sidebar" aria-label="${escapeHtml(ui.sidebarAria)}">
    <nav aria-label="${escapeHtml(ui.navAria)}">
${sidebarHtml}
    </nav>
    <div class="sidebar-footer">
      <a href="${appPrefix}index.html">${escapeHtml(ui.backToApp)}</a>
      <a href="${appPrefix}help.html">${escapeHtml(ui.backToHelp)}</a>
      <a data-language href="${siblingLangHref(lang, page.slug)}">${escapeHtml(ui.otherLangFull)}</a>
      <a href="https://github.com/61bi-234469/fumen-mobile-fork" target="_blank" rel="noopener">GitHub</a>
    </div>
  </aside>

  <main id="main-content" class="content-wrap">
    <article class="content">
${headerBlock}
${mobileTocHtml}
${sectionsHtml}
${pagerHtml}
      <footer class="doc-footer">
        <div class="doc-footer-links">
          <a href="${appPrefix}index.html">${escapeHtml(ui.backToApp)}</a>
          <a href="${appPrefix}help.html">${escapeHtml(ui.backToHelp)}</a>
          <a data-language href="${siblingLangHref(lang, page.slug)}">${escapeHtml(ui.otherLangFull)}</a>
          <a href="https://github.com/61bi-234469/fumen-mobile-fork" target="_blank" rel="noopener">GitHub</a>
        </div>
        <p>${escapeHtml(ui.aiDisclosure)}</p>
      </footer>
    </article>
  </main>

  <aside class="toc" aria-label="${escapeHtml(ui.onThisPage)}">
    <div class="toc-title">${escapeHtml(ui.onThisPage)}</div>
    <ul>
${tocListHtml}
    </ul>
  </aside>
</div>

<div id="search-overlay" class="modal-overlay" aria-hidden="true" role="dialog" aria-modal="true" aria-label="${escapeHtml(ui.searchLabel)}">
  <div class="search-dialog">
    <div class="search-input-row">
      <span aria-hidden="true" class="magnifier"></span>
      <input id="search-input" type="search" autocomplete="off" aria-label="${escapeHtml(ui.searchLabel)}" placeholder="${escapeHtml(ui.searchPlaceholder)}">
      <button type="button" id="search-close" class="icon-btn" aria-label="${escapeHtml(ui.closeLabel)}">✕</button>
    </div>
    <div id="search-results" class="search-results" data-empty="${escapeHtml(ui.searchNoResults)}" data-prompt="${escapeHtml(ui.searchPrompt)}"></div>
    <div class="search-tips">
      <span>${escapeHtml(ui.searchHint)}</span>
      <span><kbd>Esc</kbd> ${escapeHtml(ui.closeLabel)}</span>
    </div>
  </div>
</div>

<div id="lightbox" class="lightbox" aria-hidden="true" role="dialog" aria-modal="true" aria-label="${escapeHtml(ui.zoomDialog)}">
  <button type="button" id="lightbox-close" class="lightbox-close" aria-label="${escapeHtml(ui.closeLabel)}">✕</button>
  <img id="lightbox-img" src="" alt="">
  <div id="lightbox-caption" class="lightbox-caption"></div>
</div>
</body>
</html>
`;
}

function buildSearchIndex(pages) {
  const entries = [];
  for (const page of pages) {
    const baseHref = pageHref(page.slug);
    for (const sec of page.sections) {
      const body = sec.html.replace(/<details id="(faq-[\w-]+)"[^>]*>\s*<summary>(.*?)<\/summary>([\s\S]*?)<\/details>/g,
        (_, id, title, answer) => {
          entries.push({
            pageTitle: page.title,
            title: stripTags(title),
            href: `${baseHref}#${id}`,
            keywords: sec.title,
            body: stripTags(answer),
          });
          return '';
        });
      entries.push({
        pageTitle: page.title,
        title: sec.title,
        href: `${baseHref}#${sec.id}`,
        keywords: `${page.keywords || ''} ${sec.keywords || ''}`.trim(),
        body: stripTags(body),
      });
    }
  }
  return entries;
}

module.exports = {
  PRODUCTION_URL,
  renderShot,
  renderField,
  renderPage,
  buildSearchIndex,
};
