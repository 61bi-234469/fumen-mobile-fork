(function () {
  'use strict';

  var root = document.documentElement;
  var THEME_KEY = 'fumen_manual_theme';

  // --- Theme toggle ---
  function getPreferredTheme() {
    try {
      var saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch (_) {
      // Storage may be unavailable
    }
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  }

  function applyTheme(theme) {
    root.setAttribute('data-theme', theme);
    var btn = document.getElementById('theme-toggle');
    if (btn) {
      btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
      var icon = btn.querySelector('[data-theme-icon]');
      if (icon) icon.textContent = theme === 'dark' ? '☀' : '☾';
    }
  }

  applyTheme(getPreferredTheme());

  document.addEventListener('DOMContentLoaded', function () {
    applyTheme(root.getAttribute('data-theme') || getPreferredTheme());

    var themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        try { localStorage.setItem(THEME_KEY, next); } catch (_) {}
      });
    }

    // --- Mobile sidebar drawer ---
    var menuBtn = document.getElementById('menu-toggle');
    function syncFragment() {
      var target = document.getElementById(location.hash.slice(1));
      if (target && target.matches('details.fold')) target.open = true;
      document.querySelectorAll('[data-language]').forEach(function (link) {
        link.hash = location.hash;
      });
    }
    syncFragment();
    window.addEventListener('hashchange', syncFragment);
    var sidebar = document.getElementById('sidebar');
    var backdrop = document.getElementById('sidebar-backdrop');
    function setDrawer(open) {
      if (!sidebar || !backdrop || !menuBtn) return;
      sidebar.classList.toggle('open', open);
      backdrop.classList.toggle('open', open);
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    if (menuBtn && sidebar && backdrop) {
      menuBtn.addEventListener('click', function () {
        setDrawer(!sidebar.classList.contains('open'));
      });
      backdrop.addEventListener('click', function () { setDrawer(false); });
      sidebar.addEventListener('click', function (e) {
        if (e.target && e.target.closest('a')) setDrawer(false);
      });
    }

    // --- ScrollSpy for right TOC ---
    var tocLinks = Array.prototype.slice.call(document.querySelectorAll('.toc a[href^="#"]'));
    if (tocLinks.length > 0 && 'IntersectionObserver' in window) {
      var headings = tocLinks
        .map(function (link) {
          var id = link.getAttribute('href').slice(1);
          return { link: link, el: document.getElementById(id) };
        })
        .filter(function (item) { return !!item.el; });

      var setActive = function (id) {
        tocLinks.forEach(function (a) {
          a.classList.toggle('active', a.getAttribute('href') === '#' + id);
        });
      };

      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            setActive(entry.target.id);
          }
        });
      }, { rootMargin: '-72px 0px -70% 0px', threshold: 0 });

      headings.forEach(function (item) { observer.observe(item.el); });
      if (headings[0]) setActive(headings[0].el.id);
    }

    // --- Annotated screenshot pin <-> legend interaction ---
    document.querySelectorAll('.shot[data-annotated]').forEach(function (figure) {
      var pins = Array.prototype.slice.call(figure.querySelectorAll('.pin[data-pin]'));
      var items = Array.prototype.slice.call(figure.querySelectorAll('.pin-legend li[data-pin]'));
      function highlight(id) {
        pins.forEach(function (p) { p.classList.toggle('is-active', p.getAttribute('data-pin') === id); });
        items.forEach(function (li) { li.classList.toggle('is-active', li.getAttribute('data-pin') === id); });
      }
      function clear() { highlight(null); }
      pins.forEach(function (p) {
        var id = p.getAttribute('data-pin');
        p.addEventListener('mouseenter', function () { highlight(id); });
        p.addEventListener('mouseleave', clear);
        p.addEventListener('click', function (e) {
          e.stopPropagation();
          var active = p.classList.contains('is-active');
          highlight(active ? null : id);
        });
      });
      items.forEach(function (li) {
        var id = li.getAttribute('data-pin');
        li.addEventListener('mouseenter', function () { highlight(id); });
        li.addEventListener('mouseleave', clear);
        li.addEventListener('click', function () {
          var active = li.classList.contains('is-active');
          highlight(active ? null : id);
        });
      });
    });

    // --- Lightbox image zoom ---
    var lightbox = document.getElementById('lightbox');
    var lightboxImg = document.getElementById('lightbox-img');
    var lightboxCaption = document.getElementById('lightbox-caption');
    var lightboxClose = document.getElementById('lightbox-close');
    var lastFocus;

    function openLightbox(img) {
      if (!lightbox || !lightboxImg) return;
      lightboxImg.src = img.currentSrc || img.src;
      lightboxImg.alt = img.alt || '';
      var fig = img.closest('figure');
      var cap = fig ? fig.querySelector('figcaption') : null;
      if (lightboxCaption) {
        lightboxCaption.textContent = cap ? cap.textContent : img.alt || '';
      }
      lightbox.classList.add('open');
      lightbox.setAttribute('aria-hidden', 'false');
      lastFocus = img;
      lightboxClose.focus();
    }

    function closeLightbox() {
      if (!lightbox) return;
      lightbox.classList.remove('open');
      lightbox.setAttribute('aria-hidden', 'true');
      if (lastFocus) lastFocus.focus({ preventScroll: true });
    }

    document.querySelectorAll('.shot-frame img').forEach(function (img) {
      img.addEventListener('click', function () { openLightbox(img); });
      img.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openLightbox(img);
        }
      });
    });
    if (lightbox) {
      lightbox.addEventListener('click', function (e) {
        if (e.target === lightbox || e.target === lightboxImg || e.target === lightboxClose) {
          closeLightbox();
        }
      });
    }

    // --- Cheat sheet category filter ---
    document.querySelectorAll('[data-filter-group]').forEach(function (group) {
      var targetId = group.getAttribute('data-filter-group');
      var table = document.getElementById(targetId);
      if (!table) return;
      var buttons = Array.prototype.slice.call(group.querySelectorAll('.filter-chip'));
      var rows = Array.prototype.slice.call(table.querySelectorAll('tbody tr[data-cat]'));

      buttons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var cat = btn.getAttribute('data-filter');
          buttons.forEach(function (b) {
            b.classList.toggle('active', b === btn);
            b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
          });
          rows.forEach(function (row) {
            var cats = (row.getAttribute('data-cat') || '').split(/\s+/);
            var show = cat === 'all' || cats.indexOf(cat) !== -1;
            row.classList.toggle('is-hidden', !show);
          });
        });
      });
    });

    // --- Offline cross-page search modal ---
    var searchOverlay = document.getElementById('search-overlay');
    var searchInput = document.getElementById('search-input');
    var searchResults = document.getElementById('search-results');
    var searchTriggers = document.querySelectorAll('[data-open-search]');
    var searchCloseBtn = document.getElementById('search-close');
    var emptyLabel = searchResults ? searchResults.getAttribute('data-empty') || 'No results' : 'No results';
    var promptLabel = searchResults ? searchResults.getAttribute('data-prompt') || '' : '';

    function normalize(str) {
      return (str || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
    }

    function escapeHtml(str) {
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function renderSearch(query) {
      if (!searchResults) return;
      var index = Array.isArray(window.__MANUAL_SEARCH__) ? window.__MANUAL_SEARCH__ : [];
      var q = normalize(query);
      if (!q) {
        searchResults.innerHTML = '<div class="search-empty">' + escapeHtml(promptLabel) + '</div>';
        return;
      }
      var terms = q.split(' ').filter(Boolean);
      var scored = [];
      for (var i = 0; i < index.length; i++) {
        var entry = index[i];
        var titleN = normalize(entry.title);
        var pageN = normalize(entry.pageTitle);
        var kwN = normalize(entry.keywords);
        var bodyN = normalize(entry.body);
        var hay = titleN + ' ' + pageN + ' ' + kwN + ' ' + bodyN;
        var matchedAll = true;
        var score = 0;
        for (var t = 0; t < terms.length; t++) {
          var term = terms[t];
          if (hay.indexOf(term) === -1) {
            matchedAll = false;
            break;
          }
          if (titleN.indexOf(term) !== -1) score += 10;
          if (kwN.indexOf(term) !== -1) score += 6;
          if (pageN.indexOf(term) !== -1) score += 4;
          if (bodyN.indexOf(term) !== -1) score += 1;
        }
        if (matchedAll) {
          scored.push({ entry: entry, score: score });
        }
      }
      scored.sort(function (a, b) { return b.score - a.score; });
      if (scored.length === 0) {
        searchResults.innerHTML = '<div class="search-empty">' + escapeHtml(emptyLabel) + '</div>';
        return;
      }
      var html = scored.map(function (item) {
        var e = item.entry;
        var body = e.body.normalize('NFKC');
        var lower = body.toLowerCase();
        var term = terms.find(function (word) { return lower.includes(word); });
        var at = term ? lower.indexOf(term) : 0;
        var start = Math.max(0, at - 32);
        var end = at + (term ? term.length : 0);
        var snippet = (start ? '…' : '') + escapeHtml(body.slice(start, at))
          + (term ? '<mark>' + escapeHtml(body.slice(at, end)) + '</mark>' : '')
          + escapeHtml(body.slice(end, end + 85)) + (body.length > end + 85 ? '…' : '');
        return '<a class="search-hit" href="' + escapeHtml(e.href) + '">'
          + '<div class="search-hit-page">' + escapeHtml(e.pageTitle) + '</div>'
          + '<div class="search-hit-title">' + escapeHtml(e.title) + '</div>'
          + '<div class="search-hit-body">' + snippet + '</div>'
          + '</a>';
      }).join('');
      searchResults.innerHTML = html;
    }

    function openSearch() {
      if (!searchOverlay || !searchInput) return;
      if (lightbox.classList.contains('open') || searchOverlay.classList.contains('open')) return;
      setDrawer(false);
      lastFocus = document.activeElement;
      searchOverlay.classList.add('open');
      searchOverlay.setAttribute('aria-hidden', 'false');
      searchInput.value = '';
      renderSearch('');
      searchInput.focus();
    }

    function closeSearch() {
      if (!searchOverlay) return;
      searchOverlay.classList.remove('open');
      searchOverlay.setAttribute('aria-hidden', 'true');
      if (lastFocus) lastFocus.focus({ preventScroll: true });
    }

    searchTriggers.forEach(function (el) {
      el.addEventListener('click', openSearch);
    });
    if (searchCloseBtn) {
      searchCloseBtn.addEventListener('click', closeSearch);
    }
    if (searchOverlay) {
      searchOverlay.addEventListener('click', function (e) {
        if (e.target === searchOverlay) closeSearch();
      });
    }
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        renderSearch(searchInput.value);
      });
    }
    if (searchResults) {
      searchResults.addEventListener('click', function (e) {
        if (e.target && e.target.closest('a')) closeSearch();
      });
    }

    // --- Global keyboard shortcuts ---
    document.addEventListener('keydown', function (e) {
      if (e.isComposing) return;
      var dialog = document.querySelector('[role="dialog"].open');
      if (dialog && e.key === 'Tab') {
        var items = dialog.querySelectorAll('input,button,a[href]');
        var first = items[0];
        var last = items[items.length - 1];
        if (document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
      if (dialog === searchOverlay) {
        var hits = Array.from(searchResults.querySelectorAll('a'));
        var current = hits.indexOf(document.activeElement);
        if (e.key === 'Enter' && document.activeElement === searchInput && hits.length) {
          e.preventDefault();
          hits[0].click();
        }
        if (hits.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
          e.preventDefault();
          var next = current + (e.key === 'ArrowDown' ? 1 : -1);
          (next < -1 ? hits[hits.length - 1] : hits[next] || searchInput).focus();
        }
      }
      if (e.key === 'Escape') {
        if (lightbox && lightbox.classList.contains('open')) {
          closeLightbox();
          return;
        }
        if (searchOverlay && searchOverlay.classList.contains('open')) {
          closeSearch();
          return;
        }
        setDrawer(false);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openSearch();
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        var tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
          openSearch();
        }
      }
    });
  });
})();
