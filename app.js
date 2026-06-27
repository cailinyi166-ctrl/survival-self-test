const STORAGE_KEY = 'history-trash-time-survival-v1';
const HISTORY_KEY = 'history-trash-time-survival-history-v1';
const BACKUP_VERSION = 1;

const app = document.getElementById('app');
const miniProgress = document.getElementById('miniProgress');

const state = {
  data: null,
  answers: {},
  history: [],
  view: 'home',
  themeId: null,
  itemIndex: 0,
  chart: null
};

init();

async function init() {
  document.addEventListener('click', handleDocumentClick);
  app.addEventListener('click', handleAppClick);
  app.addEventListener('change', handleAppChange);

  try {
    state.answers = loadAnswers();
    state.history = loadHistory();
    const response = await fetch('data.json');
    if (!response.ok) throw new Error(`data.json ${response.status}`);
    state.data = await response.json();
    render();
  } catch (error) {
    app.innerHTML = `<div class="error">读取 data.json 失败。请用本地服务器打开页面，而不是直接双击 HTML 文件。</div>`;
    miniProgress.textContent = '读取失败';
  }
}

function handleDocumentClick(event) {
  const trigger = event.target.closest('[data-action="home"]');
  if (!trigger || !state.data) return;
  state.view = 'home';
  render();
}

function handleAppClick(event) {
  const target = event.target.closest('[data-action]');
  if (!target || !state.data) return;

  const action = target.dataset.action;
  if (action === 'start') {
    goToFirstIncomplete();
  }
  if (action === 'results') {
    state.view = 'results';
    render();
  }
  if (action === 'history') {
    state.view = 'history';
    render();
  }
  if (action === 'theme') {
    openTheme(target.dataset.theme);
  }
  if (action === 'answer') {
    saveAnswer(Number(target.dataset.item), Number(target.dataset.check), target.dataset.value === 'true');
  }
  if (action === 'prev') {
    moveItem(-1);
  }
  if (action === 'next') {
    moveItem(1);
  }
  if (action === 'reset') {
    if (window.confirm('清空所有答案并重测？')) {
      localStorage.removeItem(STORAGE_KEY);
      state.answers = {};
      state.view = 'home';
      state.themeId = null;
      state.itemIndex = 0;
      render();
    }
  }
  if (action === 'restore-history') {
    restoreHistory(target.dataset.id);
  }
  if (action === 'delete-history') {
    deleteHistory(target.dataset.id);
  }
  if (action === 'clear-history') {
    clearHistory();
  }
  if (action === 'export-data') {
    exportData();
  }
  if (action === 'import-click') {
    document.getElementById('importFile')?.click();
  }
}

function handleAppChange(event) {
  if (event.target.matches('#importFile')) {
    importData(event.target.files?.[0]);
    event.target.value = '';
  }
}

function render() {
  updateMiniProgress();
  destroyChart();

  if (state.view === 'results') {
    renderResults();
    return;
  }
  if (state.view === 'history') {
    renderHistory();
    return;
  }
  if (state.view === 'test') {
    renderTest();
    return;
  }
  renderHome();
}

function renderHome() {
  const stats = getOverallStats();
  const completed = stats.answered === stats.total;

  app.innerHTML = `
    <section class="home-brief">
      <div>
        <div class="kicker">导图全景</div>
        <h1 class="home-title">历史垃圾时间生存自测</h1>
      </div>
      <div class="screen">
        <p class="home-copy">从 7 个主题进入，逐条回答“是 / 否”。结果页会只展开你亮红灯的条目，给出分析、终点和本周可做的调整方向。</p>
        <div class="home-actions">
          <button class="btn btn-primary" type="button" data-action="start">${stats.answered > 0 && !completed ? '继续自测' : '开始自测'}</button>
          <button class="btn btn-quiet" type="button" data-action="results" ${completed ? '' : 'disabled'}>看结果</button>
          <button class="btn btn-quiet" type="button" data-action="history">历史记录 ${state.history.length ? `(${state.history.length})` : ''}</button>
        </div>
      </div>
    </section>

    <section class="theme-grid" aria-label="主题导图">
      ${state.data.themes.map(theme => renderThemeCard(theme)).join('')}
    </section>
  `;
}

