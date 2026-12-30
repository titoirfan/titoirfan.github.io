const MY_NAME = 'Irfan Tito Kurniawan';

// Longer author lists collapse to the first few names + "et al."
const AUTHOR_LIMIT = 6;
const AUTHORS_BEFORE_ET_AL = 3;

// publications.json link keys, in display order: [label, sprite icon id]
const LINKS = {
  paper: ['Paper', 'paper'],
  pdf: ['PDF', 'pdf'],
  code: ['Code', 'code'],
  project: ['Project', 'project'],
};

const THEME_COLORS = {
  light: '#faf9f6',
  dark: '#111317',
};

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into',
  'of', 'on', 'or', 'over', 'the', 'to', 'via', 'with',
]);

let publications = [];
let activeFilter = 'selected';
let availableFilters = [];
let prePrintFilter = null;
let syncScrollSpy = null;

setUpThemeToggle();
setUpCopyEmail();
setUpScrollSpy();
setUpPrintPublications();
loadPublications();

function setUpThemeToggle() {
  const button = document.getElementById('theme-toggle');
  if (!button) return;
  const root = document.documentElement;
  const metaTheme = document.getElementById('meta-theme-color');

  const updateButton = () => {
    const isDark = root.dataset.theme === 'dark';
    const nextLabel = isDark ? 'Switch to light theme' : 'Switch to dark theme';
    button.setAttribute('aria-label', nextLabel);
    button.title = nextLabel;
    if (metaTheme) metaTheme.content = isDark ? THEME_COLORS.dark : THEME_COLORS.light;
    button.replaceChildren(
      iconEl(isDark ? 'sun' : 'moon'),
      el('span', { className: 'theme-toggle-label' }, isDark ? 'Light mode' : 'Dark mode'),
    );
  };

  button.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch (e) {}
    updateButton();
  });

  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', event => {
    let saved = null;
    try { saved = localStorage.getItem('theme'); } catch (e) {}
    if (!saved) {
      root.dataset.theme = event.matches ? 'dark' : 'light';
      updateButton();
    }
  });

  updateButton();
}

function announce(message) {
  const region = document.getElementById('live-status');
  if (!region || !message) return;
  if (region.textContent === message) {
    region.textContent = '';
    requestAnimationFrame(() => { region.textContent = message; });
  } else {
    region.textContent = message;
  }
}

function setUpCopyEmail() {
  const button = document.getElementById('copy-email');
  if (!button) return;
  button.addEventListener('click', () =>
    copyText(button.dataset.copy, button, 'Copied email address to clipboard'));
}

async function writeClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {}
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;opacity:0';
  document.body.append(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) {}
  area.remove();
  return ok;
}

async function copyText(text, button, announceMessage = '') {
  if (!(await writeClipboard(text))) return;
  if (announceMessage) announce(announceMessage);

  if (!button._copyOriginal) {
    button._copyOriginal = {
      nodes: Array.from(button.childNodes, node => node.cloneNode(true)),
      ariaLabel: button.getAttribute('aria-label'),
      title: button.title,
      hasLabel: Boolean(button.querySelector('.copy-label')),
    };
  }

  const original = button._copyOriginal;
  button.classList.add('is-copied');
  if (original.hasLabel) {
    button.replaceChildren(iconEl('check'), el('span', { className: 'copy-label' }, 'Copied'));
  } else {
    button.replaceChildren(iconEl('check'));
    button.setAttribute('aria-label', 'Copied');
    button.title = 'Copied';
  }

  clearTimeout(button._copyTimer);
  button._copyTimer = setTimeout(() => {
    button.classList.remove('is-copied');
    button.replaceChildren(...original.nodes.map(node => node.cloneNode(true)));
    if (original.ariaLabel !== null) button.setAttribute('aria-label', original.ariaLabel);
    else button.removeAttribute('aria-label');
    button.title = original.title;
    button._copyOriginal = null;
  }, 1800);
}

