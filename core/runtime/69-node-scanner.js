/**
 * Part 69: AI 节点送中检测与可用节点雷达（Node Scanner & Region Error Helper）
 *
 * - 当 Antigravity 出现地区限制 / 送中 / 网络不可用报错横幅时，自动在报错横幅旁挂载「检测送中 / 找可用节点」按钮
 * - 支持快捷键 ⌥⇧G / Alt+Shift+G 或在设置中随时打开
 * - 模式 1：1 秒直测当前出口对 Antigravity (Google AI)、Google 识别国码（抓送中）与 CF 机房的连通性
 * - 模式 2：复用本机 verge-mihomo / mihomo 隔离并发扫描 Clash Verge 与自定义订阅，按 6 级榜单排出可用节点
 */
  const NODE_SCANNER_REGION_ERR_RE =
    /(?:location is not supported|region is not supported|not available in your (?:country|region|location)|unsupported (?:location|region|country)|FAILED_PRECONDITION|region restricted|country or region|当前地区不可用|不支持(?:您所在的|当前)(?:国家或)?地区|地区限制|区域受限|无法在您所在的地区使用|ECONNRESET|ERR_PROXY_CONNECTION_FAILED|UNAVAILABLE:\s*(?:No connection|Connect|TLS))/i;

  function isRegionOrNetworkErrorText(text) {
    const s = String(text || '').trim();
    if (!s || s.length > 1200) return false;
    return NODE_SCANNER_REGION_ERR_RE.test(s);
  }

  function filterNodeScanResults(results = [], filter = 'all') {
    const list = Array.isArray(results) ? results : [];
    if (filter === 'ok') return list.filter((x) => Number(x.tier) <= 3);
    if (filter === 'warn') return list.filter((x) => Number(x.tier) === 4);
    if (filter === 'fail') return list.filter((x) => Number(x.tier) >= 5);
    return list;
  }

  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.nodeScanner !== false) {
    (() => {
      const BACKDROP_ID = 'isdou-nodescan-backdrop';
      const MODAL_ID = 'isdou-nodescan-modal';
      const RESCUE_BAR_ID = 'isdou-nodescan-bar';
      const TOAST_ID = 'isdou-drop-toast';

      let disposed = false;
      let isOpen = false;
      let state = null;
      let checkingCurrent = false;
      let resultFilter = 'all'; // 'all' | 'ok' | 'warn' | 'fail'
      let usOnly = false;
      let showAddSub = false;
      let dismissedBannerSig = '';
      let pollTimer = 0;
      let bannerScanTimer = 0;
      let reqSeq = 1;
      const pendingReqs = new Map();

      let backdropEl = null;
      let modalEl = null;

      function esc(str) {
        return String(str == null ? '' : str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function showToast(text, tone = 'ok') {
        if (!document.body || !text) return;
        let toast = document.getElementById(TOAST_ID);
        if (!toast) {
          toast = document.createElement('div');
          toast.id = TOAST_ID;
          toast.setAttribute('data-ag-i18n-exclude', 'true');
          document.body.appendChild(toast);
        }
        toast.dataset.tone = tone;
        toast.textContent = text;
        toast.classList.add('is-visible');
        clearTimeout(toast.__nsTimer);
        toast.__nsTimer = setTimeout(() => toast.classList.remove('is-visible'), 2400);
      }

      window.__ag_on_node_scanner_response = (reqId, payload) => {
        const cb = pendingReqs.get(String(reqId));
        if (!cb) return;
        pendingReqs.delete(String(reqId));
        cb(payload);
      };

      function callScanner(payload = {}, timeoutMs = 20000) {
        return new Promise((resolve) => {
          if (typeof window.__agNodeScannerRequest !== 'function') {
            resolve({ ok: false, error: '节点体检服务未连接' });
            return;
          }
          const reqId = `ns_${Date.now()}_${reqSeq++}`;
          const timer = setTimeout(() => {
            if (pendingReqs.has(reqId)) {
              pendingReqs.delete(reqId);
              resolve({ ok: false, error: '请求超时' });
            }
          }, timeoutMs);
          pendingReqs.set(reqId, (res) => {
            clearTimeout(timer);
            resolve(res || { ok: false, error: '空响应' });
          });
          try {
            window.__agNodeScannerRequest(JSON.stringify(Object.assign({ reqId }, payload)));
          } catch (err) {
            clearTimeout(timer);
            pendingReqs.delete(reqId);
            resolve({ ok: false, error: err?.message || '调用失败' });
          }
        });
      }

      function ensureModalDom() {
        if (backdropEl && backdropEl.isConnected && modalEl && modalEl.isConnected) return;
        if (!document.body) return;
        document.getElementById(BACKDROP_ID)?.remove();

        backdropEl = document.createElement('div');
        backdropEl.id = BACKDROP_ID;
        backdropEl.setAttribute('data-ag-i18n-exclude', 'true');
        backdropEl.setAttribute('data-open', 'false');

        modalEl = document.createElement('div');
        modalEl.id = MODAL_ID;
        modalEl.setAttribute('role', 'dialog');
        modalEl.setAttribute('aria-modal', 'true');
        modalEl.setAttribute('aria-label', 'AI 节点送中体检与可用节点扫描');

        backdropEl.appendChild(modalEl);
        document.body.appendChild(backdropEl);
        backdropEl.addEventListener('click', (e) => {
          if (e.target === backdropEl) closeModal();
        });
      }

      function syncScanPolling() {
        if (pollTimer) {
          clearInterval(pollTimer);
          pollTimer = 0;
        }
        if (isOpen && state?.scan?.running) {
          pollTimer = setInterval(async () => {
            if (disposed || !isOpen) {
              syncScanPolling();
              return;
            }
            const res = await callScanner({ action: 'getStatus' }, 6000);
            if (res?.ok) {
              state = res;
              renderModal();
              if (!res.scan?.running) syncScanPolling();
            }
          }, 900);
        }
      }

      async function runCurrentCheck() {
        if (checkingCurrent) return;
        checkingCurrent = true;
        renderModal();
        const res = await callScanner({ action: 'checkCurrent' }, 18000);
        checkingCurrent = false;
        if (res?.ok) {
          state = res;
        } else if (res?.error) {
          showToast(res.error, 'warn');
        }
        renderModal();
      }

      async function openModal({ autoCheckCurrent = true } = {}) {
        if (disposed) return;
        ensureModalDom();
        if (!backdropEl) return;
        isOpen = true;
        backdropEl.setAttribute('data-open', 'true');
        renderModal();
        const res = await callScanner({ action: 'getStatus' }, 8000);
        if (res?.ok) {
          state = res;
          renderModal();
          syncScanPolling();
        }
        if (autoCheckCurrent && !checkingCurrent) {
          void runCurrentCheck();
        }
      }

      function closeModal() {
        isOpen = false;
        showAddSub = false;
        if (backdropEl) backdropEl.setAttribute('data-open', 'false');
        syncScanPolling();
      }

      function statusMeta(val, kind = 'std') {
        const s = String(val || '-');
        if (kind === 'cc') {
          if (['CHN', 'HKG', 'MAC', 'RUS', 'IRN', 'BLR'].includes(s)) return { cls: 'is-danger', text: s };
          if (s !== '-' && s.length === 3) return { cls: 'is-ok', text: s };
          return { cls: 'is-muted', text: '-' };
        }
        if (s === 'PASS') return { cls: 'is-ok', text: 'PASS' };
        if (s === 'REJECT') return { cls: 'is-danger', text: 'REJECT' };
        if (s.startsWith('BLOCK')) return { cls: 'is-danger', text: '403' };
        if (s === 'TIMEOUT') return { cls: 'is-warn', text: '超时' };
        if (s.startsWith('HTTP(')) return { cls: 'is-warn', text: s.slice(5, -1) };
        if (s !== '-') return { cls: 'is-warn', text: s };
        return { cls: 'is-muted', text: '-' };
      }

      function shortTierTag(item) {
        const t = Number(item?.tier);
        if (t === 0) return isdouText('美区原生', 'US Native');
        if (t === 1) return isdouText('可用', 'OK');
        if (t === 3) return isdouText('高倍率', 'High Rate');
        if (t === 4) return isdouText('疑似送中', 'Region Blocked');
        return isdouText('不可用', 'Unavailable');
      }

      function tierDotClass(tier) {
        const t = Number(tier);
        if (t <= 1) return 'is-ok';
        if (t === 2) return 'is-info';
        if (t === 3 || t === 4) return 'is-warn';
        return 'is-danger';
      }

      function renderProbeCell(label, val, kind = 'std') {
        if (kind === 'raw') {
          const txt = String(val || '-');
          return (
            `<div class="ns-probe-cell">` +
            `<span class="ns-probe-k">${esc(label)}</span>` +
            `<span class="ns-probe-v">${esc(txt)}</span>` +
            `</div>`
          );
        }
        const m = statusMeta(val, kind);
        return (
          `<div class="ns-probe-cell">` +
          `<span class="ns-probe-k">${esc(label)}</span>` +
          `<span class="ns-probe-v"><span class="ns-dot ${m.cls}"></span>${esc(m.text)}</span>` +
          `</div>`
        );
      }

      function renderCurrentCard() {
        const cur = state?.lastCurrentCheck || null;
        if (checkingCurrent && !cur) {
          return (
            `<div class="ns-hero">` +
            `<div class="ns-hero-top">` +
            `<div class="ns-hero-identity">` +
            `<div class="ns-cc-stamp">…</div>` +
            `<div class="ns-hero-copy"><div class="ns-hero-title">${esc(isdouText('正在检测当前代理出口', 'Checking active network exit'))}</div><div class="ns-hero-meta">${esc(isdouText('探测 Antigravity (Google AI) · Google 识别国码 · 出口机房', 'Probing Antigravity (Google AI) · Google country code · Cloudflare exit'))}</div></div>` +
            `</div></div></div>`
          );
        }
        if (!cur) {
          return (
            `<div class="ns-hero">` +
            `<div class="ns-hero-top">` +
            `<div class="ns-hero-identity">` +
            `<div class="ns-cc-stamp">---</div>` +
            `<div class="ns-hero-copy"><div class="ns-hero-title">${esc(isdouText('尚未检测当前出口', 'Exit not tested yet'))}</div><div class="ns-hero-meta">${esc(isdouText('约 1–2 秒即可判断当前节点是否送中', 'Takes 1–2s to verify Antigravity reachability & region'))}</div></div>` +
            `</div>` +
            `<button type="button" class="ns-btn is-primary" data-ns-act="check-current">${esc(isdouText('立即秒测', 'Test Exit'))}</button>` +
            `</div></div>`
          );
        }
        const r = cur.result || {};
        const tone = cur.tier <= 1 ? 'is-ok' : cur.tier <= 3 ? 'is-warn' : 'is-danger';
        const stamp = r.googleCc && r.googleCc !== '-' ? r.googleCc : r.cfLoc && r.cfLoc !== '-' ? r.cfLoc : 'ERR';
        const msTxt = r.aiMs != null ? `${r.aiMs}ms` : r.cfMs != null ? `${r.cfMs}ms` : '-';
        const cfTxt = r.cfColo && r.cfColo !== '-' ? `${r.cfLoc}/${r.cfColo}` : r.cfLoc || '-';
        return (
          `<div class="ns-hero ${tone}">` +
          `<div class="ns-hero-top">` +
          `<div class="ns-hero-identity">` +
          `<div class="ns-cc-stamp" title="Google 识别国家/地区码">${esc(stamp)}</div>` +
          `<div class="ns-hero-copy">` +
          `<div class="ns-hero-title">${esc(cur.verdict)}</div>` +
          `<div class="ns-hero-meta">Google 延迟 ${esc(msTxt)} · Cloudflare ${esc(cfTxt)}</div>` +
          `</div></div>` +
          `<button type="button" class="ns-btn" data-ns-act="check-current"${checkingCurrent ? ' disabled' : ''}>${esc(checkingCurrent ? isdouText('检测中…', 'Testing…') : isdouText('重测出口', 'Re-test'))}</button>` +
          `</div>` +
          `<div class="ns-probes-grid">` +
          `${renderProbeCell('Antigravity (Google AI)', r.aiStatus)}` +
          `${renderProbeCell(isdouText('Google 识别国码', 'Google Region'), r.googleCc, 'cc')}` +
          `${renderProbeCell(isdouText('Cloudflare 出口', 'Cloudflare Exit'), cfTxt, 'raw')}` +
          `</div></div>`
        );
      }

      function renderBatchSection() {
        const scan = state?.scan || {};
        const subs = state?.subscriptions || [];
        const mihomoOk = Boolean(state?.mihomoAvailable);
        const allResults = Array.isArray(scan.results) ? scan.results : [];
        const filtered = filterNodeScanResults(allResults, resultFilter);
        const okCount = allResults.filter((x) => Number(x.tier) <= 3).length;
        const warnCount = allResults.filter((x) => Number(x.tier) === 4).length;
        const failCount = allResults.length - okCount - warnCount;

        const subsHtml = subs.length
          ? subs
              .map(
                (s) =>
                  `<span class="ns-sub-chip" title="${esc(s.hostHint || '')}">` +
                  `<span>${esc(s.name)}</span><small>${esc(s.origin === 'ClashVerge' ? 'Verge' : s.hostHint)}</small>` +
                  (s.origin === 'custom'
                    ? `<button type="button" class="ns-sub-del" data-ns-del-sub="${esc(s.id)}" aria-label="移除订阅">×</button>`
                    : '') +
                  `</span>`
              )
              .join('')
          : `<span class="ns-muted">未发现订阅源</span>`;

        const addSubForm = showAddSub
          ? `<div class="ns-add-sub">` +
            `<input type="text" id="ns-sub-name" placeholder="订阅别名" />` +
            `<input type="password" id="ns-sub-url" placeholder="粘贴 Clash 订阅链接（仅本机 0600 隔离保存）" />` +
            `<button type="button" class="ns-btn is-primary" data-ns-act="save-sub">保存</button>` +
            `<button type="button" class="ns-btn" data-ns-act="cancel-sub">取消</button>` +
            `</div>`
          : '';

        const pct = scan.total ? Math.min(100, Math.round(((scan.done || 0) / scan.total) * 100)) : 12;
        const progressHtml = scan.running
          ? `<div class="ns-progress">` +
            `<div class="ns-progress-top"><span>隔离并发扫描中（不断开当前代理）</span><span>${scan.done || 0}${scan.total ? ` / ${scan.total}` : ''}</span></div>` +
            `<div class="ns-bar"><div class="ns-bar-fill" style="width:${pct}%"></div></div></div>`
          : '';

        const errHtml = scan.error ? `<div class="ns-err-note">${esc(scan.error)}</div>` : '';

        const rowsHtml = filtered.length
          ? `<div class="ns-list-card">` +
            `<div class="ns-table-head">` +
            `<span>节点</span><span>Antigravity</span><span>国码</span><span class="ns-th-r">延迟</span>` +
            `</div>` +
            filtered
              .map((item) => {
                const r = item.result || {};
                const g = statusMeta(r.aiStatus);
                const cc = statusMeta(r.googleCc, 'cc');
                const msTxt = r.aiMs != null ? `${r.aiMs}ms` : r.cfMs != null ? `${r.cfMs}ms` : '-';
                return (
                  `<button type="button" class="ns-row is-tier-${item.tier}" data-ns-copy="${esc(item.name)}" title="点击复制节点名：${esc(item.name)}">` +
                  `<span class="ns-row-node">` +
                  `<span class="ns-dot ${tierDotClass(item.tier)}"></span>` +
                  `<span class="ns-node-info"><span class="ns-node-name">${esc(item.name)}</span><span class="ns-node-sub">${esc(shortTierTag(item))}</span></span>` +
                  `</span>` +
                  `<span class="ns-cell ${g.cls}"><span class="ns-dot ${g.cls}"></span>${esc(g.text)}</span>` +
                  `<span class="ns-cell ${cc.cls}">${esc(cc.text)}</span>` +
                  `<span class="ns-ms">${esc(msTxt)}</span>` +
                  `</button>`
                );
              })
              .join('') +
            `</div>`
          : !scan.running
            ? `<div class="ns-empty">${mihomoOk ? '点击右上「扫描节点」即可在不中断当前代理的情况下并发排查全订阅可用节点' : '未检测到 Clash Verge / mihomo 内核，可先使用上方「重测出口」逐个排查'}</div>`
            : '';

        return (
          `<div class="ns-batch-section">` +
          `<div class="ns-batch-head">` +
          `<div class="ns-batch-left">` +
          `<span class="ns-section-label">${esc(isdouText('订阅节点', 'Proxy Nodes'))}</span>` +
          `${subsHtml}` +
          `</div>` +
          `<div class="ns-batch-right">` +
          `<label class="ns-check"><input type="checkbox" id="ns-us-only"${usOnly ? ' checked' : ''} /> ${esc(isdouText('仅测美区', 'US Only'))}</label>` +
          `<button type="button" class="ns-btn" data-ns-act="toggle-add-sub">${esc(isdouText('+ 订阅', '+ Sub'))}</button>` +
          (scan.running
            ? `<button type="button" class="ns-btn is-danger" data-ns-act="cancel-scan">${esc(isdouText('停止', 'Stop'))}</button>`
            : `<button type="button" class="ns-btn is-primary" data-ns-act="start-scan"${!mihomoOk ? ' disabled' : ''}>${esc(isdouText('扫描节点', 'Scan Nodes'))}</button>`) +
          `</div></div>` +
          `${addSubForm}` +
          `${progressHtml}` +
          `${errHtml}` +
          (allResults.length > 0
            ? `<div class="ns-filter-bar">` +
              `<div class="ns-seg-group">` +
              `<button type="button" class="ns-ftab${resultFilter === 'all' ? ' is-active' : ''}" data-ns-filter="all">${esc(isdouText('全部', 'All'))} ${allResults.length}</button>` +
              `<button type="button" class="ns-ftab${resultFilter === 'ok' ? ' is-active' : ''}" data-ns-filter="ok">${esc(isdouText('可用', 'OK'))} ${okCount}</button>` +
              `<button type="button" class="ns-ftab${resultFilter === 'warn' ? ' is-active' : ''}" data-ns-filter="warn">${esc(isdouText('送中', 'Blocked'))} ${warnCount}</button>` +
              `<button type="button" class="ns-ftab${resultFilter === 'fail' ? ' is-active' : ''}" data-ns-filter="fail">${esc(isdouText('不可用', 'Down'))} ${failCount}</button>` +
              `</div>` +
              `<span class="ns-copy-tip">${esc(isdouText('点击任意行复制节点名', 'Click any row to copy node name'))}</span>` +
              `</div>`
            : '') +
          `${rowsHtml}` +
          `</div>`
        );
      }

      function wireModalEvents() {
        if (!modalEl) return;
        modalEl.querySelector('[data-ns-act="close"]')?.addEventListener('click', closeModal);
        modalEl.querySelector('[data-ns-act="check-current"]')?.addEventListener('click', () => void runCurrentCheck());
        modalEl.querySelector('#ns-us-only')?.addEventListener('change', (e) => {
          usOnly = Boolean(e.target.checked);
        });
        modalEl.querySelector('[data-ns-act="toggle-add-sub"]')?.addEventListener('click', () => {
          showAddSub = !showAddSub;
          renderModal();
        });
        modalEl.querySelector('[data-ns-act="cancel-sub"]')?.addEventListener('click', () => {
          showAddSub = false;
          renderModal();
        });
        modalEl.querySelector('[data-ns-act="save-sub"]')?.addEventListener('click', async () => {
          const name = modalEl.querySelector('#ns-sub-name')?.value || '';
          const url = modalEl.querySelector('#ns-sub-url')?.value || '';
          const res = await callScanner({ action: 'addSubscription', name, url });
          if (res?.ok) {
            state = res;
            showAddSub = false;
            showToast('订阅已保存（0600 本地隔离）', 'ok');
            renderModal();
          } else {
            showToast(res?.error || '保存失败', 'warn');
          }
        });
        modalEl.querySelectorAll('[data-ns-del-sub]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-ns-del-sub');
            const res = await callScanner({ action: 'removeSubscription', id });
            if (res?.ok) {
              state = res;
              renderModal();
            }
          });
        });
        modalEl.querySelector('[data-ns-act="start-scan"]')?.addEventListener('click', async () => {
          const res = await callScanner({ action: 'startScan', usOnly });
          if (res?.ok) {
            state = res;
            renderModal();
            syncScanPolling();
          } else {
            showToast(res?.error || '启动扫描失败', 'warn');
          }
        });
        modalEl.querySelector('[data-ns-act="cancel-scan"]')?.addEventListener('click', async () => {
          const res = await callScanner({ action: 'cancelScan' });
          if (res?.ok) {
            state = res;
            renderModal();
            syncScanPolling();
          }
        });
        modalEl.querySelectorAll('[data-ns-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            resultFilter = btn.getAttribute('data-ns-filter') || 'all';
            renderModal();
          });
        });
        modalEl.querySelectorAll('[data-ns-copy]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const name = btn.getAttribute('data-ns-copy') || '';
            try {
              await navigator.clipboard.writeText(name);
              showToast(`已复制节点名：${name}`, 'ok');
            } catch {
              showToast(name, 'info');
            }
          });
        });
      }

      function renderModal() {
        if (!modalEl || !isOpen) return;
        const iconSvg =
          `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
          `<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8"/><path d="M3.6 15h16.8"/><path d="M12 3a13.5 13.5 0 0 1 0 18"/><path d="M12 3a13.5 13.5 0 0 0 0 18"/>` +
          `</svg>`;
        modalEl.innerHTML =
          `<div class="ns-header">` +
          `<div class="ns-title-row"><span class="ns-title-icon">${iconSvg}</span><span class="ns-title-text">${esc(isdouText('AI 节点送中体检台', 'AI Region & Exit Check'))}</span><kbd>⌥⇧G</kbd></div>` +
          `<button type="button" class="ns-close" data-ns-act="close" aria-label="${esc(isdouText('关闭', 'Close'))}">×</button>` +
          `</div>` +
          `<div class="ns-body">${renderCurrentCard()}${renderBatchSection()}</div>`;
        wireModalEvents();
      }

      // 与 #isdou-resume-bar 完全同款视觉风格：当出现独立地区受限/送中横幅且续跑条未接管时，在输入框上方展示节点排查推荐条
      function syncRegionRescueBar() {
        if (disposed || !document.body) return;
        const existingBar = document.getElementById(RESCUE_BAR_ID);
        // 若 #isdou-resume-bar 已在输入框上方展示（已内置「检测送中 / 找可用节点」按钮），避免重叠双条
        if (document.getElementById('isdou-resume-bar')) {
          existingBar?.remove();
          return;
        }

        const composer = document.querySelector('.surface-composer');
        if (!composer || !composer.parentElement) {
          existingBar?.remove();
          return;
        }

        const candidates = [];
        for (const scope of [composer.parentElement, composer.parentElement.parentElement]) {
          if (!scope) continue;
          scope.querySelectorAll('[role="alert"], [data-testid*="error"], [class*="error"], [class*="banner"]').forEach((el) => {
            candidates.push(el);
          });
        }
        document.querySelectorAll('[role="alert"], [data-testid*="error-banner"]').forEach((el) => {
          candidates.push(el);
        });

        let matchedText = '';
        const visited = new Set();
        for (const el of candidates) {
          if (!el || !el.isConnected || visited.has(el)) continue;
          visited.add(el);
          if (
            el.closest('#' + BACKDROP_ID) ||
            el.closest('#' + RESCUE_BAR_ID) ||
            el.closest('[data-testid="user-message"], [data-markdown-root], .prose, pre, code')
          ) {
            continue;
          }
          const txt = String(el.textContent || '').trim();
          if (!isRegionOrNetworkErrorText(txt)) continue;
          if (el.getBoundingClientRect().height > 260) continue;
          matchedText = txt.slice(0, 120);
          break;
        }

        if (!matchedText || matchedText === dismissedBannerSig) {
          existingBar?.remove();
          return;
        }

        let bar = existingBar;
        if (!bar) {
          bar = document.createElement('div');
          bar.id = RESCUE_BAR_ID;
          bar.setAttribute('data-ag-i18n-exclude', 'true');
          bar.innerHTML =
            `<div class="isdou-nsbar-left">` +
            `<span class="isdou-nsbar-dot"></span>` +
            `<span class="isdou-nsbar-text">检测到地区受限或代理异常 · 建议检测当前节点是否送中并切换可用节点</span>` +
            `</div>` +
            `<div class="isdou-nsbar-actions">` +
            `<button type="button" class="isdou-nsbar-btn" data-nsbar-act="scan">检测送中 / 找可用节点</button>` +
            (typeof window.__isdouAccountSwitcher?.switchAccount === 'function'
              ? `<button type="button" class="isdou-nsbar-chip" data-nsbar-act="switch">⇄ 切换账号</button>`
              : '') +
            `<button type="button" class="isdou-nsbar-close" data-nsbar-act="close" aria-label="关闭提示">×</button>` +
            `</div>`;
          bar.addEventListener('click', (e) => {
            const btn = e.target?.closest?.('[data-nsbar-act]');
            if (!btn) return;
            e.preventDefault();
            e.stopPropagation();
            const act = btn.getAttribute('data-nsbar-act');
            if (act === 'scan') {
              void openModal({ autoCheckCurrent: true });
            } else if (act === 'switch') {
              window.__isdouAccountSwitcher?.switchAccount?.();
            } else if (act === 'close') {
              dismissedBannerSig = matchedText;
              bar.remove();
            }
          });
        }
        if (bar.parentElement !== composer.parentElement) {
          composer.parentElement.insertBefore(bar, composer);
        }
      }

      const onKeyDown = (e) => {
        if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyG') {
          e.preventDefault();
          if (isOpen) closeModal();
          else void openModal({ autoCheckCurrent: true });
        } else if (e.key === 'Escape' && isOpen) {
          e.preventDefault();
          closeModal();
        }
      };

      document.addEventListener('keydown', onKeyDown, true);
      bannerScanTimer = setInterval(syncRegionRescueBar, 1500);
      setTimeout(syncRegionRescueBar, 600);

      window.__isdouNodeScanner = {
        open: (opts) => void openModal(opts),
        close: closeModal,
        isOpen: () => isOpen,
        scanBanners: syncRegionRescueBar
      };

      window.__ag_cleanup_fns.push(() => {
        disposed = true;
        if (pollTimer) clearInterval(pollTimer);
        if (bannerScanTimer) clearInterval(bannerScanTimer);
        document.removeEventListener('keydown', onKeyDown, true);
        document.getElementById(RESCUE_BAR_ID)?.remove();
        document.getElementById(BACKDROP_ID)?.remove();
        delete window.__ag_on_node_scanner_response;
        delete window.__isdouNodeScanner;
      });
    })();
  }