function renderThemeCard(theme) {
  const items = getItemsByTheme(theme.id);
  const totalChecks = items.reduce((sum, item) => sum + item.checks.length, 0);
  const answeredChecks = items.reduce((sum, item) => {
    const answers = state.answers[item.id] || {};
    return sum + item.checks.filter((_, index) => answers[index] !== undefined).length;
  }, 0);
  const completedItems = items.filter(isItemComplete).length;
  const progress = totalChecks ? Math.round((answeredChecks / totalChecks) * 100) : 0;

  return `
    <button class="theme-card" type="button" data-action="theme" data-theme="${theme.id}" style="--theme:${theme.color};">
      <div class="theme-head">
        <div class="theme-name">${escapeHtml(theme.name)}</div>
        <div class="theme-count">${items.length} 条</div>
      </div>
      <div class="meter" aria-hidden="true"><div class="meter-fill" style="--progress:${progress}%"></div></div>
      <div class="theme-progress-text">已完成 ${completedItems}/${items.length} 条 · 已答 ${answeredChecks}/${totalChecks} 题</div>
    </button>
  `;
}

function renderTest() {
  const theme = state.data.themes.find(item => item.id === state.themeId) || state.data.themes[0];
  state.themeId = theme.id;
  const items = getItemsByTheme(theme.id);
  state.itemIndex = clamp(state.itemIndex, 0, items.length - 1);
  const item = items[state.itemIndex];
  const progress = Math.round(((state.itemIndex + 1) / items.length) * 100);
  const answered = state.answers[item.id] || {};
  const canMoveNext = isItemComplete(item);
  const nextLabel = getNextLabel(theme.id, state.itemIndex);

  app.innerHTML = `
    <section class="screen" style="--theme:${theme.color};">
      <div class="panel test-header">
        <div class="toolbar">
          <button class="btn btn-quiet" type="button" data-action="home">返回导图</button>
          <div class="theme-label"><span class="theme-dot"></span><span>${escapeHtml(theme.name)} · 第 ${state.itemIndex + 1}/${items.length} 条</span></div>
        </div>
        <div class="progress-line" aria-hidden="true"><span style="--progress:${progress}%"></span></div>
      </div>

      <article class="panel item-panel">
        <div class="item-index">原文第 ${item.id} 条</div>
        <h2 class="item-title">${escapeHtml(item.title)}</h2>
        <p class="item-subtitle">${escapeHtml(item.subtitle)}</p>

        <div class="checks">
          ${item.checks.map((check, index) => renderCheck(item, check, index, answered[index])).join('')}
        </div>

        <details class="source-details">
          <summary>展开分析与避坑</summary>
          <div class="detail-body">
            <section>
              <h3>分析</h3>
              <p>${formatText(item.analysis)}</p>
            </section>
            <section>
              <h3>避坑</h3>
              <p>${formatText(item.pitfalls)}</p>
            </section>
          </div>
        </details>
      </article>

      <div class="nav-row">
        <button class="btn btn-quiet" type="button" data-action="prev" ${isFirstItem(theme.id, state.itemIndex) ? 'disabled' : ''}>上一条</button>
        <button class="btn btn-primary" type="button" data-action="next" ${canMoveNext ? '' : 'disabled'}>${nextLabel}</button>
      </div>
    </section>
  `;
}

function renderCheck(item, check, index, value) {
  const yesSelected = value === true ? 'is-selected' : '';
  const noSelected = value === false ? 'is-selected' : '';
  return `
    <div class="check-row">
      <div class="check-text">${escapeHtml(check.q)}</div>
      <div class="answer-pair" role="group" aria-label="${escapeHtml(check.q)}">
        <button class="answer ${yesSelected}" type="button" data-action="answer" data-item="${item.id}" data-check="${index}" data-value="true">是</button>
        <button class="answer ${noSelected}" type="button" data-action="answer" data-item="${item.id}" data-check="${index}" data-value="false">否</button>
      </div>
    </div>
  `;
}