function setUpScrollSpy() {
  const toc = document.querySelector('.toc');
  if (!toc) return;
  const links = Array.from(toc.querySelectorAll('a[href^="#"]'));
  const sections = links
    .map(link => document.getElementById(link.getAttribute('href').slice(1)))
    .filter(Boolean);
  if (!sections.length) return;

  let currentId = null;
  let suppressUntil = 0;
  let rafId = null;

  const setActive = id => {
    if (id === currentId) return;
    currentId = id;
    let activeLink = null;
    for (const link of links) {
      const match = link.getAttribute('href') === `#${id}`;
      link.classList.toggle('is-active', match);
      if (match) {
        link.setAttribute('aria-current', 'location');
        activeLink = link;
      } else {
        link.removeAttribute('aria-current');
      }
    }

    if (activeLink && toc.scrollWidth > toc.clientWidth) {
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const linkRect = activeLink.getBoundingClientRect();
      const tocRect = toc.getBoundingClientRect();
      const targetLeft =
        linkRect.left - tocRect.left + toc.scrollLeft - (toc.clientWidth - linkRect.width) / 2;
      toc.scrollTo({ left: Math.max(0, targetLeft), behavior: reduced ? 'auto' : 'smooth' });
    }
  };

  const lockTo = id => {
    suppressUntil = Date.now() + 900;
    setActive(id);
  };

  const updateFromScroll = () => {
    rafId = null;
    if (Date.now() < suppressUntil) return;
    if (window.scrollY < 40) return setActive(sections[0].id);
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 24) {
      return setActive(sections[sections.length - 1].id);
    }
    const threshold = Math.min(180, window.innerHeight * 0.28);
    let nextId = sections[0].id;
    for (const section of sections) {
      if (section.getBoundingClientRect().top <= threshold) nextId = section.id;
      else break;
    }
    setActive(nextId);
  };

  const scheduleUpdate = () => {
    if (rafId === null) rafId = requestAnimationFrame(updateFromScroll);
  };

  const activateHash = () => {
    const id = location.hash.slice(1);
    if (!id || !sections.some(section => section.id === id)) return false;
    lockTo(id);
    return true;
  };

  const cancelSuppress = () => { suppressUntil = 0; };

  for (const link of links) {
    link.addEventListener('click', () => lockTo(link.getAttribute('href').slice(1)));
  }

  window.addEventListener('touchstart', cancelSuppress, { passive: true });
  window.addEventListener('wheel', cancelSuppress, { passive: true });
  window.addEventListener('hashchange', activateHash);
  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate, { passive: true });

  syncScrollSpy = updateFromScroll;
  if (!activateHash()) updateFromScroll();
}

function setUpPrintPublications() {
  window.addEventListener('beforeprint', () => {
    if (!publications.length || activeFilter === 'all') return;
    prePrintFilter = activeFilter;
    setActiveFilter('all');
  });

  window.addEventListener('afterprint', () => {
    if (!prePrintFilter) return;
    const restore = prePrintFilter;
    prePrintFilter = null;
    setActiveFilter(restore);
  });
}

async function loadPublications() {
  const list = document.getElementById('pub-list');
  const filterBar = document.getElementById('pub-filters');
  try {
    const response = await fetch('publications.json');
    if (!response.ok) throw new Error(response.status);
    const data = await response.json();
    if (!Array.isArray(data?.publications)) throw new Error('Invalid publications payload');
    publications = data.publications;
  } catch (error) {
    console.error('Could not load publications.json:', error);
    list.replaceChildren(el('li', { className: 'muted' }, 'Could not load publications.'));
    filterBar.hidden = true;
    return;
  }

  availableFilters = buildFilters(publications);
  activeFilter = availableFilters[0]?.id || 'all';
  renderFilters(filterBar);
  renderPublications();
}

function buildFilters(items) {
  const total = items.length;
  const specs = [
    ['selected', 'Selected', n => `Showing ${n} selected publications`, p => p.selected === 1],
    ['all', 'All', n => `Showing all ${n} publications`, () => true],
    ['first', 'First-author', n => `Showing ${n} first-author publications`, p => p.authors?.[0]?.includes(MY_NAME)],
    ['code', 'Code', n => `Showing ${n} publications with code`, p => Boolean(p.links?.code)],
  ];

  return specs.flatMap(([id, name, announcement, test]) => {
    const count = id === 'all' ? total : items.filter(test).length;
    if (count === 0 || (id !== 'all' && count === total)) return [];
    return [{ id, label: `${name} (${count})`, announcement, test }];
  });
}

function setActiveFilter(id, { fromUser = false } = {}) {
  if (activeFilter === id) return;
  activeFilter = id;
  for (const tab of document.querySelectorAll('#pub-filters .filter-tab')) {
    tab.setAttribute('aria-pressed', String(tab.dataset.filter === activeFilter));
  }
  const shownCount = renderPublications();
  if (fromUser) {
    const filter = availableFilters.find(item => item.id === activeFilter);
    if (filter) announce(filter.announcement(shownCount));
  }
}

