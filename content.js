(() => {
  'use strict';

  const LOG = (...args) => console.log('[bwp]', ...args);
  const SOLVED_TTL_MS = 10 * 60 * 1000;
  const BULK_DELAY_MS = 1200;
  const DEFAULT_CACHE_DAYS = 7; // 팝업에서 변경 가능 (config.cacheDays)
  const DAY_MS = 24 * 60 * 60 * 1000;
  let cacheTtlMs = DEFAULT_CACHE_DAYS * DAY_MS;
  const VIEW_RE = /\/workbook\/view\/(\d+)/;
  const PROBLEM_RE = /^(?:https?:\/\/(?:www\.)?acmicpc\.net)?\/problem\/(\d+)\/?$/;
  const USER_HREF_RE = /^(?:https?:\/\/(?:www\.)?acmicpc\.net)?\/user\/([^/?#]+)\/?$/;

  // ---------- storage ----------

  const storageGet = (keys) =>
    new Promise((res) => chrome.storage.local.get(keys, res));
  const storageSet = (obj) =>
    new Promise((res) => chrome.storage.local.set(obj, res));
  const cacheKey = (user, id) => `bwp:${user}:${id}`;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // 같은 출처 요청 (로그인 쿠키 포함).
  // Firefox 콘텐츠 스크립트의 fetch는 확장 권한으로 나가므로, 페이지의 fetch(content.fetch)를 사용.
  // Chrome/Whale은 콘텐츠 스크립트 fetch가 이미 페이지 출처로 나간다.
  /* global content */
  const pageFetch = (url) =>
    typeof content !== 'undefined' && content && typeof content.fetch === 'function'
      ? content.fetch(url)
      : fetch(url);
  const isFresh = (entry) => !!entry && Date.now() - entry.updatedAt < cacheTtlMs;

  async function loadCacheTtl() {
    const { 'bwp:config': config } = await storageGet('bwp:config');
    const days = Number(config && config.cacheDays);
    cacheTtlMs = (days > 0 ? days : DEFAULT_CACHE_DAYS) * DAY_MS;
  }

  // 유효 기간 안의 캐시만 반환
  async function getEntries(user, ids) {
    const data = await storageGet(ids.map((id) => cacheKey(user, id)));
    const out = {};
    for (const id of ids) {
      const e = data[cacheKey(user, id)];
      if (isFresh(e)) out[id] = e;
    }
    return out;
  }

  // 유효 기간이 지난 문제집 캐시 삭제 (모든 아이디 대상)
  async function pruneExpired() {
    const all = await storageGet(null);
    const expired = Object.keys(all).filter(
      (k) => /^bwp:[^:]+:\d+$/.test(k) && !isFresh(all[k])
    );
    if (expired.length) {
      await new Promise((res) => chrome.storage.local.remove(expired, res));
      LOG(`removed ${expired.length} expired cache entries`);
    }
  }

  // ---------- 사용자 ----------

  function userFromLink(a) {
    const m = (a.getAttribute('href') || '').match(USER_HREF_RE);
    return m ? decodeURIComponent(m[1]) : null;
  }

  async function getUsername() {
    // 1) 팝업에서 직접 지정한 아이디가 최우선
    const { 'bwp:config': config } = await storageGet('bwp:config');
    if (config && config.username) return config.username;

    // 2) 상단 로그인 바에서만 찾음 (본문에는 문제집 작성자 링크가 있으므로 제외)
    const bar = document.querySelector('.loginbar') || document.querySelector('.topbar');
    if (bar) {
      for (const a of bar.querySelectorAll('a')) {
        const u = userFromLink(a);
        if (u) return u;
      }
      const el = bar.querySelector('.username');
      if (el && el.textContent.trim()) return el.textContent.trim();
    }

    LOG(
      'username not found — 확장 아이콘을 눌러 아이디를 직접 입력하세요. loginbar:',
      bar && bar.outerHTML
    );
    return null;
  }

  // ---------- 진행도 바 ----------

  // 백준 원본 마크업(.progress > .progress-bar, Bootstrap 3)을 그대로 사용.
  // 칸에 원본 바가 있으면 너비/텍스트만 채우고, 없으면 같은 구조로 만든다.
  function renderBar(container, solved, total, title) {
    let progress = container.querySelector('.progress');
    let bar = progress && progress.querySelector('.progress-bar');
    if (!bar) {
      container.textContent = '';
      progress = document.createElement('div');
      progress.className = 'progress';
      progress.style.marginBottom = '0px';
      bar = document.createElement('div');
      bar.className = 'progress-bar';
      progress.appendChild(bar);
      container.appendChild(progress);
    }

    // 줄무늬는 항상, 애니메이션은 갱신 중일 때만 (setUpdating)
    progress.classList.add('progress-striped');
    setUpdating(container, false);

    const pct = total > 0 ? Math.min(100, (solved / total) * 100) : 0;
    const labeled = total > 0 && solved > 0;
    bar.style.width = `${pct}%`;
    bar.textContent = labeled ? `${solved} / ${total}` : '';
    // 진행도가 낮아도 숫자가 잘리지 않게
    bar.classList.toggle('bwp-labeled', labeled);
    // 전부 풀면 Bootstrap 기본 초록색
    bar.classList.toggle('progress-bar-success', total > 0 && solved >= total);
    progress.title =
      title || (total > 0 ? `${solved} / ${total} (${Math.round(pct)}%)` : '');
  }

  function setUpdating(container, on) {
    const progress = container.querySelector('.progress');
    if (!progress) return;
    progress.classList.toggle('active', on);
    progress.classList.toggle('bwp-updating', on);
  }

  // ---------- 진행도 계산 ----------

  async function fetchSolvedSet(user) {
    const key = `bwp:solved:${user}`;
    const cached = (await storageGet(key))[key];
    if (cached && Date.now() - cached.at < SOLVED_TTL_MS) {
      return new Set(cached.ids);
    }

    const resp = await pageFetch(`/user/${encodeURIComponent(user)}`);
    if (!resp.ok) throw new Error(`user page HTTP ${resp.status}`);
    const doc = new DOMParser().parseFromString(await resp.text(), 'text/html');

    let panel = null;
    for (const t of doc.querySelectorAll('.panel-title, .panel-heading, h2, h3, h4')) {
      if (t.textContent.trim() === '맞은 문제') {
        panel = t.closest('.panel') || t.parentElement;
        break;
      }
    }
    if (!panel) {
      if (doc.querySelector('#login_form')) throw new Error('user page requires login');
      throw new Error('"맞은 문제" panel not found on user page');
    }

    const ids = [];
    for (const a of panel.querySelectorAll('a[href]')) {
      const m = (a.getAttribute('href') || '').match(PROBLEM_RE);
      if (m) ids.push(m[1]);
    }
    LOG(`solved list: ${ids.length} problems`);
    await storageSet({ [key]: { at: Date.now(), ids } });
    return new Set(ids);
  }

  // 문제집 상세 문서(현재 페이지 또는 fetch한 문서)에서 문제 목록 추출
  function collectWorkbookProblems(doc) {
    const tables = doc.querySelector('#problemset')
      ? [doc.querySelector('#problemset')]
      : [...doc.querySelectorAll('.content table, table')];

    const problems = new Map(); // id -> row
    let table = null;
    for (const t of tables) {
      for (const a of t.querySelectorAll('a[href]')) {
        const m = (a.getAttribute('href') || '').match(PROBLEM_RE);
        if (m && !problems.has(m[1])) {
          problems.set(m[1], a.closest('tr'));
          table = table || t;
        }
      }
    }
    return { problems, table };
  }

  function rowLooksSolved(row) {
    return !!(row && row.querySelector('.problem-label-ac, .result-ac'));
  }

  async function computeAndStore(user, workbookId, doc, solvedSet) {
    const { problems, table } = collectWorkbookProblems(doc);
    const total = problems.size;
    if (!total) return null;

    let solved = 0;
    for (const [id, row] of problems) {
      if (solvedSet.has(id) || rowLooksSolved(row)) solved++;
    }
    const entry = { solved, total, updatedAt: Date.now() };
    await storageSet({ [cacheKey(user, workbookId)]: entry });
    LOG(`workbook ${workbookId}: ${solved} / ${total}`);
    return { entry, table };
  }

  async function safeSolvedSet(user) {
    try {
      return await fetchSolvedSet(user);
    } catch (e) {
      LOG('solved list fetch failed, DOM markers only:', e.message);
      return new Set();
    }
  }

  // ---------- 상세 페이지 ----------

  async function handleView(user, workbookId) {
    const solvedSet = await safeSolvedSet(user);
    // 원본처럼 상세 페이지에는 바를 표시하지 않고 캐시만 갱신
    const result = await computeAndStore(user, workbookId, document, solvedSet);
    if (!result) LOG('no problems found on workbook page');
  }

  // ---------- 목록 페이지 ----------

  function findListTargets() {
    const targets = [];
    const headers = [];
    for (const table of document.querySelectorAll('table')) {
      const headerRow = table.querySelector('thead tr') || table.querySelector('tr');
      if (!headerRow) continue;
      const col = [...headerRow.children].findIndex(
        (c) => c.textContent.trim().startsWith('진행도')
      );
      if (col < 0) continue;
      headers.push(headerRow.children[col]);

      const rows = table.tBodies.length
        ? [...table.tBodies].flatMap((b) => [...b.rows])
        : [...table.rows].slice(1);
      for (const row of rows) {
        const link = row.querySelector('a[href*="/workbook/view/"]');
        const cell = row.cells[col];
        if (!link || !cell) continue;
        const m = link.getAttribute('href').match(VIEW_RE);
        if (m) targets.push({ id: m[1], cell });
      }
    }
    return { targets, headers };
  }

  function renderTarget(cell, entry) {
    if (entry) {
      const when = new Date(entry.updatedAt).toLocaleString();
      renderBar(cell, entry.solved, entry.total, `${entry.solved} / ${entry.total} · ${when} 기준`);
    } else {
      renderBar(cell, 0, 0, '문제집을 열거나 ↻ 전체 불러오기를 누르면 진행도가 갱신됩니다');
    }
  }

  async function renderList(user, targets) {
    const data = await getEntries(user, targets.map((t) => t.id));
    for (const { id, cell } of targets) renderTarget(cell, data[id]);
  }

  // 현재 페이지에 보이는 문제집 전체를 다시 불러옴
  async function bulkFetch(user, targets, button) {
    // 같은 문제집이 여러 줄에 있을 수 있으므로 id 기준으로 묶음
    const byId = new Map();
    for (const t of targets) {
      if (!byId.has(t.id)) byId.set(t.id, []);
      byId.get(t.id).push(t.cell);
    }
    // 캐시 없는 것 → 오래된 캐시 순으로 불러옴 (중간에 끊겨도 다음에 이어서 진행되도록)
    const cached = await getEntries(user, [...byId.keys()]);
    const updatedAt = (id) => (cached[id] || { updatedAt: 0 }).updatedAt;
    const ids = [...byId.keys()].sort((a, b) => updatedAt(a) - updatedAt(b));

    button.disabled = true;
    button.title = '';
    let done = 0;
    button.textContent = `0 / ${ids.length}`;
    const solvedSet = await safeSolvedSet(user);
    try {
      for (const id of ids) {
        const cells = byId.get(id);
        cells.forEach((c) => setUpdating(c, true));
        try {
          const resp = await pageFetch(`/workbook/view/${id}`);
          if (!resp.ok) throw new Error(`문제집 ${id}: HTTP ${resp.status}`);
          const doc = new DOMParser().parseFromString(await resp.text(), 'text/html');
          const result = await computeAndStore(user, id, doc, solvedSet);
          if (result) cells.forEach((c) => renderTarget(c, result.entry));
        } finally {
          cells.forEach((c) => setUpdating(c, false));
        }
        done++;
        button.textContent = `${done} / ${ids.length}`;
        if (done < ids.length) await sleep(BULK_DELAY_MS);
      }
      button.textContent = '✓ 완료';
    } catch (e) {
      LOG('bulk fetch stopped:', e.message);
      button.textContent = `중단 (${done}/${ids.length})`;
      button.title = e.message;
    } finally {
      button.disabled = false;
      setTimeout(() => (button.textContent = BULK_LABEL), 3000);
    }
  }

  const BULK_LABEL = '↻ 전체 불러오기';

  function addBulkButton(user, header, targets) {
    if (header.querySelector('.bwp-bulk')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bwp-bulk';
    btn.textContent = BULK_LABEL;
    btn.title = '이 페이지에 보이는 문제집의 진행도를 전부 다시 불러옵니다';
    btn.addEventListener('click', () => {
      if (!btn.disabled) bulkFetch(user, targets, btn);
    });
    header.appendChild(btn);
  }

  async function handleList(user) {
    const { targets, headers } = findListTargets();
    if (!targets.length) {
      LOG('no workbook rows with 진행도 column found');
      return;
    }
    await renderList(user, targets);
    for (const h of headers) addBulkButton(user, h, targets);

    // 다른 탭에서 상세 페이지를 열어 캐시가 갱신되면 다시 그림
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (Object.keys(changes).some((k) => k.startsWith(`bwp:${user}:`))) {
        renderList(user, targets);
      }
    });
  }

  // ---------- 진입점 ----------

  async function main() {
    const user = await getUsername();
    if (!user) return;
    LOG('user:', user);
    await loadCacheTtl();
    await pruneExpired();
    const m = location.pathname.match(VIEW_RE);
    if (m) await handleView(user, m[1]);
    else await handleList(user);
  }

  main().catch((e) => LOG('error', e));
})();