function renderResults() {
  const metrics = getMetrics();
  const verdict = getVerdict(metrics);
  const saveState = maybeSaveCompletedResult(metrics);

  app.innerHTML = `
    <section class="screen">
      <div class="panel score-panel">
        <div>
          <div class="score-label">总安全分 · 分越高越安全</div>
          <div class="score-number">${metrics.totalSafe}</div>
        </div>
        <div class="screen">
          <p class="verdict">${escapeHtml(verdict)}</p>
          <p class="saved-note">${escapeHtml(getSavedNote(saveState))}</p>
          <div class="result-actions">
            <button class="btn btn-quiet" type="button" data-action="home">返回导图</button>
            <button class="btn btn-quiet" type="button" data-action="history">历史记录</button>
            <button class="btn btn-quiet" type="button" data-action="reset">重测</button>
          </div>
        </div>
      </div>

      <div class="panel chart-panel">
        <div class="chart-wrap">
          <canvas id="radarChart" aria-label="7 主题安全分雷达图"></canvas>
        </div>
      </div>

      <section class="red-list">
        ${renderRedItems(metrics)}
      </section>
    </section>
  `;

  setTimeout(() => drawRadar(metrics), 0);
}

function renderHistory() {
  const records = [...state.history].sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt));

  app.innerHTML = `
    <section class="screen">
      <div class="panel history-head">
        <div>
          <div class="kicker">本机数据</div>
          <h1 class="history-title">历史记录</h1>
          <p class="history-copy">记录保存在当前浏览器的 localStorage 里。换电脑、换浏览器或清理浏览器数据后不会自动同步。</p>
        </div>
        <div class="history-actions">
          <button class="btn btn-quiet" type="button" data-action="home">返回导图</button>
          <button class="btn btn-quiet" type="button" data-action="export-data" ${records.length || getOverallStats().answered ? '' : 'disabled'}>导出备份</button>
          <button class="btn btn-quiet" type="button" data-action="import-click">导入备份</button>
          <button class="btn btn-quiet" type="button" data-action="clear-history" ${records.length ? '' : 'disabled'}>清空历史</button>
          <input id="importFile" class="file-input" type="file" accept="application/json,.json">
        </div>
      </div>

      ${records.length ? `
        <div class="history-list">
          ${records.map(renderHistoryRecord).join('')}
        </div>
      ` : '<div class="empty-state">还没有历史记录。完整答完 150 题并进入结果页后，会自动保存一条结果快照。</div>'}
    </section>
  `;
}

function renderHistoryRecord(record) {
  const date = formatDateTime(record.savedAt);
  const redCount = Array.isArray(record.redItemIds) ? record.redItemIds.length : 0;
  const themeLine = state.data.themes
    .map(theme => `${theme.name} ${record.themeScores?.[theme.id] ?? '-'}分`)
    .join(' · ');

  return `
    <article class="history-card">
      <div class="history-card-main">
        <div class="history-score">${record.totalSafe}</div>
        <div>
          <h2 class="history-record-title">${escapeHtml(date)}</h2>
          <p class="history-meta">总安全分 · ${redCount} 条红灯</p>
          <p class="history-theme-line">${escapeHtml(themeLine)}</p>
        </div>
      </div>
      <div class="history-actions">
        <button class="btn btn-quiet" type="button" data-action="restore-history" data-id="${escapeHtml(record.id)}">恢复查看</button>
        <button class="btn btn-quiet" type="button" data-action="delete-history" data-id="${escapeHtml(record.id)}">删除</button>
      </div>
    </article>
  `;
}

function renderRedItems(metrics) {
  const groups = state.data.themes.map(theme => {
    const redItems = metrics.items.filter(itemMetric => itemMetric.theme === theme.id && itemMetric.dangerCount > 0);
    if (redItems.length === 0) return '';
    return `
      <div>
        <h2 class="theme-section-title">${escapeHtml(theme.name)} · ${redItems.length} 条红灯</h2>
        <div class="red-list">
          ${redItems.map(itemMetric => renderResultItem(itemMetric, theme)).join('')}
        </div>
      </div>
    `;
  }).join('');

  if (!groups.trim()) {
    return `<div class="empty-state">没有亮红灯的条目。继续保持低杠杆、低消耗、多出口和稳定现金流。</div>`;
  }
  return groups;
}

