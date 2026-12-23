/* ==========================================================================
   CommMed Pulse — Interactive Application Logic (Vanilla JS, Zero Deps)
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEYS = {
    bookmarks: 'commmed_bookmarks_v1',
    customNotes: 'commmed_custom_notes_v1',
    theme: 'commmed_theme_v1'
  };

  const CATEGORIES = [
    'All',
    'Immunization',
    'Communicable Diseases',
    'Demography & Surveys',
    'NCDs & Nutrition',
    'Global Health',
    'Policy & Health Systems'
  ];

  // Hydrated from data/updates.json
  let UPDATES_DATA = [];
  let OUTBREAKS_DATA = [];
  let JOURNALS_DATA = [];
  let PROGRAMMES_DATA = [];
  let CHART_DATASETS = {};
  let TIMELINE_DATA = [];
  let QUIZ_DATA = [];
  let PRIMARY_PORTALS = [];
  let META_DATA = {};

  // Application state
  const state = {
    scope: 'All',
    obFilter: 'All',
    journalFilter: 'All',
    progFilter: 'All',
    category: 'All',
    sort: 'newest',
    query: '',
    chartKey: 'nfhs',
    tlFilter: 'all',
    bookmarks: loadJson(STORAGE_KEYS.bookmarks, []),
    customNotes: loadJson(STORAGE_KEYS.customNotes, []),
    activeReaderId: null,
    quiz: {
      index: 0,
      score: 0,
      answered: false,
      selected: null,
      finished: false
    }
  };

  // Helpers
  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    if (!url) return null;
    try {
      const parsed = new URL(url);
      return (parsed.protocol === 'https:' || parsed.protocol === 'http:') ? parsed.href : null;
    } catch {
      return null;
    }
  }

  function getAllUpdates() {
    return [...state.customNotes, ...UPDATES_DATA];
  }

  function kickerClass(tone) {
    if (tone === 'terra') return 'kicker-tag kicker-tag--terra';
    if (tone === 'ochre') return 'kicker-tag kicker-tag--ochre';
    if (tone === 'sage') return 'kicker-tag kicker-tag--sage';
    return 'kicker-tag';
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove('is-show'), 2400);
  }

  // Theme management
  function initTheme() {
    const stored = localStorage.getItem(STORAGE_KEYS.theme);
    const preferred = stored || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    applyTheme(preferred);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_KEYS.theme, theme);
    const lbl = document.getElementById('label-theme');
    const icon = document.getElementById('icon-theme');
    if (lbl) lbl.textContent = theme === 'dark' ? 'Light Mode' : 'Dark Mode';
    if (icon) {
      icon.innerHTML = theme === 'dark'
        ? '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'
        : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
    }
  }

  // Bookmarks
  function isBookmarked(id) {
    return state.bookmarks.includes(id);
  }

  function toggleBookmark(id) {
    if (isBookmarked(id)) {
      state.bookmarks = state.bookmarks.filter(b => b !== id);
      showToast('Removed from saved list');
    } else {
      state.bookmarks.unshift(id);
      showToast('Saved to reading list');
    }
    saveJson(STORAGE_KEYS.bookmarks, state.bookmarks);
    updateSavedCount();
    renderFeed();
    renderLead();
    if (state.activeReaderId === id) {
      syncReaderBookmarkBtn(id);
    }
    if (document.getElementById('saved-drawer').classList.contains('is-open')) {
      renderSavedDrawer();
    }
  }

  function updateSavedCount() {
    const validCount = state.bookmarks.filter(id => getAllUpdates().some(u => u.id === id)).length;
    const badge = document.getElementById('saved-count');
    if (badge) badge.textContent = String(validCount);
  }

  // Render Lead Editorial Story & Right Rail
  function renderLead() {
    const lead = UPDATES_DATA.find(u => u.lead) || UPDATES_DATA[0];
    const leadEl = document.getElementById('lead-story-slot');
    if (leadEl && lead) {
      const saved = isBookmarked(lead.id);
      leadEl.innerHTML = `
        <div class="lead-story__media">
          <img src="${esc(lead.image)}" alt="${esc(lead.imageAlt || lead.title)}" />
        </div>
        <div class="lead-story__meta">
          <span class="${kickerClass(lead.kickerTone)}">${esc(lead.category)} · Lead Story</span>
          <span>${esc(lead.dateLabel)}</span>
          <span>${esc(lead.sourceAgency)}</span>
          <span>${esc(lead.readTime)}</span>
        </div>
        <h2 class="lead-story__title">
          <button type="button" data-open-id="${esc(lead.id)}">${esc(lead.title)}</button>
        </h2>
        <p class="lead-story__dek">${esc(lead.summary)}</p>
        <div class="lead-story__metrics" aria-label="Headline figures">
          <div>
            <div class="lead-metric__num">1 Cr+</div>
            <div class="lead-metric__lbl">Doses administered (9 mos)</div>
          </div>
          <div>
            <div class="lead-metric__num">~87%</div>
            <div class="lead-metric__lbl">Annual cohort coverage</div>
          </div>
          <div>
            <div class="lead-metric__num">6 States</div>
            <div class="lead-metric__lbl">At 100% target population</div>
          </div>
        </div>
        <div class="lead-story__foot">
          <button type="button" class="btn btn--primary" data-open-id="${esc(lead.id)}">Read Full Briefing</button>
          <button type="button" class="btn" data-toggle-save="${esc(lead.id)}">
            ${saved ? 'Saved in List' : 'Save for Revision'}
          </button>
          <a href="${esc(safeUrl(lead.sourceUrl) || '#')}" target="_blank" rel="noopener noreferrer" class="btn btn--ghost">Primary PIB Source ↗</a>
        </div>
      `;
    }

    const railIds = ['nfhs-6-release-2026', 'srs-2024-mmr-2026', 'tb-mukt-bharat-oct-2026', 'who-pandemic-hub-2026'];
    const railEl = document.getElementById('rail-dispatches');
    if (railEl) {
      railEl.innerHTML = railIds
        .map(id => UPDATES_DATA.find(u => u.id === id))
        .filter(Boolean)
        .map(item => `
          <article class="rail-item">
            <div class="rail-item__meta">
              <span style="color:var(--accent-teal-ink);font-weight:600;text-transform:uppercase;">${esc(item.scope)}</span>
              <span>·</span>
              <span>${esc(item.dateLabel)}</span>
            </div>
            <h3 class="rail-item__title">
              <button type="button" data-open-id="${esc(item.id)}">${esc(item.title)}</button>
            </h3>
            <p class="rail-item__snippet">${esc(item.keyMetric)} — ${esc(item.sourceAgency)}</p>
          </article>
        `).join('');
    }
  }

  // Category filter pills
  function renderCategoryPills() {
    const container = document.getElementById('category-pills');
    if (!container) return;
    container.innerHTML = CATEGORIES.map(cat => `
      <button type="button" class="pill-btn ${state.category === cat ? 'is-active' : ''}" data-category="${esc(cat)}">
        ${esc(cat)}
      </button>
    `).join('');
  }

  // Filtered updates list
  function getFilteredUpdates() {
    const q = state.query.trim().toLowerCase();
    const list = getAllUpdates().filter(u => {
      if (state.scope !== 'All' && u.scope !== state.scope) return false;
      if (state.category !== 'All' && u.category !== state.category) return false;
      if (q) {
        const hay = [u.title, u.summary, u.sourceAgency, u.category, u.keyMetric, ...(u.tags || [])]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (state.sort === 'newest') {
      list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    } else if (state.sort === 'high-yield') {
      list.sort((a, b) => (b.highYield ? 1 : 0) - (a.highYield ? 1 : 0) || (b.date || '').localeCompare(a.date || ''));
    } else if (state.sort === 'title') {
      list.sort((a, b) => a.title.localeCompare(b.title));
    }
    return list;
  }

  function renderFeed() {
    const all = getAllUpdates();
    const totalStat = document.getElementById('stat-total-updates');
    if (totalStat) totalStat.textContent = String(all.length);

    const items = getFilteredUpdates();
    const countEl = document.getElementById('feed-count');
    if (countEl) {
      countEl.textContent = `Showing ${items.length} of ${all.length} update${all.length === 1 ? '' : 's'}`;
    }

    const resetBtn = document.getElementById('btn-reset-filters');
    if (resetBtn) {
      const hasFilter = state.scope !== 'All' || state.category !== 'All' || state.query.trim() !== '';
      resetBtn.style.display = hasFilter ? 'inline-flex' : 'none';
    }

    const grid = document.getElementById('articles-grid');
    if (!grid) return;

    if (!items.length) {
      grid.innerHTML = `
        <div class="empty-state">
          <p style="font-family:var(--font-serif);font-size:1.25rem;margin:0 0 0.4rem;">No matching briefings found</p>
          <p style="font-size:0.86rem;margin:0 0 1rem;">Try broadening your search keyword or switching scope back to All.</p>
          <button type="button" class="btn btn--primary" id="empty-reset-btn">Clear Filters</button>
        </div>
      `;
      const btn = document.getElementById('empty-reset-btn');
      if (btn) btn.addEventListener('click', resetFilters);
      return;
    }

    grid.innerHTML = items.map(u => {
      const saved = isBookmarked(u.id);
      const isCustom = Boolean(u.isCustom);
      return `
        <article class="article-card">
          ${u.image ? `
            <div class="article-card__media">
              <img src="${esc(u.image)}" alt="${esc(u.imageAlt || u.title)}" />
            </div>
          ` : ''}
          <div class="article-card__body">
            <div class="article-card__meta">
              <span class="${kickerClass(u.kickerTone)}">${esc(isCustom ? 'Local Note' : u.category)}</span>
              <span class="article-card__date">${esc(u.dateLabel)}</span>
            </div>
            <h3 class="article-card__title">
              <button type="button" data-open-id="${esc(u.id)}">${esc(u.title)}</button>
            </h3>
            <p class="article-card__summary">${esc(u.summary)}</p>
            ${u.keyMetric ? `<div class="article-card__key">${esc(u.keyMetric)}</div>` : ''}
            <div class="article-card__foot">
              <span class="article-card__source" title="${esc(u.sourceAgency)}">${esc(u.scope)} · ${esc(u.sourceAgency)}</span>
              <div class="article-card__actions">
                ${isCustom ? `
                  <button type="button" class="icon-btn" data-delete-note="${esc(u.id)}" aria-label="Delete local note" title="Delete local note">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m5 0V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2"/></svg>
                  </button>
                ` : ''}
                <button type="button" class="icon-btn ${saved ? 'is-saved' : ''}" data-toggle-save="${esc(u.id)}" aria-label="${saved ? 'Remove bookmark' : 'Save briefing'}" title="${saved ? 'Saved' : 'Save briefing'}">
                  <svg viewBox="0 0 24 24" fill="${saved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
                </button>
              </div>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function resetFilters() {
    state.scope = 'All';
    state.category = 'All';
    state.query = '';
    const input = document.getElementById('search-input');
    if (input) input.value = '';
    document.querySelectorAll('[data-scope]').forEach(b => b.classList.toggle('is-active', b.dataset.scope === 'All'));
    renderCategoryPills();
    renderFeed();
  }

  // Interactive SVG Charts
  function renderChart(key) {
    state.chartKey = key;
    const ds = CHART_DATASETS[key];
    if (!ds) return;

    document.getElementById('chart-title').textContent = ds.title;
    document.getElementById('chart-subtitle').textContent = ds.subtitle;
    document.getElementById('chart-source').textContent = ds.source;

    const legendEl = document.getElementById('chart-legend');
    if (ds.type === 'grouped-bar') {
      legendEl.innerHTML = ds.series.map(s => `
        <span><i class="legend-swatch" style="background:${s.color};"></i>${esc(s.name)}</span>
      `).join('');
    } else {
      legendEl.innerHTML = `
        <span><i class="legend-swatch" style="background:var(--accent-teal);"></i>State / UT</span>
        <span><i class="legend-swatch" style="background:var(--accent-ochre);"></i>National Avg (~87%)</span>
      `;
    }

    const stage = document.getElementById('chart-stage');
    if (ds.type === 'grouped-bar') {
      stage.innerHTML = buildGroupedBarSvg(ds);
    } else {
      stage.innerHTML = buildHorizontalBarSvg(ds);
    }

    attachChartTooltips();
  }

  function buildGroupedBarSvg(ds) {
    const W = 820;
    const H = 310;
    const pad = { top: 24, right: 20, bottom: 58, left: 48 };
    const cw = W - pad.left - pad.right;
    const ch = H - pad.top - pad.bottom;
    const steps = 4;

    const gridLines = Array.from({ length: steps + 1 }, (_, i) => {
      const val = (ds.maxVal / steps) * i;
      const y = pad.top + ch - (val / ds.maxVal) * ch;
      return `
        <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--rule-hairline)" stroke-dasharray="${i === 0 ? 'none' : '3 3'}" />
        <text x="${pad.left - 10}" y="${y + 4}" text-anchor="end" font-family="var(--font-mono)" font-size="11" fill="var(--ink-muted)">${Math.round(val)}</text>
      `;
    }).join('');

    const groupW = cw / ds.items.length;
    const bars = ds.items.map((item, idx) => {
      const activeSeries = ds.series.filter(s => item[s.key] !== null && item[s.key] !== undefined);
      const innerPad = Math.max(10, groupW * 0.18);
      const avail = groupW - innerPad * 2;
      const gap = 5;
      const barW = Math.min(34, (avail - gap * (activeSeries.length - 1)) / activeSeries.length);
      const totalBarsW = barW * activeSeries.length + gap * (activeSeries.length - 1);
      const startX = pad.left + idx * groupW + (groupW - totalBarsW) / 2;

      const rects = activeSeries.map((s, si) => {
        const val = item[s.key];
        const bh = Math.max(2, (val / ds.maxVal) * ch);
        const x = startX + si * (barW + gap);
        const y = pad.top + ch - bh;
        const cleanLbl = item.label.replace(/\n/g, ' ');
        const tip = `${cleanLbl} · ${s.name}: ${val}${ds.unit}${item.note && s.key === 'curr' ? ' (' + item.note + ')' : ''}`;
        return `
          <g class="chart-bar-hit" data-tip="${esc(tip)}" style="cursor:pointer;">
            <rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="2" fill="${s.color}" opacity="${s.key === 'prev' ? '0.62' : '0.95'}" />
            <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" font-weight="600" fill="var(--ink-secondary)">${val}</text>
          </g>
        `;
      }).join('');

      const labelLines = item.label.split('\n');
      const cx = pad.left + idx * groupW + groupW / 2;
      const lbl = labelLines.map((line, li) =>
        `<text x="${cx}" y="${pad.top + ch + 18 + li * 14}" text-anchor="middle" font-family="var(--font-sans)" font-size="11.5" fill="var(--ink-secondary)">${esc(line)}</text>`
      ).join('');

      return rects + lbl;
    }).join('');

    return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${gridLines}${bars}</svg>`;
  }

  function buildHorizontalBarSvg(ds) {
    const W = 820;
    const rowH = 30;
    const pad = { top: 18, right: 58, bottom: 26, left: 235 };
    const H = pad.top + pad.bottom + ds.items.length * rowH;
    const cw = W - pad.left - pad.right;

    const grid = [0, 25, 50, 75, 100].map(val => {
      const x = pad.left + (val / ds.maxVal) * cw;
      return `
        <line x1="${x}" y1="${pad.top - 6}" x2="${x}" y2="${H - pad.bottom}" stroke="var(--rule-hairline)" stroke-dasharray="${val === 0 ? 'none' : '3 3'}" />
        <text x="${x}" y="${H - 8}" text-anchor="middle" font-family="var(--font-mono)" font-size="11" fill="var(--ink-muted)">${val}%</text>
      `;
    }).join('');

    const rows = ds.items.map((item, i) => {
      const y = pad.top + i * rowH;
      const barW = Math.max(4, (item.value / ds.maxVal) * cw);
      const color = item.highlight ? 'var(--accent-ochre)' : 'var(--accent-teal)';
      const tip = `${item.label}: ${item.value}% — ${item.note}`;
      return `
        <g class="chart-bar-hit" data-tip="${esc(tip)}" style="cursor:pointer;">
          <text x="${pad.left - 12}" y="${y + 18}" text-anchor="end" font-family="var(--font-sans)" font-size="11.5" font-weight="${item.highlight ? '600' : '400'}" fill="${item.highlight ? 'var(--ink-primary)' : 'var(--ink-secondary)'}">${esc(item.label)}</text>
          <rect x="${pad.left}" y="${y + 5}" width="${cw}" height="18" rx="2" fill="var(--bg-subtle)" />
          <rect x="${pad.left}" y="${y + 5}" width="${barW}" height="18" rx="2" fill="${color}" />
          <text x="${pad.left + barW + 8}" y="${y + 18}" font-family="var(--font-mono)" font-size="11" font-weight="600" fill="var(--ink-primary)">${item.value}%</text>
        </g>
      `;
    }).join('');

    return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${grid}${rows}</svg>`;
  }

  function attachChartTooltips() {
    const tipEl = document.getElementById('chart-tooltip');
    if (!tipEl) return;
    document.querySelectorAll('.chart-bar-hit').forEach(node => {
      node.addEventListener('mouseenter', e => {
        tipEl.textContent = node.dataset.tip || '';
        tipEl.classList.add('is-visible');
        moveTip(e);
      });
      node.addEventListener('mousemove', moveTip);
      node.addEventListener('mouseleave', () => tipEl.classList.remove('is-visible'));
    });

    function moveTip(e) {
      const offset = 14;
      const x = Math.min(window.innerWidth - 255, e.clientX + offset);
      const y = Math.max(12, e.clientY - 42);
      tipEl.style.left = `${x}px`;
      tipEl.style.top = `${y}px`;
    }
  }

  // Timeline & Portals
  function renderTimeline() {
    const el = document.getElementById('timeline-list');
    if (!el) return;
    const filtered = TIMELINE_DATA.filter(item => state.tlFilter === 'all' || item.type === state.tlFilter);
    el.innerHTML = filtered.map(item => `
      <div class="tl-item tl-item--${esc(item.type)}">
        <div class="tl-item__date">
          <span>${esc(item.date)}</span>
          <span class="${kickerClass(item.type === 'upcoming' ? 'ochre' : item.type === 'global' ? 'terra' : 'teal')}">${esc(item.badge)}</span>
        </div>
        <h3 class="tl-item__title">${esc(item.title)}</h3>
        <p class="tl-item__desc">${esc(item.desc)}</p>
      </div>
    `).join('');
  }

  function renderPortals() {
    const el = document.getElementById('portal-list');
    if (!el) return;
    el.innerHTML = PRIMARY_PORTALS.map(p => `
      <li>
        <a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.name)} ↗</a>
        <span>${esc(p.desc)}</span>
      </li>
    `).join('');
  }

  // Quiz
  function renderQuiz() {
    const shell = document.getElementById('quiz-shell');
    if (!shell) return;
    const q = state.quiz;

    if (q.finished) {
      const pct = Math.round((q.score / QUIZ_DATA.length) * 100);
      const msg = pct >= 85
        ? 'Excellent recall of current national & global Community Medicine updates.'
        : pct >= 60
          ? 'Strong foundation. Revisit the highlighted briefings above for missed items.'
          : 'Good warm-up—use the High-Yield feed filter and one-page print sheet to revise.';
      shell.innerHTML = `
        <div class="quiz-bar">
          <span>Quiz Complete</span>
          <span>${QUIZ_DATA.length} of ${QUIZ_DATA.length}</span>
        </div>
        <div class="quiz-body">
          <div class="quiz-summary">
            <div class="quiz-summary__score">${q.score} / ${QUIZ_DATA.length}</div>
            <p style="font-family:var(--font-mono);font-size:0.84rem;color:var(--ink-muted);margin:0.4rem 0 0.75rem;">${pct}% accuracy</p>
            <p style="max-width:46ch;margin:0 auto 1.5rem;color:var(--ink-secondary);">${esc(msg)}</p>
            <button type="button" class="btn btn--primary" id="quiz-restart-btn">Retake Quiz</button>
          </div>
        </div>
      `;
      document.getElementById('quiz-restart-btn').addEventListener('click', () => {
        state.quiz = { index: 0, score: 0, answered: false, selected: null, finished: false };
        renderQuiz();
      });
      return;
    }

    const item = QUIZ_DATA[q.index];
    const progressPct = ((q.index + (q.answered ? 1 : 0)) / QUIZ_DATA.length) * 100;
    const letters = ['A', 'B', 'C', 'D'];

    shell.innerHTML = `
      <div class="quiz-bar">
        <span>Question ${q.index + 1} of ${QUIZ_DATA.length}</span>
        <div class="quiz-progress" aria-hidden="true"><div class="quiz-progress__fill" style="width:${progressPct}%;"></div></div>
        <span>Score: ${q.score}</span>
      </div>
      <div class="quiz-body">
        <span class="quiz-tag">${esc(item.tag)}</span>
        <h3 class="quiz-question">${esc(item.question)}</h3>
        <div class="quiz-options">
          ${item.options.map((opt, idx) => {
            let cls = 'quiz-opt';
            if (q.answered) {
              if (idx === item.answer) cls += ' is-correct';
              else if (idx === q.selected) cls += ' is-wrong';
            }
            return `
              <button type="button" class="${cls}" data-quiz-opt="${idx}" ${q.answered ? 'disabled' : ''}>
                <span class="quiz-opt__letter">${letters[idx]}</span>
                <span>${esc(opt)}</span>
              </button>
            `;
          }).join('')}
        </div>
        ${q.answered ? `
          <div class="quiz-feedback ${q.selected === item.answer ? '' : 'is-wrong'}">
            <strong>${q.selected === item.answer ? 'Correct' : 'Not quite — correct answer is ' + letters[item.answer]}</strong>
            <p style="margin:0 0 0.35rem;">${esc(item.explanation)}</p>
            <span style="font-family:var(--font-mono);font-size:0.72rem;color:var(--ink-muted);">Source: ${esc(item.source)}</span>
          </div>
          <div class="quiz-foot">
            <span style="font-size:0.78rem;color:var(--ink-muted);font-family:var(--font-mono);">Verified against 2024–2026 primary sources</span>
            <button type="button" class="btn btn--primary" id="quiz-next-btn">
              ${q.index === QUIZ_DATA.length - 1 ? 'See Final Score' : 'Next Question →'}
            </button>
          </div>
        ` : ''}
      </div>
    `;

    shell.querySelectorAll('[data-quiz-opt]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (state.quiz.answered) return;
        const chosen = Number(btn.dataset.quizOpt);
        state.quiz.answered = true;
        state.quiz.selected = chosen;
        if (chosen === item.answer) state.quiz.score += 1;
        renderQuiz();
      });
    });

    const nextBtn = document.getElementById('quiz-next-btn');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (state.quiz.index === QUIZ_DATA.length - 1) {
          state.quiz.finished = true;
        } else {
          state.quiz.index += 1;
          state.quiz.answered = false;
          state.quiz.selected = null;
        }
        renderQuiz();
      });
    }
  }

  // Drawers & Modals
  function closeAllOverlays() {
    document.getElementById('backdrop').classList.remove('is-open');
    document.getElementById('reader-drawer').classList.remove('is-open');
    document.getElementById('reader-drawer').setAttribute('aria-hidden', 'true');
    document.getElementById('saved-drawer').classList.remove('is-open');
    document.getElementById('saved-drawer').setAttribute('aria-hidden', 'true');
    document.getElementById('add-note-modal').classList.remove('is-open');
    document.getElementById('add-note-modal').setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    state.activeReaderId = null;
  }

  function syncReaderBookmarkBtn(id) {
    const btn = document.getElementById('reader-bookmark-btn');
    if (!btn) return;
    const saved = isBookmarked(id);
    btn.classList.toggle('btn--primary', saved);
    btn.querySelector('span').textContent = saved ? 'Saved' : 'Save';
    const svg = btn.querySelector('svg');
    if (svg) svg.setAttribute('fill', saved ? 'currentColor' : 'none');
  }

  function renderOutbreaks() {
    const sumEl = document.getElementById('outbreak-summary');
    const gridEl = document.getElementById('outbreaks-grid');
    if (!gridEl) return;

    const list = OUTBREAKS_DATA.filter(ob => state.obFilter === 'All' || ob.scope === state.obFilter);
    const indiaCount = OUTBREAKS_DATA.filter(ob => ob.scope === 'India').length;
    if (sumEl) {
      sumEl.innerHTML = `
        <span><strong>${list.length}</strong> ${state.obFilter === 'All' ? 'active WHO DON bulletins' : state.obFilter + ' outbreak alert(s)'} · <strong>${indiaCount}</strong> India focus (Telangana NiV) · Verified through 20 Dec 2026</span>
        <span class="outbreak-legend" aria-label="WHO risk level legend">
          <span class="outbreak-legend__item"><i class="risk-dot risk-dot--high"></i>Very High</span>
          <span class="outbreak-legend__item"><i class="risk-dot risk-dot--moderate"></i>Moderate / Elevated</span>
          <span class="outbreak-legend__item"><i class="risk-dot risk-dot--low"></i>Low Global</span>
        </span>
      `;
    }

    if (!list.length) {
      gridEl.innerHTML = `<div class="empty-state"><p style="margin:0;">No outbreak bulletins match this filter.</p></div>`;
      return;
    }

    gridEl.innerHTML = list.map(ob => {
      const riskCls = ob.riskLevel === 'high' ? 'risk-badge--high' : ob.riskLevel === 'moderate' ? 'risk-badge--moderate' : 'risk-badge--low';
      const cardCls = ob.scope === 'India' ? 'outbreak-card outbreak-card--india' : 'outbreak-card';
      const url = safeUrl(ob.sourceUrl);
      return `
        <article class="${cardCls}">
          <div class="outbreak-card__top">
            <span class="risk-badge ${riskCls}">${esc(ob.riskLabel)}</span>
            <span class="outbreak-card__don">${esc(ob.donId)} · ${esc(ob.dateLabel)}</span>
          </div>
          <h3 class="outbreak-card__title">
            <button type="button" data-open-outbreak="${esc(ob.id)}">${esc(ob.title)}</button>
          </h3>
          <p class="outbreak-card__sub">${esc(ob.region)} · ${esc(ob.pathogen)}</p>
          <div class="outbreak-metrics" aria-label="Outbreak metrics">
            <div>
              <div class="outbreak-metric__val">${esc(ob.cases)}</div>
              <div class="outbreak-metric__lbl">Confirmed</div>
            </div>
            <div>
              <div class="outbreak-metric__val">${esc(ob.deaths)}</div>
              <div class="outbreak-metric__lbl">Deaths</div>
            </div>
            <div>
              <div class="outbreak-metric__val">${esc(ob.cfr)}</div>
              <div class="outbreak-metric__lbl">CFR / Status</div>
            </div>
          </div>
          <p class="outbreak-card__desc">${esc(ob.summary)}</p>
          <div class="outbreak-card__exposure"><strong>Exposure:</strong>${esc(ob.exposure)}</div>
          <div class="outbreak-card__foot">
            <button type="button" class="btn btn--sm btn--primary" data-open-outbreak="${esc(ob.id)}">View Situation Brief</button>
            ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="btn btn--sm btn--ghost">WHO Bulletin ↗</a>` : ''}
          </div>
        </article>
      `;
    }).join('');
  }

  function openOutbreakReader(id) {
    const ob = OUTBREAKS_DATA.find(x => x.id === id);
    if (!ob) return;
    closeAllOverlays();
    state.activeReaderId = null;
    document.getElementById('reader-meta').textContent = `Outbreak Watch · ${ob.donId}`;
    const bmBtn = document.getElementById('reader-bookmark-btn');
    if (bmBtn) bmBtn.style.display = 'none';

    const riskCls = ob.riskLevel === 'high' ? 'terra' : ob.riskLevel === 'moderate' ? 'ochre' : 'teal';
    const url = safeUrl(ob.sourceUrl);
    const content = document.getElementById('reader-content');
    content.innerHTML = `
      <span class="${kickerClass(riskCls)}">${esc(ob.riskLabel)} · ${esc(ob.scope)}</span>
      <h2 class="reader-title" id="reader-title-heading">${esc(ob.title)}</h2>
      <div class="reader-byline">
        <span>${esc(ob.dateLabel)}</span>
        <span>${esc(ob.region)}</span>
        <span>${esc(ob.pathogen)}</span>
      </div>
      <div class="reader-box" style="margin-top:0;">
        <h4>Situation Metrics (${esc(ob.donId)})</h4>
        <table class="reader-table">
          <thead><tr><th>Indicator</th><th>Value</th></tr></thead>
          <tbody>
            <tr><td>Confirmed cases</td><td>${esc(ob.cases)}</td></tr>
            <tr><td>Deaths</td><td>${esc(ob.deaths)}</td></tr>
            <tr><td>Case fatality / status</td><td>${esc(ob.cfr)}</td></tr>
            <tr><td>WHO risk level</td><td>${esc(ob.riskLabel)}</td></tr>
          </tbody>
        </table>
      </div>
      <div class="reader-prose">
        <p>${esc(ob.summary)}</p>
        <p><strong>Exposure &amp; Transmission:</strong> ${esc(ob.exposure)}</p>
        <p><strong>Context &amp; History:</strong> ${esc(ob.history)}</p>
      </div>
      ${ob.response && ob.response.length ? `
        <div class="reader-box">
          <h4>Public Health Response</h4>
          <ul>${ob.response.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
        </div>
      ` : ''}
      ${ob.examNote ? `
        <div class="exam-box">
          <strong>Epidemiology &amp; Exam Note</strong>
          ${esc(ob.examNote)}
        </div>
      ` : ''}
      <div class="citation-box">
        <span style="font-family:var(--font-mono);font-size:0.7rem;text-transform:uppercase;letter-spacing:0.06em;color:var(--ink-muted);">Primary Citation</span>
        <div class="citation-box__text">${esc(ob.citation)}</div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
          <button type="button" class="btn btn--sm" id="btn-copy-citation">Copy Citation</button>
          ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="btn btn--sm btn--primary">Open WHO DON ↗</a>` : ''}
        </div>
      </div>
    `;

    content.scrollTop = 0;
    document.getElementById('backdrop').classList.add('is-open');
    const drawer = document.getElementById('reader-drawer');
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    const copyBtn = document.getElementById('btn-copy-citation');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(ob.citation).then(() => showToast('Citation copied to clipboard'));
        } else {
          showToast('Copy unavailable in this browser');
        }
      });
    }
  }

  function renderJournalPills() {
    const el = document.getElementById('journal-pills');
    if (!el) return;
    const names = ['All', ...Array.from(new Set(JOURNALS_DATA.map(j => j.journal)))];
    el.innerHTML = names.map(name => `
      <button type="button" class="pill-btn ${state.journalFilter === name ? 'is-active' : ''}" data-journal-filter="${esc(name)}">
        ${esc(name)}${name === 'All' ? ` (${JOURNALS_DATA.length})` : ''}
      </button>
    `).join('');
  }

  function renderJournals() {
    const grid = document.getElementById('journals-grid');
    if (!grid) return;
    const list = JOURNALS_DATA.filter(j => state.journalFilter === 'All' || j.journal === state.journalFilter);
    if (!list.length) {
      grid.innerHTML = `<div class="empty-state"><p style="margin:0;">No journal articles match this filter.</p></div>`;
      return;
    }
    grid.innerHTML = list.map(j => {
      const pUrl = safeUrl(j.pubmedUrl);
      const dUrl = safeUrl(j.doiUrl);
      return `
        <article class="journal-card">
          <div class="journal-card__top">
            <span class="journal-badge journal-badge--${esc(j.tier || 'default')}">${esc(j.journal)}</span>
            <span class="journal-card__meta">${esc(j.studyType)} · ${esc(j.dateLabel)}</span>
          </div>
          <h3 class="journal-card__title">
            <button type="button" data-open-journal="${esc(j.id)}">${esc(j.title)}</button>
          </h3>
          <div class="journal-finding">${esc(j.keyFinding)}</div>
          <p class="journal-card__summary">${esc(j.summary)}</p>
          <div class="journal-card__foot">
            <button type="button" class="btn btn--sm btn--primary" data-open-journal="${esc(j.id)}">Read Summary</button>
            <div class="journal-card__links">
              ${pUrl ? `<a href="${esc(pUrl)}" target="_blank" rel="noopener noreferrer">PMID ${esc(j.pmid)} ↗</a>` : ''}
              ${dUrl ? `<span style="color:var(--ink-muted);">·</span><a href="${esc(dUrl)}" target="_blank" rel="noopener noreferrer">DOI ↗</a>` : ''}
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function openJournalReader(id) {
    const j = JOURNALS_DATA.find(x => x.id === id);
    if (!j) return;
    closeAllOverlays();
    state.activeReaderId = null;
    document.getElementById('reader-meta').textContent = `Journal Digest · ${j.journal}`;
    const bmBtn = document.getElementById('reader-bookmark-btn');
    if (bmBtn) bmBtn.style.display = 'none';

    const pUrl = safeUrl(j.pubmedUrl);
    const dUrl = safeUrl(j.doiUrl);
    const content = document.getElementById('reader-content');
    content.innerHTML = `
      <span class="journal-badge journal-badge--${esc(j.tier || 'default')}">${esc(j.journalFull || j.journal)}</span>
      <h2 class="reader-title" id="reader-title-heading">${esc(j.title)}</h2>
      <div class="reader-byline">
        <span>${esc(j.dateLabel)}</span>
        <span>${esc(j.studyType)}</span>
        <span>PMID: ${esc(j.pmid)}</span>
      </div>
      <div class="reader-box" style="margin-top:0;">
        <h4>Headline Finding</h4>
        <p style="margin:0;font-family:var(--font-mono);font-size:0.86rem;color:var(--accent-teal-ink);font-weight:600;">${esc(j.keyFinding)}</p>
      </div>
      <div class="reader-prose">
        <p>${esc(j.summary)}</p>
        <p>${esc(j.details)}</p>
      </div>
      <div class="exam-box">
        <strong>Community Medicine &amp; Policy Relevance</strong>
        ${esc(j.relevance)}
      </div>
      <div class="citation-box">
        <span style="font-family:var(--font-mono);font-size:0.7rem;text-transform:uppercase;letter-spacing:0.06em;color:var(--ink-muted);">Vancouver Citation (PubMed Verified)</span>
        <div class="citation-box__text">${esc(j.citation)}</div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
          <button type="button" class="btn btn--sm" id="btn-copy-citation">Copy Citation</button>
          ${pUrl ? `<a href="${esc(pUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn--sm btn--primary">Open PubMed ↗</a>` : ''}
          ${dUrl ? `<a href="${esc(dUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn--sm">Open DOI ↗</a>` : ''}
        </div>
      </div>
    `;

    content.scrollTop = 0;
    document.getElementById('backdrop').classList.add('is-open');
    const drawer = document.getElementById('reader-drawer');
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    const copyBtn = document.getElementById('btn-copy-citation');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(j.citation).then(() => showToast('Citation copied to clipboard'));
        } else {
          showToast('Copy unavailable in this browser');
        }
      });
    }
  }

  function renderProgrammePills() {
    const el = document.getElementById('programme-pills');
    if (!el) return;
    const pillars = ['All', ...Array.from(new Set(PROGRAMMES_DATA.map(p => p.pillar)))];
    el.innerHTML = pillars.map(name => `
      <button type="button" class="pill-btn ${state.progFilter === name ? 'is-active' : ''}" data-prog-filter="${esc(name)}">
        ${esc(name)}${name === 'All' ? ` (${PROGRAMMES_DATA.length})` : ''}
      </button>
    `).join('');
  }

  function renderProgrammes() {
    const grid = document.getElementById('programmes-grid');
    if (!grid) return;
    const list = PROGRAMMES_DATA.filter(p => state.progFilter === 'All' || p.pillar === state.progFilter);
    renderProgrammesTable(list);
    if (!list.length) {
      grid.innerHTML = `<div class="empty-state"><p style="margin:0;">No health programmes match this pillar.</p></div>`;
      return;
    }
    grid.innerHTML = list.map(p => {
      const toneCls = p.tone === 'terra' ? 'prog-acronym--terra' : p.tone === 'ochre' ? 'prog-acronym--ochre' : p.tone === 'sage' ? 'prog-acronym--sage' : '';
      const latest = (p.recentUpdates && p.recentUpdates[0]) || null;
      return `
        <article class="prog-card">
          <div class="prog-card__top">
            <span class="prog-acronym ${toneCls}">${esc(p.acronym)}</span>
            <span class="prog-launched">${esc(p.launched)}</span>
          </div>
          <h3 class="prog-card__title">
            <button type="button" data-open-prog="${esc(p.id)}">${esc(p.name)}</button>
          </h3>
          <p class="prog-card__target">Target: ${esc(p.target)}</p>
          <p class="prog-card__summary">${esc(p.summary)}</p>
          ${latest ? `<div class="prog-card__latest"><strong>${esc(latest.date)}</strong>${esc(latest.text)}</div>` : ''}
          <div class="prog-card__stat">${esc(p.keyStat)}</div>
          <div class="prog-card__foot">
            <span title="Portal or Helpline">${esc(p.helpline)}</span>
            <button type="button" class="btn btn--sm btn--primary" data-open-prog="${esc(p.id)}">Objectives &amp; Updates</button>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderProgrammesTable(list) {
    const tbody = document.getElementById('programmes-table-body');
    const lbl = document.getElementById('matrix-count-label');
    if (lbl) {
      const filterText = state.progFilter === 'All' ? 'All pillars' : state.progFilter;
      lbl.textContent = `Showing ${list.length} of ${PROGRAMMES_DATA.length} programmes (${filterText}) · Click any name for full brief.`;
    }
    if (!tbody) return;
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:1.5rem;">No programmes match this filter.</td></tr>`;
      return;
    }
    tbody.innerHTML = list.map(p => {
      const obj = (p.objectives && p.objectives[0]) || p.summary;
      const strat = (p.strategies && p.strategies[0]) || '';
      const latest = (p.recentUpdates && p.recentUpdates[0]) || null;
      return `
        <tr>
          <td class="prog-table__name">
            <button type="button" data-open-prog="${esc(p.id)}">${esc(p.acronym)}</button>
            <span class="prog-table__sub">${esc(p.name)}</span>
          </td>
          <td class="prog-table__mono">${esc(p.launched)}</td>
          <td><strong>${esc(p.target)}</strong><br><span style="color:var(--ink-secondary);">${esc(obj)}</span></td>
          <td style="color:var(--ink-secondary);">${esc(strat)}</td>
          <td>${latest ? `<span class="prog-table__mono" style="color:var(--accent-teal-ink);font-weight:600;">${esc(latest.date)}</span><br>${esc(latest.text)}` : esc(p.keyStat)}</td>
          <td class="prog-table__mono">${esc(p.helpline)}</td>
        </tr>
      `;
    }).join('');
  }

  function exportProgrammesCsv() {
    const list = PROGRAMMES_DATA.filter(p => state.progFilter === 'All' || p.pillar === state.progFilter);
    const csvCell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = ['Acronym', 'Name', 'Pillar', 'Launched', 'Target', 'Primary Objective', 'Core Strategy', 'Latest Update Date', 'Latest Update', 'Key Stat', 'Portal / Helpline', 'Source URL'];
    const rows = list.map(p => {
      const latest = (p.recentUpdates && p.recentUpdates[0]) || {};
      return [
        p.acronym,
        p.name,
        p.pillar,
        p.launched,
        p.target,
        (p.objectives && p.objectives[0]) || p.summary,
        (p.strategies && p.strategies[0]) || '',
        latest.date || '',
        latest.text || '',
        p.keyStat,
        p.helpline,
        p.sourceUrl
      ].map(csvCell).join(',');
    });
    const csv = [headers.map(csvCell).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `commmed-pulse-programmes-${state.progFilter.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported ${list.length} programmes to CSV`);
  }

  function openProgrammeReader(id, activeTab = 'all') {
    const p = PROGRAMMES_DATA.find(x => x.id === id);
    if (!p) return;
    closeAllOverlays();
    state.activeReaderId = null;
    document.getElementById('reader-meta').textContent = `Health Programme · ${p.acronym}`;
    const bmBtn = document.getElementById('reader-bookmark-btn');
    if (bmBtn) bmBtn.style.display = 'none';

    const url = safeUrl(p.sourceUrl);
    const toneCls = p.tone === 'terra' ? 'prog-acronym--terra' : p.tone === 'ochre' ? 'prog-acronym--ochre' : p.tone === 'sage' ? 'prog-acronym--sage' : '';
    const showObj = activeTab === 'all' || activeTab === 'objectives';
    const showStr = activeTab === 'all' || activeTab === 'strategies';
    const showUpd = activeTab === 'all' || activeTab === 'updates';

    const content = document.getElementById('reader-content');
    content.innerHTML = `
      <span class="prog-acronym ${toneCls}">${esc(p.acronym)} · ${esc(p.pillar)}</span>
      <h2 class="reader-title" id="reader-title-heading">${esc(p.name)}</h2>
      <div class="reader-byline">
        <span>${esc(p.launched)}</span>
        <span>Target: ${esc(p.target)}</span>
        <span>${esc(p.helpline)}</span>
      </div>
      <div class="drawer-tabs" role="tablist" aria-label="Programme sections">
        <button type="button" role="tab" class="drawer-tab ${activeTab === 'all' ? 'is-active' : ''}" data-prog-tab="all">Full Brief</button>
        <button type="button" role="tab" class="drawer-tab ${activeTab === 'objectives' ? 'is-active' : ''}" data-prog-tab="objectives">Objectives</button>
        <button type="button" role="tab" class="drawer-tab ${activeTab === 'strategies' ? 'is-active' : ''}" data-prog-tab="strategies">Strategies</button>
        <button type="button" role="tab" class="drawer-tab ${activeTab === 'updates' ? 'is-active' : ''}" data-prog-tab="updates">Recent Updates</button>
      </div>
      ${activeTab === 'all' ? `<div class="reader-prose"><p>${esc(p.summary)}</p></div>` : ''}
      ${showObj && p.objectives && p.objectives.length ? `
        <div class="reader-box">
          <h4>Programme Objectives</h4>
          <ul>${p.objectives.map(o => `<li>${esc(o)}</li>`).join('')}</ul>
        </div>
      ` : ''}
      ${showStr && p.framework ? p.framework.map(section => `<div class="reader-box amb-list"><h4>${esc(section.title)}</h4><ol class="prog-numbered">${section.items.map(item=>`<li>${esc(item)}</li>`).join("")}</ol></div>`).join("") : ""}
      ${showStr && p.ambTables ? p.ambTables.map(t => `<div class="reader-box amb-table" style="overflow-x:auto"><h4>${esc(t.title)}</h4><table class="reader-table" style="table-layout:fixed;width:100%;overflow-wrap:anywhere"><thead><tr>${t.headers.map(h=>`<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows.map(row=>`<tr>${row.map(cell=>`<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`).join("") : ""}
      ${showStr && p.strategies && p.strategies.length ? `
        <div class="reader-box">
          <h4>Core Strategies &amp; Delivery</h4>
          <ol class="prog-numbered">${p.strategies.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
        </div>
      ` : ''}
      ${showUpd && p.recentUpdates && p.recentUpdates.length ? `
        <div class="reader-box">
          <h4>Recent Updates (2024–2026)</h4>
          <ul class="prog-timeline">
            ${p.recentUpdates.map(u => `<li><span class="prog-timeline__date">${esc(u.date)}</span><span>${esc(u.text)}</span></li>`).join('')}
          </ul>
        </div>
      ` : ''}
      ${activeTab === 'all' && p.metrics && p.metrics.length ? `
        <div class="reader-box">
          <h4>Verified Latest Figures</h4>
          <table class="reader-table">
            <thead><tr><th>Indicator</th><th>Value</th></tr></thead>
            <tbody>${p.metrics.map(m => `<tr><td>${esc(m.label)}</td><td>${esc(m.value)}</td></tr>`).join('')}</tbody>
          </table>
        </div>
      ` : ''}
      ${p.examNote ? `
        <div class="exam-box">
          <strong>High-Yield Exam &amp; Viva Note</strong>
          ${esc(p.examNote)}
        </div>
      ` : ''}
      <div class="citation-box">
        <span style="font-family:var(--font-mono);font-size:0.7rem;text-transform:uppercase;letter-spacing:0.06em;color:var(--ink-muted);">Primary Source</span>
        <div class="citation-box__text">${esc(p.citation)}</div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
          <button type="button" class="btn btn--sm" id="btn-copy-citation">Copy Citation</button>
          ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="btn btn--sm btn--primary">Open Official Source ↗</a>` : ''}
        </div>
      </div>
    `;

    content.querySelectorAll('[data-prog-tab]').forEach(btn => {
      btn.addEventListener('click', () => openProgrammeReader(id, btn.dataset.progTab));
    });

    content.scrollTop = 0;
    document.getElementById('backdrop').classList.add('is-open');
    const drawer = document.getElementById('reader-drawer');
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    const copyBtn = document.getElementById('btn-copy-citation');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(p.citation).then(() => showToast('Citation copied to clipboard'));
        } else {
          showToast('Copy unavailable in this browser');
        }
      });
    }
  }

  function openReader(id) {
    const item = getAllUpdates().find(u => u.id === id);
    if (!item) return;
    closeAllOverlays();
    const bmBtn = document.getElementById('reader-bookmark-btn');
    if (bmBtn) bmBtn.style.display = '';
    state.activeReaderId = id;
    document.getElementById('reader-meta').textContent = `${item.scope} · ${item.category}`;
    syncReaderBookmarkBtn(id);

    const url = safeUrl(item.sourceUrl);
    const content = document.getElementById('reader-content');
    content.innerHTML = `
      <span class="${kickerClass(item.kickerTone)}">${esc(item.isCustom ? 'Local Study Note' : item.category)}</span>
      <h2 class="reader-title" id="reader-title-heading">${esc(item.title)}</h2>
      <div class="reader-byline">
        <span>${esc(item.dateLabel)}</span>
        <span>${esc(item.sourceAgency)}</span>
        ${item.readTime ? `<span>${esc(item.readTime)}</span>` : ''}
      </div>
      ${item.image ? `<div class="reader-media"><img src="${esc(item.image)}" alt="${esc(item.imageAlt || item.title)}" /></div>` : ''}
      <div class="reader-prose">
        ${(item.body || [item.summary]).map(p => `<p>${esc(p)}</p>`).join('')}
      </div>
      ${item.takeaways && item.takeaways.length ? `
        <div class="reader-box">
          <h4>Key Takeaways</h4>
          <ul>${item.takeaways.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
        </div>
      ` : ''}
      ${item.statsTable && item.statsTable.length ? `
        <div class="reader-box">
          <h4>Verified Figures Snapshot</h4>
          <table class="reader-table">
            <thead><tr><th>Indicator</th><th>Value</th></tr></thead>
            <tbody>${item.statsTable.map(r => `<tr><td>${esc(r.label)}</td><td>${esc(r.value)}</td></tr>`).join('')}</tbody>
          </table>
        </div>
      ` : ''}
      ${item.examNote ? `
        <div class="exam-box">
          <strong>High-Yield Exam &amp; Policy Note</strong>
          ${esc(item.examNote)}
        </div>
      ` : ''}
      <div class="citation-box">
        <span style="font-family:var(--font-mono);font-size:0.7rem;text-transform:uppercase;letter-spacing:0.06em;color:var(--ink-muted);">Primary Citation</span>
        <div class="citation-box__text">${esc(item.citation || `${item.sourceAgency} (${item.dateLabel}). ${item.title}.`)}</div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
          <button type="button" class="btn btn--sm" id="btn-copy-citation">Copy Citation</button>
          ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="btn btn--sm btn--primary">Open Source ↗</a>` : ''}
        </div>
      </div>
    `;

    content.scrollTop = 0;
    document.getElementById('backdrop').classList.add('is-open');
    const drawer = document.getElementById('reader-drawer');
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    const copyBtn = document.getElementById('btn-copy-citation');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        const text = item.citation || `${item.sourceAgency} (${item.dateLabel}). ${item.title}.`;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => showToast('Citation copied to clipboard'));
        } else {
          showToast('Copy unavailable in this browser');
        }
      });
    }
  }

  function openSavedDrawer() {
    closeAllOverlays();
    renderSavedDrawer();
    document.getElementById('backdrop').classList.add('is-open');
    const drawer = document.getElementById('saved-drawer');
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function renderSavedDrawer() {
    const el = document.getElementById('saved-content');
    if (!el) return;
    const savedItems = state.bookmarks
      .map(id => getAllUpdates().find(u => u.id === id))
      .filter(Boolean);

    if (!savedItems.length) {
      el.innerHTML = `
        <div style="padding:2rem 0;text-align:center;color:var(--ink-secondary);">
          <p style="font-family:var(--font-serif);font-size:1.2rem;margin:0 0 0.4rem;">No saved briefings yet</p>
          <p style="font-size:0.85rem;margin:0;">Bookmark any update card to build your personal revision sheet.</p>
        </div>
      `;
      return;
    }

    el.innerHTML = `
      <p style="font-size:0.82rem;color:var(--ink-secondary);margin:0 0 0.75rem;">${savedItems.length} briefing${savedItems.length === 1 ? '' : 's'} saved locally in this browser.</p>
      ${savedItems.map(item => `
        <div class="saved-item">
          <h4 class="saved-item__title">
            <button type="button" style="text-align:left;padding:0;" data-open-id="${esc(item.id)}">${esc(item.title)}</button>
          </h4>
          <span style="font-size:0.82rem;color:var(--ink-secondary);">${esc(item.keyMetric || item.sourceAgency)}</span>
          <div class="saved-item__foot">
            <span>${esc(item.dateLabel)} · ${esc(item.scope)}</span>
            <button type="button" class="util-btn" data-toggle-save="${esc(item.id)}">Remove</button>
          </div>
        </div>
      `).join('')}
    `;
  }

  function openAddNoteModal() {
    closeAllOverlays();
    document.getElementById('backdrop').classList.add('is-open');
    const modal = document.getElementById('add-note-modal');
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    setTimeout(() => document.getElementById('note-title').focus(), 100);
  }

  function handleAddNoteSubmit(e) {
    e.preventDefault();
    const title = document.getElementById('note-title').value.trim();
    const category = document.getElementById('note-category').value;
    const scope = document.getElementById('note-scope').value;
    const sourceAgency = document.getElementById('note-source').value.trim();
    const keyMetric = document.getElementById('note-metric').value.trim();
    const summary = document.getElementById('note-summary').value.trim();
    const sourceUrl = document.getElementById('note-url').value.trim();

    if (!title || !sourceAgency || !summary) return;

    const today = new Date();
    const isoDate = today.toISOString().slice(0, 10);
    const label = today.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    const note = {
      id: `local-${Date.now()}`,
      isCustom: true,
      category,
      kickerTone: 'ochre',
      scope,
      date: isoDate,
      dateLabel: label,
      readTime: 'Local note',
      highYield: false,
      image: null,
      title,
      summary,
      body: [summary],
      keyMetric: keyMetric || 'Personal / departmental update',
      sourceAgency,
      sourceUrl: safeUrl(sourceUrl) || '',
      citation: `${sourceAgency} (${label}). ${title}. [Logged locally]`,
      tags: [category, scope, 'Local Note']
    };

    state.customNotes.unshift(note);
    saveJson(STORAGE_KEYS.customNotes, state.customNotes);
    e.target.reset();
    closeAllOverlays();
    resetFilters();
    showToast('Update added to your local feed');
  }

  function deleteCustomNote(id) {
    state.customNotes = state.customNotes.filter(n => n.id !== id);
    state.bookmarks = state.bookmarks.filter(b => b !== id);
    saveJson(STORAGE_KEYS.customNotes, state.customNotes);
    saveJson(STORAGE_KEYS.bookmarks, state.bookmarks);
    updateSavedCount();
    renderFeed();
    showToast('Local note deleted');
  }

  // Active nav highlight on scroll
  function initScrollSpy() {
    const links = Array.from(document.querySelectorAll('.nav-link'));
    const sections = links.map(l => document.querySelector(l.getAttribute('href'))).filter(Boolean);
    if (!sections.length) return;
    const obs = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          links.forEach(l => l.classList.toggle('is-active', l.getAttribute('href') === `#${entry.target.id}`));
        }
      });
    }, { rootMargin: '-25% 0px -65% 0px' });
    sections.forEach(s => obs.observe(s));
  }

  // Event wiring
  function bindEvents() {
    document.getElementById('btn-theme-toggle').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });

    document.getElementById('btn-print-sheet').addEventListener('click', () => window.print());
    const printTableBtn = document.getElementById('btn-print-prog-table');
    if (printTableBtn) {
      printTableBtn.addEventListener('click', () => {
        document.body.classList.add('printing-table');
        const cleanup = () => document.body.classList.remove('printing-table');
        window.addEventListener('afterprint', cleanup, { once: true });
        window.print();
        setTimeout(cleanup, 1200);
      });
    }
    const exportCsvBtn = document.getElementById('btn-export-prog-csv');
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', exportProgrammesCsv);
    }
    document.getElementById('btn-saved-print').addEventListener('click', () => {
      closeAllOverlays();
      setTimeout(() => window.print(), 200);
    });

    document.getElementById('btn-open-saved').addEventListener('click', openSavedDrawer);
    document.getElementById('saved-close-btn').addEventListener('click', closeAllOverlays);
    document.getElementById('reader-close-btn').addEventListener('click', closeAllOverlays);
    document.getElementById('backdrop').addEventListener('click', closeAllOverlays);

    document.getElementById('reader-bookmark-btn').addEventListener('click', () => {
      if (state.activeReaderId) toggleBookmark(state.activeReaderId);
    });

    document.getElementById('btn-open-add-note').addEventListener('click', openAddNoteModal);
    document.getElementById('add-note-close-btn').addEventListener('click', closeAllOverlays);
    document.getElementById('add-note-cancel').addEventListener('click', closeAllOverlays);
    document.getElementById('add-note-form').addEventListener('submit', handleAddNoteSubmit);

    // Search
    const searchInput = document.getElementById('search-input');
    searchInput.addEventListener('input', () => {
      state.query = searchInput.value;
      renderFeed();
    });

    // Scope filter
    document.querySelectorAll('[data-scope]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.scope = btn.dataset.scope;
        document.querySelectorAll('[data-scope]').forEach(b => b.classList.toggle('is-active', b === btn));
        renderFeed();
      });
    });

    // Sort
    document.getElementById('sort-select').addEventListener('change', e => {
      state.sort = e.target.value;
      renderFeed();
    });

    // Reset filters
    document.getElementById('btn-reset-filters').addEventListener('click', resetFilters);

    // Category pill delegation
    document.getElementById('category-pills').addEventListener('click', e => {
      const btn = e.target.closest('[data-category]');
      if (!btn) return;
      state.category = btn.dataset.category;
      renderCategoryPills();
      renderFeed();
    });

    // Chart tabs
    document.querySelectorAll('[data-chart]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-chart]').forEach(b => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
        renderChart(btn.dataset.chart);
      });
    });

    // Outbreak scope filters
    document.querySelectorAll('[data-ob-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.obFilter = btn.dataset.obFilter;
        document.querySelectorAll('[data-ob-filter]').forEach(b => b.classList.toggle('is-active', b === btn));
        renderOutbreaks();
      });
    });

    // Timeline filters
    document.querySelectorAll('[data-tl-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.tlFilter = btn.dataset.tlFilter;
        document.querySelectorAll('[data-tl-filter]').forEach(b => b.classList.toggle('is-active', b === btn));
        renderTimeline();
      });
    });

    // Delegated clicks for opening reader, outbreak brief, journal summary, programme brief, toggling save, deleting local note
    document.addEventListener('click', e => {
      const pfBtn = e.target.closest('[data-prog-filter]');
      if (pfBtn) {
        state.progFilter = pfBtn.dataset.progFilter;
        renderProgrammePills();
        renderProgrammes();
        return;
      }
      const opBtn = e.target.closest('[data-open-prog]');
      if (opBtn) {
        openProgrammeReader(opBtn.dataset.openProg);
        return;
      }
      const jfBtn = e.target.closest('[data-journal-filter]');
      if (jfBtn) {
        state.journalFilter = jfBtn.dataset.journalFilter;
        renderJournalPills();
        renderJournals();
        return;
      }
      const ojBtn = e.target.closest('[data-open-journal]');
      if (ojBtn) {
        openJournalReader(ojBtn.dataset.openJournal);
        return;
      }
      const obBtn = e.target.closest('[data-open-outbreak]');
      if (obBtn) {
        openOutbreakReader(obBtn.dataset.openOutbreak);
        return;
      }
      const openBtn = e.target.closest('[data-open-id]');
      if (openBtn) {
        openReader(openBtn.dataset.openId);
        return;
      }
      const saveBtn = e.target.closest('[data-toggle-save]');
      if (saveBtn) {
        toggleBookmark(saveBtn.dataset.toggleSave);
        return;
      }
      const delBtn = e.target.closest('[data-delete-note]');
      if (delBtn) {
        deleteCustomNote(delBtn.dataset.deleteNote);
      }
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        closeAllOverlays();
      } else if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
        e.preventDefault();
        searchInput.focus();
      }
    });
  }

  function applyMeta() {
    const edEl = document.getElementById('edition-label');
    const scEl = document.getElementById('scope-label');
    const lvEl = document.getElementById('last-verified-label');
    if (edEl && META_DATA.edition) edEl.textContent = META_DATA.edition.toUpperCase();
    if (scEl && META_DATA.scope) scEl.textContent = META_DATA.scope.toUpperCase();
    if (lvEl && META_DATA.lastVerified) {
      const d = new Date(META_DATA.lastVerified + 'T00:00:00');
      const formatted = Number.isNaN(d.getTime())
        ? META_DATA.lastVerified
        : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
      lvEl.textContent = `LAST VERIFIED: ${formatted}`;
    }
  }

  async function boot() {
    initTheme();
    bindEvents();
    try {
      const res = await fetch('data/updates.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = await res.json();
      META_DATA = payload.meta || {};
      UPDATES_DATA = Array.isArray(payload.updates) ? payload.updates : [];
      OUTBREAKS_DATA = Array.isArray(payload.outbreaks) ? payload.outbreaks : [];
      JOURNALS_DATA = Array.isArray(payload.journals) ? payload.journals : [];
      PROGRAMMES_DATA = Array.isArray(payload.programmes) ? payload.programmes : [];
      CHART_DATASETS = payload.charts || {};
      TIMELINE_DATA = Array.isArray(payload.timeline) ? payload.timeline : [];
      QUIZ_DATA = Array.isArray(payload.quiz) ? payload.quiz : [];
      PRIMARY_PORTALS = Array.isArray(payload.portals) ? payload.portals : [];
    } catch (err) {
      const grid = document.getElementById('articles-grid');
      if (grid) {
        grid.innerHTML = `
          <div class="empty-state">
            <p style="font-family:var(--font-serif);font-size:1.25rem;margin:0 0 0.4rem;">Unable to load <code>data/updates.json</code></p>
            <p style="font-size:0.86rem;margin:0;">Serve this folder over HTTP (for example GitHub Pages or <code>python3 -m http.server</code>) instead of opening the file directly.</p>
          </div>
        `;
      }
      console.error('Failed to load updates.json:', err);
      return;
    }

    const qStat = document.getElementById('stat-total-quiz');
    if (qStat) qStat.textContent = `${QUIZ_DATA.length} MCQs`;

    applyMeta();
    renderLead();
    renderOutbreaks();
    renderJournalPills();
    renderJournals();
    renderProgrammePills();
    renderProgrammes();
    renderCategoryPills();
    renderFeed();
    renderChart(state.chartKey);
    renderTimeline();
    renderPortals();
    renderQuiz();
    updateSavedCount();
    initScrollSpy();
    if(location.hash==="#amb") openProgrammeReader("prog-amb-poshan");
  }

  boot();
})();