function renderFilters(container) {
  if (availableFilters.length <= 1) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }

  container.hidden = false;
  container.replaceChildren(...availableFilters.map(filter => {
    const button = el('button', {
      className: 'filter-tab',
      type: 'button',
      'aria-pressed': String(filter.id === activeFilter),
    }, filter.label);
    button.dataset.filter = filter.id;
    button.addEventListener('click', () => setActiveFilter(filter.id, { fromUser: true }));
    return button;
  }));
}

function renderPublications() {
  const filter = availableFilters.find(item => item.id === activeFilter);
  const shown = filter ? publications.filter(filter.test) : publications;
  document.getElementById('pub-heading').textContent =
    activeFilter === 'selected' ? 'Selected Publications' : 'Publications';

  const list = document.getElementById('pub-list');
  const hasThumbs = shown.some(pub => Boolean(pub.thumbnail));
  list.classList.toggle('has-years', !hasThumbs);

  let lastYear = null;
  list.replaceChildren(...shown.map((pub, index) => {
    const year = extractYear(pub.venue);
    const showYear = !hasThumbs && year && year !== lastYear;
    if (!hasThumbs && year) lastYear = year;
    return publicationItem(pub, index, { useYearGutter: !hasThumbs, showYear, year });
  }));

  const pubFooter = document.getElementById('pub-footer');
  if (pubFooter) {
    if (activeFilter !== 'all' && shown.length < publications.length) {
      const btn = el('button', { className: 'pub-footer-button', type: 'button' },
        `Show all ${publications.length} publications →`);
      btn.addEventListener('click', () => setActiveFilter('all', { fromUser: true }));
      pubFooter.replaceChildren(btn);
      pubFooter.hidden = false;
    } else {
      pubFooter.hidden = true;
      pubFooter.replaceChildren();
    }
  }

  syncScrollSpy?.();
  return shown.length;
}

function publicationItem(pub, index, { useYearGutter = false, showYear = false, year = '' } = {}) {
  const lead = pub.thumbnail
    ? el('a', { className: 'pub-thumb', href: pub.thumbnail },
        el('img', { src: pub.thumbnail, alt: `Thumbnail for ${pub.title}`, loading: 'lazy' }))
    : useYearGutter
      ? (showYear
          ? el('div', { className: 'pub-year' }, year)
          : el('div', { className: 'pub-year', 'aria-hidden': 'true' }))
      : null;

  const primaryHref = pub.links?.paper || pub.links?.pdf || pub.links?.project;
  const title = el('div', { className: 'pub-title' },
    primaryHref ? el('a', { href: primaryHref }, pub.title) : pub.title);

  const meta = el('div', { className: 'pub-meta' },
    el('em', {}, pub.venue),
    el('span', { className: 'venue-badge' }, inferVenueType(pub)),
  );
  if (pub.award) meta.append(el('span', { className: 'pub-award' }, pub.award));

  const actions = el('div', { className: 'pub-actions' });
  for (const [key, [label, icon]] of Object.entries(LINKS)) {
    const href = pub.links?.[key];
    if (href) actions.append(el('a', { className: 'action-chip', href }, iconEl(icon), label));
  }

  const drawers = [];
  const toggleButtons = [];

  const addDrawer = (id, label, icon, drawerNode) => {
    drawerNode.id = id;
    drawerNode.hidden = true;
    const button = el('button', {
      className: 'action-chip',
      type: 'button',
      'aria-expanded': 'false',
      'aria-controls': id,
    }, iconEl(icon), label);

    button.addEventListener('click', () => {
      const willOpen = drawerNode.hidden;
      for (const other of drawers) other.hidden = true;
      for (const otherBtn of toggleButtons) otherBtn.setAttribute('aria-expanded', 'false');
      drawerNode.hidden = !willOpen;
      button.setAttribute('aria-expanded', String(willOpen));
    });

    drawerNode.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !drawerNode.hidden) {
        drawerNode.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        button.focus();
      }
    });

    drawers.push(drawerNode);
    toggleButtons.push(button);
    actions.append(button);
  };

  if (pub.abstract) {
    addDrawer(`pub-abs-${index}`, 'Abstract', 'text',
      el('div', { className: 'pub-drawer' },
        el('div', { className: 'drawer-head' }, el('span', { className: 'drawer-label' }, 'Abstract')),
        el('p', {}, pub.abstract),
      ));
  }

  const bibtex = buildBibtex(pub);
  const copyBtn = el('button', { className: 'drawer-copy', type: 'button' },
    iconEl('copy'),
    el('span', { className: 'copy-label' }, 'Copy'),
  );
  copyBtn.addEventListener('click', () => copyText(bibtex, copyBtn, 'Copied BibTeX to clipboard'));

  addDrawer(`pub-bib-${index}`, 'BibTeX', 'quote',
    el('div', { className: 'pub-drawer' },
      el('div', { className: 'drawer-head' },
        el('span', { className: 'drawer-label' }, 'BibTeX'),
        copyBtn,
      ),
      el('pre', {}, el('code', {}, bibtex)),
    ));

  const body = el('div', { className: 'pub-body' },
    title, authorLine(pub.authors), meta, actions, ...drawers);
  return el('li', {}, ...[lead, body].filter(Boolean));
}