function renderResultItem(itemMetric, theme) {
  const item = itemMetric.item;
  return `
    <details class="result-item" style="--theme:${theme.color};">
      <summary>
        <span class="result-item-title">第 ${item.id} 条 · ${escapeHtml(item.title)}</span>
        <span class="danger-pill">${itemMetric.dangerCount}/${item.checks.length} 危险</span>
      </summary>
      <div class="result-detail">
        <section>
          <h3>为什么</h3>
          <p>${formatText(item.analysis)}</p>
        </section>
        <section>
          <h3>终点</h3>
          <p>${escapeHtml(item.goal)}</p>
        </section>
        <section>
          <h3>怎么做</h3>
          <ul class="action-list">
            ${item.actions.map(action => `<li>${escapeHtml(action)}</li>`).join('')}
          </ul>
        </section>
      </div>
    </details>
  `;
}

function drawRadar(metrics) {
  const canvas = document.getElementById('radarChart');
  if (!canvas) return;

  const labels = state.data.themes.map(theme => theme.name);
  const scores = state.data.themes.map(theme => metrics.themeScores[theme.id]);
  const colors = state.data.themes.map(theme => theme.color);

  if (!window.Chart) {
    canvas.replaceWith(makeFallbackBars(scores, colors));
    return;
  }

  state.chart = new Chart(canvas, {
    type: 'radar',
    data: {
      labels,
      datasets: [{
        label: '主题安全分',
        data: scores,
        borderColor: '#2E7D5B',
        backgroundColor: 'rgba(46, 125, 91, 0.16)',
        pointBackgroundColor: colors,
        pointBorderColor: '#ffffff',
        pointRadius: 4,
        pointHoverRadius: 6,
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      scales: {
        r: {
          min: 0,
          max: 100,
          ticks: {
            stepSize: 20,
            color: '#667066',
            backdropColor: 'transparent'
          },
          pointLabels: {
            color: '#222720',
            font: { size: 13, weight: '700' }
          },
          grid: { color: 'rgba(113, 107, 98, 0.24)' },
          angleLines: { color: 'rgba(113, 107, 98, 0.2)' }
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: context => `${context.formattedValue} 分`
          }
        }
      }
    }
  });
}

function makeFallbackBars(scores, colors) {
  const wrapper = document.createElement('div');
  wrapper.className = 'fallback-bars';
  wrapper.innerHTML = state.data.themes.map((theme, index) => `
    <div class="bar-row" style="--theme:${colors[index]};">
      <span>${escapeHtml(theme.name)}</span>
      <span class="bar-track"><span class="bar-fill" style="--score:${scores[index]}%"></span></span>
      <strong>${scores[index]}</strong>
    </div>
  `).join('');
  return wrapper;
}

function saveAnswer(itemId, checkIndex, value) {
  if (!state.answers[itemId]) state.answers[itemId] = {};
  state.answers[itemId][checkIndex] = value;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.answers));
  render();
}

function moveItem(direction) {
  const currentItems = getItemsByTheme(state.themeId);
  const currentItem = currentItems[state.itemIndex];
  const allItems = [...state.data.items].sort((a, b) => a.id - b.id);
  const currentIndex = allItems.findIndex(item => item.id === currentItem.id);
  const nextItem = allItems[currentIndex + direction];

  if (nextItem) {
    setCurrentItem(nextItem);
    render();
    return;
  }

  state.view = direction > 0 ? 'results' : 'home';
  render();
}

function getNextLabel(themeId, itemIndex) {
  const items = getItemsByTheme(themeId);
  const item = items[itemIndex];
  const maxId = Math.max(...state.data.items.map(entry => entry.id));
  return item.id >= maxId ? '看结果' : '下一条';
}

function isFirstItem(themeId, itemIndex) {
  const items = getItemsByTheme(themeId);
  const item = items[itemIndex];
  const minId = Math.min(...state.data.items.map(entry => entry.id));
  return item.id <= minId;
}

function goToFirstIncomplete() {
  const found = findFirstIncomplete();
  if (!found) {
    state.view = 'results';
    render();
    return;
  }
  state.view = 'test';
  state.themeId = found.themeId;
  state.itemIndex = found.itemIndex;
  render();
}

function openTheme(themeId) {
  const items = getItemsByTheme(themeId);
  const firstIncomplete = items.findIndex(item => !isItemComplete(item));
  state.view = 'test';
  state.themeId = themeId;
  state.itemIndex = firstIncomplete >= 0 ? firstIncomplete : 0;
  render();
}

function findFirstIncomplete() {
  const allItems = [...state.data.items].sort((a, b) => a.id - b.id);
  for (const item of allItems) {
    if (!isItemComplete(item)) {
      const itemIndex = getItemsByTheme(item.theme).findIndex(entry => entry.id === item.id);
      return { themeId: item.theme, itemIndex };
    }
  }
  return null;
}

function setCurrentItem(item) {
  state.themeId = item.theme;
  state.itemIndex = getItemsByTheme(item.theme).findIndex(entry => entry.id === item.id);
}

function isItemComplete(item) {
  const answers = state.answers[item.id] || {};
  return item.checks.every((_, index) => answers[index] !== undefined);
}

function getItemsByTheme(themeId) {
  return state.data.items
    .filter(item => item.theme === themeId)
    .sort((a, b) => a.id - b.id);
}

function getOverallStats() {
  const total = state.data.items.reduce((sum, item) => sum + item.checks.length, 0);
  const answered = state.data.items.reduce((sum, item) => {
    const answers = state.answers[item.id] || {};
    return sum + item.checks.filter((_, index) => answers[index] !== undefined).length;
  }, 0);
  return { answered, total };
}

function getMetrics() {
  const itemMetrics = state.data.items.map(item => {
    const answers = state.answers[item.id] || {};
    const dangerCount = item.checks.reduce((sum, check, index) => {
      if (answers[index] === undefined) return sum;
      return answers[index] === check.dangerWhen ? sum + 1 : sum;
    }, 0);
    return {
      item,
      theme: item.theme,
      dangerCount,
      totalChecks: item.checks.length
    };
  });

  const themeScores = {};
  for (const theme of state.data.themes) {
    const themeItems = itemMetrics.filter(metric => metric.theme === theme.id);
    const danger = themeItems.reduce((sum, metric) => sum + metric.dangerCount, 0);
    const total = themeItems.reduce((sum, metric) => sum + metric.totalChecks, 0);
    themeScores[theme.id] = total ? Math.round(100 * (1 - danger / total)) : 0;
  }

  const totalDanger = itemMetrics.reduce((sum, metric) => sum + metric.dangerCount, 0);
  const totalChecks = itemMetrics.reduce((sum, metric) => sum + metric.totalChecks, 0);
  const totalSafe = Math.round(100 * (1 - totalDanger / totalChecks));

  return { items: itemMetrics, themeScores, totalSafe, totalDanger, totalChecks };
}

function maybeSaveCompletedResult(metrics) {
  const stats = getOverallStats();
  if (stats.answered !== stats.total) return { saved: false, reason: 'incomplete' };

  const normalizedAnswers = normalizeAnswers(state.answers);
  const answerHash = hashString(JSON.stringify(normalizedAnswers));
  const existing = state.history.find(record => record.answerHash === answerHash);
  if (existing) return { saved: false, reason: 'existing', record: existing };

  const record = {
    id: `${Date.now()}-${answerHash}`,
    savedAt: new Date().toISOString(),
    answerHash,
    totalSafe: metrics.totalSafe,
    totalDanger: metrics.totalDanger,
    totalChecks: metrics.totalChecks,
    themeScores: metrics.themeScores,
    redItemIds: metrics.items
      .filter(itemMetric => itemMetric.dangerCount > 0)
      .map(itemMetric => itemMetric.item.id),
    answers: normalizedAnswers
  };

  state.history = [record, ...state.history].slice(0, 80);
  saveHistory();
  return { saved: true, reason: 'new', record };
}