function extractYear(venue) {
  const match = venue.match(/\b(19|20)\d{2}\b/);
  return match ? match[0] : '';
}

function inferVenueType(pub) {
  if (pub.type) return pub.type;
  return /conference|symposium|workshop|proceedings/i.test(pub.venue) ? 'Conference' : 'Journal';
}

function escapeBibtex(text) {
  return String(text).replace(/\\?([&%#_$])/g, (match, ch) => (match.startsWith('\\') ? match : `\\${ch}`));
}

function buildBibtex(pub) {
  if (pub.bibtex) return pub.bibtex.trim();

  const isConf = inferVenueType(pub).toLowerCase() === 'conference';
  const year = extractYear(pub.venue);
  const venueClean = pub.venue
    .replace(/\s*\(\s*(?:19|20)\d{2}\s*\)\s*$/, '')
    .replace(/\s+(?:19|20)\d{2}(\s*\)\s*)$/, '$1')
    .trim();

  const firstAuthor = pub.authors?.[0] || 'author';
  const lastName = firstAuthor.trim().split(/\s+/).pop().toLowerCase().replace(/[^a-z0-9]/g, '');
  const titleWords = pub.title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word && !STOP_WORDS.has(word));
  const key = `${lastName}${year}${titleWords[0] || 'paper'}`;

  const fields = [
    `  author = {${pub.authors.map(escapeBibtex).join(' and ')}}`,
    `  title = {{${escapeBibtex(pub.title)}}}`,
    `  ${isConf ? 'booktitle' : 'journal'} = {${escapeBibtex(venueClean)}}`,
  ];
  if (year) fields.push(`  year = {${year}}`);

  const paperUrl = pub.links?.paper || pub.links?.pdf || '';
  if (paperUrl.startsWith('https://doi.org/')) {
    fields.push(`  doi = {${paperUrl.slice('https://doi.org/'.length)}}`);
  } else if (paperUrl) {
    fields.push(`  url = {${paperUrl}}`);
  }

  return `@${isConf ? 'inproceedings' : 'article'}{${key},\n${fields.join(',\n')}\n}`;
}

// If my name falls past the cut, keep it visible alongside the expand button
function authorLine(authors) {
  const line = el('div', { className: 'pub-authors' });
  const writeNames = names => names.forEach((name, i) => {
    if (i > 0) line.append(', ');
    line.append(name.includes(MY_NAME) ? el('span', { className: 'me' }, name) : name);
  });

  if (authors.length <= AUTHOR_LIMIT) {
    writeNames(authors);
    return line;
  }

  const expand = label => {
    const labelText = `Show all ${authors.length} authors`;
    const button = el('button', {
      className: 'et-al',
      type: 'button',
      title: labelText,
      'aria-label': labelText,
    }, label);
    button.addEventListener('click', () => {
      line.replaceChildren();
      writeNames(authors);
    });
    return button;
  };

  const me = authors.findIndex(name => name.includes(MY_NAME));
  if (me === AUTHORS_BEFORE_ET_AL) {
    writeNames(authors.slice(0, AUTHORS_BEFORE_ET_AL + 1));
    line.append(', ', expand('et al.'));
  } else if (me > AUTHORS_BEFORE_ET_AL) {
    writeNames(authors.slice(0, AUTHORS_BEFORE_ET_AL));
    if (me === authors.length - 1) {
      line.append(', ', expand('…'), ', ');
      writeNames([authors[me]]);
    } else {
      line.append(', …, ');
      writeNames([authors[me]]);
      line.append(', ', expand('et al.'));
    }
  } else {
    writeNames(authors.slice(0, AUTHORS_BEFORE_ET_AL));
    line.append(', ', expand('et al.'));
  }
  return line;
}

function iconEl(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `#icon-${name}`);
  svg.append(use);
  return svg;
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('aria-')) node.setAttribute(key, value);
    else node[key] = value;
  }
  node.append(...children);
  return node;
}