function getSavedNote(saveState) {
  if (!saveState || saveState.reason === 'incomplete') return '当前结果尚未完整保存。';
  if (saveState.reason === 'existing') return `这次结果已在 ${formatDateTime(saveState.record.savedAt)} 保存过。`;
  return '本次结果已自动保存到历史记录。';
}

function normalizeAnswers(answers) {
  const normalized = {};
  for (const item of state.data.items) {
    const itemAnswers = answers[item.id] || {};
    normalized[item.id] = {};
    item.checks.forEach((_, index) => {
      if (itemAnswers[index] !== undefined) {
        normalized[item.id][index] = Boolean(itemAnswers[index]);
      }
    });
  }
  return normalized;
}

function restoreHistory(id) {
  const record = state.history.find(item => item.id === id);
  if (!record) return;
  if (!window.confirm('把这条历史记录恢复为当前答题数据？当前未保存的进度会被覆盖。')) return;

  state.answers = normalizeAnswers(record.answers || {});
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.answers));
  state.view = 'results';
  render();
}

function deleteHistory(id) {
  const record = state.history.find(item => item.id === id);
  if (!record) return;
  if (!window.confirm(`删除 ${formatDateTime(record.savedAt)} 的历史记录？`)) return;

  state.history = state.history.filter(item => item.id !== id);
  saveHistory();
  render();
}

function clearHistory() {
  if (!state.history.length) return;
  if (!window.confirm('清空全部历史记录？当前答题进度不会被清空。')) return;
  state.history = [];
  saveHistory();
  render();
}

function exportData() {
  const payload = {
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    answers: normalizeAnswers(state.answers),
    history: state.history
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `历史垃圾时间生存自测-备份-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function importData(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const payload = JSON.parse(String(reader.result || '{}'));
      if (!payload || payload.version !== BACKUP_VERSION) {
        throw new Error('备份版本不匹配');
      }
      const importedHistory = Array.isArray(payload.history) ? payload.history : [];
      state.answers = normalizeAnswers(payload.answers || {});
      state.history = mergeHistory(importedHistory, state.history);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.answers));
      saveHistory();
      state.view = 'history';
      render();
    } catch (error) {
      window.alert(`导入失败：${error.message}`);
    }
  };
  reader.readAsText(file);
}

function mergeHistory(incoming, existing) {
  const byHash = new Map();
  for (const record of [...incoming, ...existing]) {
    if (!record || !record.answerHash || !record.savedAt || !record.answers) continue;
    const previous = byHash.get(record.answerHash);
    if (!previous || new Date(record.savedAt) > new Date(previous.savedAt)) {
      byHash.set(record.answerHash, record);
    }
  }
  return [...byHash.values()]
    .sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt))
    .slice(0, 80);
}

function getVerdict(metrics) {
  if (metrics.totalSafe >= 80) return '结构稳，继续保持。重点不是证明自己强，而是维持低消耗、低杠杆和可撤退。';
  if (metrics.totalSafe >= 60) return '有缺口，看红灯项。先补最容易拖垮你的主题，不要一次性改完所有东西。';

  const worstThemes = state.data.themes
    .map(theme => ({ name: theme.name, score: metrics.themeScores[theme.id] }))
    .sort((a, b) => a.score - b.score)
    .slice(0, 2)
    .map(theme => theme.name)
    .join('、');
  return `多处高危，优先补 ${worstThemes} 主题。先保现金流、睡眠和退出能力，再谈增长。`;
}

function updateMiniProgress() {
  if (!state.data) {
    miniProgress.textContent = '载入中';
    return;
  }
  const stats = getOverallStats();
  miniProgress.textContent = `${stats.answered}/${stats.total} 已答`;
}

function destroyChart() {
  if (state.chart) {
    state.chart.destroy();
    state.chart = null;
  }
}

function loadAnswers() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const history = raw ? JSON.parse(raw) : [];
    return Array.isArray(history) ? history : [];
  } catch {
    return [];
  }
}

function saveHistory() {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history));
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatText(value) {
  return escapeHtml(value).replace(/\n/g, '<br>');
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '未知时间';
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
