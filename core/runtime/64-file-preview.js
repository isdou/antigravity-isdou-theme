  /* ========================================================================
   * Part 64: Right-Pane Live File Preview (HTML / SVG / Markdown)
   * - 检测右侧文件查看器打开的可渲染文件（.html / .htm / .svg / .md / .mdx）
   * - 默认原地渲染预览，顶栏提供「预览 | 源码」一键切换、刷新、视口/底纹/缩放与系统打开
   * - 通过 Daemon 安全读取完整本地文件并内联相对资源，避免虚拟滚动截断与裂图
   * - 支持文件变更自动热刷新（mtime 轮询），并在切换标签或卸载时零残留清理
   * ======================================================================== */
  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.filePreview !== false) {
    (function initRightPaneFilePreview() {
      const OVERLAY_ID = 'isdou-fp-overlay';
      const BAR_ID = 'isdou-fp-bar';
      const STAGE_ID = 'isdou-fp-stage';
      const HOST_ATTR = 'data-isdou-fp-host';
      const HOST_MODE_ATTR = 'data-isdou-fp-mode';
      const PREVIEW_EXT_RE = /\.(?:html?|svg|md|markdown|mdx)(?:$|[?#:\s"'`)\]>])/i;
      const ANY_FILE_EXT_RE = /[A-Za-z0-9_\-\u4E00-\u9FFF]+\.([a-z0-9]{1,10})(?:$|[?#:\s"'`)\]>])/i;
      const FILE_TOKEN_RE = /(?:file:\/\/\/[^\s"'`<>()[\]]+|(?:\/|~\/|[A-Za-z]:\\)[^\s"'`<>()[\]]*\.(?:html?|svg|md|markdown|mdx)|[A-Za-z0-9_.\-/\\]+\.(?:html?|svg|md|markdown|mdx))/i;

      const ICONS = {
        refresh:
          '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 8a5.5 5.5 0 1 1-1.35-3.6"/><path d="M13.5 2.75v2.75h-2.75"/></svg>',
        desktop:
          '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.5" width="12" height="8.5" rx="1.5"/><path d="M5.5 13.5h5"/><path d="M8 11v2.5"/></svg>',
        mobile:
          '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="1.75" width="7" height="12.5" rx="1.5"/><path d="M7.5 11.75h1"/></svg>',
        external:
          '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 2.5h4v4"/><path d="M6.5 9.5 13.5 2.5"/><path d="M12.5 9v3.5a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1H7"/></svg>',
        zoomIn:
          '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M8 4v8"/><path d="M4 8h8"/></svg>',
        zoomOut:
          '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M4 8h8"/></svg>',
        grid:
          '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M8 2.5v11M2.5 8h11"/></svg>'
      };

      const pendingRpc = new Map();
      let rpcSeq = 0;

      function callFilePreview(payload) {
        return new Promise((resolve) => {
          if (typeof window.__agFilePreviewRequest !== 'function') {
            resolve({ ok: false, noBridge: true, error: 'Daemon 文件预览通道暂未就绪' });
            return;
          }
          const reqId = `fp-${Date.now()}-${++rpcSeq}`;
          const timer = setTimeout(() => {
            pendingRpc.delete(reqId);
            resolve({ ok: false, timeout: true, error: '读取预览超时' });
          }, 20000);
          pendingRpc.set(reqId, (res) => {
            clearTimeout(timer);
            resolve(res || { ok: false, error: '空响应' });
          });
          try {
            window.__agFilePreviewRequest(JSON.stringify(Object.assign({ reqId }, payload)));
          } catch (err) {
            clearTimeout(timer);
            pendingRpc.delete(reqId);
            resolve({ ok: false, error: err?.message || String(err) });
          }
        });
      }

      window.__ag_on_file_preview = function (reqId, payload) {
        const cb = pendingRpc.get(reqId);
        if (!cb) return;
        pendingRpc.delete(reqId);
        try {
          cb(payload);
        } catch {}
      };

      let disposed = false;
      let domObs = null;
      let scanTimer = 0;
      let pollTimer = 0;
      let activeHost = null;
      let activeFileKey = '';
      let activeDescriptor = null;
      let activeData = null;
      let activeError = '';
      let activeErrorMeta = null;
      let activeLoading = false;
      let loadToken = 0;
      let viewportMode = 'desktop'; // 'desktop' | 'mobile'
      let svgBgMode = 'checker'; // 'checker' | 'light' | 'dark'
      let svgZoom = 100;
      const modeByFileKey = new Map(); // fileKey -> 'preview' | 'source'
      let recentClickHint = null; // { filePath, fileName, ts }

      function escHtml(str) {
        return String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function detectKindByName(nameOrPath) {
        const clean = String(nameOrPath || '')
          .trim()
          .split(/[?#]/)[0]
          .replace(/:(\d+)(?::(\d+))?$/, '')
          .toLowerCase();
        if (!clean) return null;
        if (clean.endsWith('.html') || clean.endsWith('.htm')) return 'html';
        if (clean.endsWith('.svg')) return 'svg';
        if (clean.endsWith('.md') || clean.endsWith('.markdown') || clean.endsWith('.mdx')) return 'markdown';
        return null;
      }

      function extractFileName(rawPath) {
        const clean = String(rawPath || '')
          .trim()
          .replace(/^file:\/\//i, '')
          .split(/[?#]/)[0]
          .replace(/:(\d+)(?::(\d+))?$/, '');
        const parts = clean.split(/[\\/]/).filter(Boolean);
        return parts.length > 0 ? parts[parts.length - 1] : clean;
      }

      function normalizeFileToken(raw) {
        let s = String(raw || '').trim();
        if (!s) return '';
        if (/^file:\/\//i.test(s)) {
          try {
            s = decodeURIComponent(s.replace(/^file:\/\//i, '').split(/[?#]/)[0]);
            if (/^\/[A-Za-z]:\//.test(s)) s = s.slice(1);
          } catch {
            s = s.replace(/^file:\/\//i, '').split(/[?#]/)[0];
          }
        } else {
          s = s.split(/[?#]/)[0];
        }
        return s.replace(/:(\d+)(?::(\d+))?$/, '').trim();
      }

      function resolveCurrentProjectName() {
        try {
          const crumbs = document.querySelectorAll('[data-main-content-header="true"] [data-testid="breadcrumb-segment"]');
          if (crumbs.length >= 1) {
            const first = String(crumbs[0].textContent || '').trim();
            if (first && first.length < 80) return first;
          }
        } catch {}
        try {
          const title = String(document.title || '').trim();
          const parts = title.split(/\s+[-—–|·]\s+/).map((x) => x.trim()).filter(Boolean);
          if (parts.length >= 2) {
            const candidate = parts[parts.length - 2];
            if (candidate && !/^antigravity/i.test(candidate)) return candidate;
          }
        } catch {}
        return '';
      }

      function onDocumentClickCapture(e) {
        if (disposed) return;
        const target = e.target;
        if (!target || typeof target.closest !== 'function') return;
        if (target.closest(`#${OVERLAY_ID}`)) return;

        // 捕获对话流中点击的文件链接或文件路径芯片
        const link = target.closest('a[href], button, [role="button"], [data-file-path], [data-path], [title]');
        if (!link) return;

        const attrs = [
          link.getAttribute('href'),
          link.getAttribute('data-file-path'),
          link.getAttribute('data-path'),
          link.getAttribute('title'),
          link.getAttribute('aria-label'),
          (link.textContent || '').trim().slice(0, 240)
        ].filter(Boolean);

        for (const raw of attrs) {
          const m = String(raw).match(FILE_TOKEN_RE);
          if (!m) {
            // 若点击了其他明确扩展名文件（如 .mp4/.png/.ts），清空旧提示避免跨文件串味
            if (ANY_FILE_EXT_RE.test(String(raw))) {
              recentClickHint = null;
            }
            continue;
          }
          const normalized = normalizeFileToken(m[0]);
          if (!detectKindByName(normalized)) continue;
          recentClickHint = {
            filePath: /^(?:\/|~\/|[A-Za-z]:\\)/.test(normalized) ? normalized : '',
            relativePath: normalized,
            fileName: extractFileName(normalized),
            ts: Date.now()
          };
          scheduleScan(120);
          scheduleScan(450);
          return;
        }
      }

      function isVisibleBox(el) {
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        return r.width >= 160 && r.height >= 120;
      }

      function isElementEffectivelyVisible(el) {
        if (!el || !el.isConnected) return false;
        if (el.hidden) return false;
        try {
          const st = window.getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
        } catch {}
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      }

      function hasNativeNonCodeMediaSurface(host) {
        if (!host) return false;
        const mediaNodes = host.querySelectorAll(
          'video, audio, webview, embed, object, iframe:not(.isdou-fp-iframe), [data-testid*="video"], [data-testid*="audio"], [data-testid*="media-viewer"], [data-testid*="image-viewer"], [data-testid*="pdf-viewer"]'
        );
        for (let i = 0; i < mediaNodes.length; i++) {
          const n = mediaNodes[i];
          if (n.closest(`#${OVERLAY_ID}`)) continue;
          if (isElementEffectivelyVisible(n)) return true;
        }
        return false;
      }

      function findRightFileHost() {
        const sideBodies = document.querySelectorAll('[data-side-panel-body]');
        for (let i = 0; i < sideBodies.length; i++) {
          const body = sideBodies[i];
          if (!isVisibleBox(body)) continue;
          // 排除旁路提问（Side Question）面板
          if (body.querySelector('[data-testid="side-question-tab-header-title"], [data-testid="conversation-view"]')) {
            continue;
          }
          // 排除 Diff 对比视图，避免遮挡代码 diff review
          if (body.querySelector('.monaco-diff-editor')) {
            continue;
          }
          // 排除原生视频 / 音频 / 图片 / PDF / 网页预览宿主，绝不误劫持成 HTML 预览
          if (hasNativeNonCodeMediaSurface(body)) {
            continue;
          }
          return body;
        }
        // 兜底：若页面结构调整，直接定位可见的 .file-viewer-root 宿主
        const fv = document.querySelector('.file-viewer-root');
        if (fv && isVisibleBox(fv)) {
          const host = fv.closest('[data-side-panel-body]') || fv.parentElement || fv;
          if (!hasNativeNonCodeMediaSurface(host)) return host;
        }
        return null;
      }

      function hasCodeViewerSurface(host) {
        if (!host) return false;
        const nodes = host.querySelectorAll('.file-viewer-root, .code-line, .monaco-editor, pre > code, [data-testid="file-viewer"]');
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          if (n.closest(`#${OVERLAY_ID}`)) continue;
          if (isElementEffectivelyVisible(n)) return true;
        }
        return false;
      }

      function hasNativeRenderedMarkdown(host) {
        if (!host) return false;
        if (hasCodeViewerSurface(host)) return false;
        return Boolean(host.querySelector('[data-markdown-root], .prose, .markdown'));
      }

      function isInactiveTabNode(el) {
        if (!el || typeof el.closest !== 'function') return false;
        const tab = el.closest('[role="tab"]');
        if (!tab) return false;
        return tab.getAttribute('aria-selected') === 'false' || tab.getAttribute('data-state') === 'inactive';
      }

      function readExplicitActiveTabLabel(scope) {
        if (!scope) return '';
        const activeSelectors = [
          '[role="tab"][aria-selected="true"]',
          '[role="tab"][data-state="active"]',
          '[data-testid*="tab"][aria-selected="true"]',
          '[data-testid*="tab"][data-active="true"]',
          '[data-testid*="tab-header"][data-active="true"]'
        ];
        for (const sel of activeSelectors) {
          let nodes = [];
          try {
            nodes = scope.querySelectorAll(sel);
          } catch {}
          for (let i = 0; i < nodes.length; i++) {
            const el = nodes[i];
            if (el.closest(`#${OVERLAY_ID}`)) continue;
            if (!isElementEffectivelyVisible(el)) continue;
            const raw =
              el.getAttribute('data-file-path') ||
              el.getAttribute('data-path') ||
              el.getAttribute('title') ||
              el.getAttribute('aria-label') ||
              el.textContent ||
              '';
            const clean = String(raw).trim();
            if (clean && ANY_FILE_EXT_RE.test(clean)) {
              return clean;
            }
          }
        }
        return '';
      }

      function extractFileCandidatesFromScope(root) {
        const results = [];
        if (!root) return results;

        const pushCandidate = (raw, weight) => {
          const text = String(raw || '').trim();
          if (!text || text.length > 500 || !PREVIEW_EXT_RE.test(text)) return;
          const m = text.match(FILE_TOKEN_RE);
          if (!m) return;
          const token = normalizeFileToken(m[0]);
          const kind = detectKindByName(token);
          if (!kind) return;
          const isAbs = /^(?:\/|~\/|[A-Za-z]:\\)/.test(token);
          const hasDir = token.includes('/') || token.includes('\\');
          results.push({
            token,
            kind,
            fileName: extractFileName(token),
            score: weight + (isAbs ? 30 : hasDir ? 15 : 0)
          });
        };

        // 1. 优先查选中的 tab / 文件标题 / 面包屑 / data-path 属性（跳过非激活 tab 与不可见元素）
        const prioritySelectors = [
          '[role="tab"][aria-selected="true"]',
          '[data-state="active"][role="tab"]',
          '[data-active="true"]',
          '[class*="file-title"]',
          '[data-testid*="file-name"]',
          '[data-testid*="file-path"]',
          '[data-testid*="tab-header"]',
          '[data-testid="breadcrumb-segment"]',
          '[data-file-path]',
          '[data-path]'
        ];

        for (const sel of prioritySelectors) {
          let nodes = [];
          try {
            nodes = root.querySelectorAll(sel);
          } catch {}
          for (let i = 0; i < nodes.length; i++) {
            const el = nodes[i];
            if (el.closest(`#${OVERLAY_ID}`)) continue;
            if (isInactiveTabNode(el)) continue;
            if (!isElementEffectivelyVisible(el)) continue;
            pushCandidate(el.getAttribute('data-file-path'), 60);
            pushCandidate(el.getAttribute('data-path'), 60);
            pushCandidate(el.getAttribute('title'), 55);
            pushCandidate(el.getAttribute('aria-label'), 45);
            pushCandidate(el.textContent, 40);
          }
        }

        // 2. 仅当高优先级未命中时，有限扫描顶部头栏区域（绝不盲扫整个面板正文或非激活标签）
        if (results.length === 0) {
          const headerNodes = root.querySelectorAll('header [title], header [aria-label], header span, header button, [role="tablist"] [aria-selected="true"]');
          const limit = Math.min(headerNodes.length, 60);
          for (let i = 0; i < limit; i++) {
            const el = headerNodes[i];
            if (el.closest(`#${OVERLAY_ID}, .file-viewer-root, .monaco-editor, pre, code`)) continue;
            if (isInactiveTabNode(el)) continue;
            if (!isElementEffectivelyVisible(el)) continue;
            const tAttr = el.getAttribute('title');
            if (tAttr) pushCandidate(tAttr, 35);
            const aAttr = el.getAttribute('aria-label');
            if (aAttr) pushCandidate(aAttr, 25);
            if (el.childElementCount === 0) {
              pushCandidate(el.textContent, 20);
            }
          }
        }

        results.sort((a, b) => b.score - a.score);
        return results;
      }

      function detectActiveFileDescriptor(host) {
        if (!host) return null;
        // 再次兜底拦截媒体/非代码宿主
        if (hasNativeNonCodeMediaSurface(host)) return null;

        // 查找包含右侧面板 header 的最近外层容器（不跨越到主聊天区）
        let panelScope = host;
        const parent = host.parentElement;
        if (parent && !parent.querySelector('[data-main-content-body]') && !parent.querySelector('[data-testid="conversation-view"]')) {
          panelScope = parent;
        }

        // 铁律 1：若当前激活 Tab 已明确标注为非可预览文件（如 .mp4 / .png / .ts / .pdf），立即中止，绝不降级抓取其他隐藏标签
        const activeTabLabel = readExplicitActiveTabLabel(panelScope);
        if (activeTabLabel && !PREVIEW_EXT_RE.test(activeTabLabel)) {
          return null;
        }

        // 铁律 2：右侧必须存在真实可见的代码/文本查看器表面（仅在宿主把 HTML/SVG/MD 当源码打开时才接管渲染）
        if (!hasCodeViewerSurface(host)) {
          return null;
        }

        const candidates = extractFileCandidatesFromScope(panelScope);
        if (candidates.length === 0) return null;

        const best = candidates[0];
        // 如果是 Markdown 且右侧已经被 Antigravity 原生渲染成富文本（非代码视图），不重复接管
        if (best.kind === 'markdown' && hasNativeRenderedMarkdown(host)) {
          return null;
        }

        const isAbs = /^(?:\/|~\/|[A-Za-z]:\\)/.test(best.token);
        let filePath = isAbs ? best.token : '';
        let relativePath = isAbs ? '' : best.token;

        // 结合最近 12 秒内在对话流点击的文件链接补全完整磁盘路径
        if (!filePath && recentClickHint && Date.now() - recentClickHint.ts < 12000) {
          if (recentClickHint.fileName.toLowerCase() === best.fileName.toLowerCase()) {
            if (recentClickHint.filePath) filePath = recentClickHint.filePath;
            if (!relativePath && recentClickHint.relativePath) relativePath = recentClickHint.relativePath;
          }
        }

        // 检查同批次候选里是否有带完整路径的项（例如 title 属性是绝对路径，文本是文件名）
        if (!filePath) {
          const absMatch = candidates.find(
            (c) =>
              c.fileName.toLowerCase() === best.fileName.toLowerCase() &&
              /^(?:\/|~\/|[A-Za-z]:\\)/.test(c.token)
          );
          if (absMatch) filePath = absMatch.token;
        }

        const projectName = resolveCurrentProjectName();
        const key = `${best.kind}::${filePath || relativePath || best.fileName}::${projectName}`;
        return {
          key,
          kind: best.kind,
          fileName: best.fileName,
          filePath,
          relativePath,
          projectName
        };
      }

      function extractInlineCodeFallback(host) {
        if (!host) return '';
        const fvLines = host.querySelectorAll('.file-viewer-root .code-line');
        if (fvLines.length > 0) {
          const lines = [];
          for (let i = 0; i < fvLines.length; i++) {
            const clone = fvLines[i].cloneNode(true);
            // 剔除行号节点
            clone.querySelectorAll('[class*="line-num"], [class*="gutter"], [data-line-number]').forEach((n) => n.remove());
            lines.push(clone.textContent || '');
          }
          return lines.join('\n');
        }
        const monacoLines = host.querySelectorAll('.monaco-editor .view-line');
        if (monacoLines.length > 0) {
          const lines = [];
          for (let i = 0; i < monacoLines.length; i++) {
            lines.push(monacoLines[i].textContent || '');
          }
          return lines.join('\n').replace(/\u00a0/g, ' ');
        }
        const pre = host.querySelector('pre code, pre');
        if (pre) return pre.textContent || '';
        return '';
      }

      /* --------------------------------------------------------------------
       * 轻量高质量 Markdown -> HTML 渲染器
       * - 支持 GFM 表格、任务列表、代码块、引用
       * - 支持 GitHub README 常见的安全内嵌 HTML（table / details / img / p / div / kbd 等）
       * - 严格白名单净化，拦截 script/iframe/on* 事件属性与 javascript: 协议防 XSS
       * -------------------------------------------------------------------- */
      const SAFE_HTML_TAGS = new Set([
        'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
        'div', 'p', 'span', 'br', 'hr', 'center', 'figure', 'figcaption', 'picture',
        'strong', 'b', 'em', 'i', 'del', 's', 'u', 'code', 'pre', 'kbd', 'sup', 'sub', 'mark',
        'img', 'a', 'details', 'summary', 'blockquote',
        'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'
      ]);
      const VOID_HTML_TAGS = new Set(['br', 'hr', 'img']);
      const SAFE_HTML_ATTRS = new Set([
        'align', 'valign', 'width', 'height', 'colspan', 'rowspan',
        'alt', 'title', 'src', 'href', 'open', 'start', 'type'
      ]);
      const BLOCK_HTML_OPEN_RE = /^\s*<(table|div|details|p|h[1-6]|center|figure|blockquote|ul|ol|picture|hr)\b[^>]*>/i;

      function sanitizeUrl(url) {
        const raw = String(url || '').trim();
        if (!raw) return '';
        if (/^(?:https?:|mailto:|data:image\/|#)/i.test(raw)) return raw;
        return '';
      }

      function resolveImageSrc(rawSrc, localImages) {
        const src = String(rawSrc || '').trim();
        if (!src) return '';
        if (localImages) {
          if (localImages[src]) return localImages[src];
          const noDot = src.replace(/^\.\//, '');
          if (localImages[noDot]) return localImages[noDot];
          if (localImages['./' + noDot]) return localImages['./' + noDot];
        }
        return sanitizeUrl(src);
      }

      function sanitizeSafeHtmlFragment(rawHtml, localImages) {
        // 先剥离危险成对标签及其内部内容
        let clean = String(rawHtml || '')
          .replace(/<!--[\s\S]*?-->/g, '')
          .replace(/<\s*(script|style|iframe|object|embed|noscript|template|svg)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');

        // 逐个净化标签
        return clean.replace(/<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*?)(\/?)\s*>/g, (_, slash, rawTag, rawAttrs, selfClose) => {
          const tag = rawTag.toLowerCase();
          if (!SAFE_HTML_TAGS.has(tag)) return '';
          if (slash) return VOID_HTML_TAGS.has(tag) ? '' : `</${tag}>`;

          const keptAttrs = [];
          const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
          let am;
          while ((am = attrRe.exec(rawAttrs || '')) !== null) {
            const attrName = am[1].toLowerCase();
            if (attrName.startsWith('on') || !SAFE_HTML_ATTRS.has(attrName)) continue;
            const rawVal = am[2] ?? am[3] ?? am[4] ?? '';

            if (attrName === 'src') {
              const resolved = resolveImageSrc(rawVal, localImages);
              if (!resolved) continue;
              keptAttrs.push(`src="${escHtml(resolved)}"`);
            } else if (attrName === 'href') {
              const safeHref = sanitizeUrl(rawVal);
              if (!safeHref) continue;
              keptAttrs.push(`href="${escHtml(safeHref)}"`);
              if (/^https?:/i.test(safeHref)) {
                keptAttrs.push('target="_blank"', 'rel="noopener noreferrer"');
              }
            } else if (attrName === 'open') {
              keptAttrs.push('open');
            } else {
              keptAttrs.push(`${attrName}="${escHtml(rawVal)}"`);
            }
          }

          if (tag === 'img') {
            keptAttrs.push('loading="lazy"');
          }
          const attrStr = keptAttrs.length > 0 ? ' ' + keptAttrs.join(' ') : '';
          return VOID_HTML_TAGS.has(tag) || selfClose ? `<${tag}${attrStr} />` : `<${tag}${attrStr}>`;
        });
      }

      function renderInlineMarkdown(text, localImages) {
        const tokens = [];
        const stash = (html) => {
          const idx = tokens.length;
          tokens.push(html);
          return `\u0000TOK${idx}\u0000`;
        };

        // 1. 保护行内代码
        let s = String(text || '').replace(/`([^`]+)`/g, (_, code) => stash(`<code>${escHtml(code)}</code>`));

        // 2. 保护安全行内 HTML 标签（如 <br/>, <strong>, <code>, <kbd>, <img ...>, <a ...>）
        s = s.replace(/<\s*\/?\s*[a-zA-Z][a-zA-Z0-9-]*\b[^>]*>/g, (tagMatch) => {
          const sanitized = sanitizeSafeHtmlFragment(tagMatch, localImages);
          return sanitized ? stash(sanitized) : '';
        });

        s = escHtml(s);

        // 图片 ![alt](src)
        s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, alt, src, title) => {
          const decodedSrc = src.replace(/&amp;/g, '&');
          const resolved = resolveImageSrc(decodedSrc, localImages);
          if (!resolved) return `<span>[图片: ${alt || escHtml(decodedSrc)}]</span>`;
          const titleAttr = title ? ` title="${title}"` : '';
          return `<img src="${escHtml(resolved)}" alt="${alt}"${titleAttr} loading="lazy" />`;
        });

        // 链接 [label](href)
        s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
          const safe = sanitizeUrl(href.replace(/&amp;/g, '&'));
          if (!safe) return label;
          return `<a href="${escHtml(safe)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
        });

        // 粗斜体 / 粗体 / 斜体 / 删除线
        s = s.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
        s = s.replace(/\*\*([^*]+)\*\*\*/g, '<strong>$1</strong>*');
        s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
        s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
        s = s.replace(/(^|[^\*])\*([^*\n]+)\*/g, '$1<em>$2</em>');

        // 还原保护的 token
        s = s.replace(/\u0000TOK(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] || '');
        return s;
      }

      function renderMarkdownToHtml(mdText, localImages = {}) {
        const lines = String(mdText || '').replace(/\r\n?/g, '\n').split('\n');
        const html = [];
        let i = 0;

        const isTableSep = (line) => /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
        const splitTableRow = (line) =>
          line
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim());

        while (i < lines.length) {
          const line = lines[i];

          // 空行
          if (!line.trim()) {
            i += 1;
            continue;
          }

          // Fenced 代码块
          const fenceMatch = line.match(/^\s*(`{3,}|~{3,})\s*([A-Za-z0-9_+#.-]*)\s*$/);
          if (fenceMatch) {
            const fence = fenceMatch[1];
            const lang = fenceMatch[2] || '';
            const codeLines = [];
            i += 1;
            while (i < lines.length && !new RegExp(`^\\s*${fence[0]}{${fence.length},}\\s*$`).test(lines[i])) {
              codeLines.push(lines[i]);
              i += 1;
            }
            if (i < lines.length) i += 1;
            const langBadge = lang ? `<div class="isdou-fp-md-code-lang">${escHtml(lang)}</div>` : '';
            html.push(
              `<div class="isdou-fp-md-codewrap">${langBadge}<pre><code>${escHtml(codeLines.join('\n'))}</code></pre></div>`
            );
            continue;
          }

          // 块级安全 HTML（如 <table>、<div>、<details>、<p align="center">、<h1 align="center"> 等）
          const blockHtmlMatch = line.match(BLOCK_HTML_OPEN_RE);
          if (blockHtmlMatch) {
            const tagName = blockHtmlMatch[1].toLowerCase();
            if (tagName === 'hr') {
              html.push('<hr />');
              i += 1;
              continue;
            }
            const openTagRe = new RegExp(`<${tagName}\\b[^>]*>`, 'gi');
            const closeTagRe = new RegExp(`</${tagName}\\s*>`, 'gi');
            const blockLines = [];
            let depth = 0;
            while (i < lines.length) {
              const cur = lines[i];
              blockLines.push(cur);
              const opens = (cur.match(openTagRe) || []).length;
              const closes = (cur.match(closeTagRe) || []).length;
              depth += opens - closes;
              i += 1;
              if (depth <= 0) break;
            }
            const rawBlock = blockLines.join('\n');
            if (tagName === 'details') {
              const detailsInner = rawBlock
                .replace(/^\s*<details\b[^>]*>/i, '')
                .replace(/<\/details>\s*$/i, '');
              const sumMatch = detailsInner.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
              const summaryHtml = sumMatch ? `<summary>${sanitizeSafeHtmlFragment(sumMatch[1], localImages)}</summary>` : '';
              const bodyMd = sumMatch ? detailsInner.replace(sumMatch[0], '') : detailsInner;
              const isOpen = /\bopen\b/i.test(blockLines[0]) ? ' open' : '';
              html.push(`<details${isOpen}>${summaryHtml}<div class="isdou-fp-md-details-body">${renderMarkdownToHtml(bodyMd, localImages)}</div></details>`);
            } else {
              html.push(sanitizeSafeHtmlFragment(rawBlock, localImages));
            }
            continue;
          }

          // 标题
          const hMatch = line.match(/^(#{1,6})\s+(.*)$/);
          if (hMatch) {
            const level = hMatch[1].length;
            html.push(`<h${level}>${renderInlineMarkdown(hMatch[2].trim(), localImages)}</h${level}>`);
            i += 1;
            continue;
          }

          // 分隔线
          if (/^\s*(?:[-*_]\s*){3,}$/.test(line)) {
            html.push('<hr />');
            i += 1;
            continue;
          }

          // GFM 表格
          if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
            const headers = splitTableRow(line);
            i += 2;
            const rows = [];
            while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
              rows.push(splitTableRow(lines[i]));
              i += 1;
            }
            const thead = `<thead><tr>${headers
              .map((h) => `<th>${renderInlineMarkdown(h, localImages)}</th>`)
              .join('')}</tr></thead>`;
            const tbody = `<tbody>${rows
              .map(
                (r) =>
                  `<tr>${headers
                    .map((_, colIdx) => `<td>${renderInlineMarkdown(r[colIdx] || '', localImages)}</td>`)
                    .join('')}</tr>`
              )
              .join('')}</tbody>`;
            html.push(`<div class="isdou-fp-md-table-wrap"><table>${thead}${tbody}</table></div>`);
            continue;
          }

          // 引用块
          if (/^\s*>\s?/.test(line)) {
            const quoteLines = [];
            while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
              quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
              i += 1;
            }
            html.push(`<blockquote>${renderMarkdownToHtml(quoteLines.join('\n'), localImages)}</blockquote>`);
            continue;
          }

          // 无序 / 任务列表
          if (/^\s*[-*+]\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
              const rawItem = lines[i].replace(/^\s*[-*+]\s+/, '');
              const taskMatch = rawItem.match(/^\[([ xX])\]\s+(.*)$/);
              if (taskMatch) {
                const checked = taskMatch[1].toLowerCase() === 'x';
                items.push(
                  `<li class="isdou-fp-md-task"><input type="checkbox" disabled${checked ? ' checked' : ''} /><span>${renderInlineMarkdown(taskMatch[2], localImages)}</span></li>`
                );
              } else {
                items.push(`<li>${renderInlineMarkdown(rawItem, localImages)}</li>`);
              }
              i += 1;
            }
            html.push(`<ul>${items.join('')}</ul>`);
            continue;
          }

          // 有序列表
          if (/^\s*\d+\.\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
              const rawItem = lines[i].replace(/^\s*\d+\.\s+/, '');
              items.push(`<li>${renderInlineMarkdown(rawItem, localImages)}</li>`);
              i += 1;
            }
            html.push(`<ol>${items.join('')}</ol>`);
            continue;
          }

          // 普通段落
          const paraLines = [];
          while (
            i < lines.length &&
            lines[i].trim() &&
            !/^\s*(`{3,}|~{3,})/.test(lines[i]) &&
            !BLOCK_HTML_OPEN_RE.test(lines[i]) &&
            !/^#{1,6}\s+/.test(lines[i]) &&
            !/^\s*>\s?/.test(lines[i]) &&
            !/^\s*[-*+]\s+/.test(lines[i]) &&
            !/^\s*\d+\.\s+/.test(lines[i]) &&
            !/^\s*(?:[-*_]\s*){3,}$/.test(lines[i])
          ) {
            paraLines.push(lines[i]);
            i += 1;
          }
          html.push(`<p>${renderInlineMarkdown(paraLines.join('\n'), localImages).replace(/\n/g, '<br />')}</p>`);
        }

        return html.join('\n');
      }

      function getCurrentMode() {
        if (!activeFileKey) return 'preview';
        return modeByFileKey.get(activeFileKey) || 'preview';
      }

      function setCurrentMode(nextMode) {
        if (!activeFileKey) return;
        modeByFileKey.set(activeFileKey, nextMode === 'source' ? 'source' : 'preview');
        renderOverlay();
      }

      function unmountOverlay() {
        const existing = document.getElementById(OVERLAY_ID);
        if (existing) existing.remove();
        if (activeHost) {
          activeHost.removeAttribute(HOST_ATTR);
          activeHost.removeAttribute(HOST_MODE_ATTR);
        }
        activeHost = null;
        activeFileKey = '';
        activeDescriptor = null;
        activeData = null;
        activeError = '';
        activeErrorMeta = null;
        activeLoading = false;
      }

      function ensureOverlayAttached(host) {
        if (activeHost && activeHost !== host) {
          activeHost.removeAttribute(HOST_ATTR);
          activeHost.removeAttribute(HOST_MODE_ATTR);
          const oldOverlay = document.getElementById(OVERLAY_ID);
          if (oldOverlay) oldOverlay.remove();
        }
        activeHost = host;
        activeHost.setAttribute(HOST_ATTR, '1');

        let overlay = document.getElementById(OVERLAY_ID);
        if (!overlay || overlay.parentElement !== host) {
          if (overlay) overlay.remove();
          overlay = document.createElement('div');
          overlay.id = OVERLAY_ID;
          overlay.innerHTML = `<div id="${BAR_ID}"></div><div id="${STAGE_ID}"></div>`;
          host.appendChild(overlay);
          bindOverlayEvents(overlay);
        }
        return overlay;
      }

      function bindOverlayEvents(overlay) {
        overlay.addEventListener('click', (e) => {
          const btn = e.target?.closest?.('[data-fp-act]');
          if (!btn) return;
          e.preventDefault();
          e.stopPropagation();
          const act = btn.getAttribute('data-fp-act');
          if (act === 'mode-preview') {
            setCurrentMode('preview');
            if (!activeData && activeDescriptor) void loadActiveFile(true);
          } else if (act === 'mode-source') {
            setCurrentMode('source');
          } else if (act === 'refresh') {
            void loadActiveFile(true);
          } else if (act === 'force-render') {
            void loadActiveFile(true, { forceLarge: true });
          } else if (act === 'vp-desktop') {
            viewportMode = 'desktop';
            renderOverlay();
          } else if (act === 'vp-mobile') {
            viewportMode = 'mobile';
            renderOverlay();
          } else if (act === 'svg-bg') {
            svgBgMode = svgBgMode === 'checker' ? 'light' : svgBgMode === 'light' ? 'dark' : 'checker';
            renderOverlay();
          } else if (act === 'svg-zoom-in') {
            svgZoom = Math.min(400, svgZoom + 25);
            renderOverlay();
          } else if (act === 'svg-zoom-out') {
            svgZoom = Math.max(50, svgZoom - 25);
            renderOverlay();
          } else if (act === 'svg-zoom-reset') {
            svgZoom = 100;
            renderOverlay();
          } else if (act === 'open-external') {
            if (activeDescriptor) {
              void callFilePreview({
                action: 'openExternal',
                filePath: activeData?.path || activeErrorMeta?.path || activeDescriptor.filePath,
                relativePath: activeDescriptor.relativePath,
                fileName: activeDescriptor.fileName,
                projectName: activeDescriptor.projectName
              });
            }
          }
        });
      }

      function renderOverlay() {
        if (!activeHost || !activeDescriptor) return;
        const overlay = ensureOverlayAttached(activeHost);
        const mode = getCurrentMode();
        const kind = activeDescriptor.kind;
        const kindLabel = kind === 'html' ? 'HTML' : kind === 'svg' ? 'SVG' : 'MD';

        activeHost.setAttribute(HOST_MODE_ATTR, mode);
        overlay.setAttribute('data-mode', mode);
        overlay.setAttribute('data-kind', kind);

        const bar = overlay.querySelector(`#${BAR_ID}`);
        const stage = overlay.querySelector(`#${STAGE_ID}`);
        if (!bar || !stage) return;

        const fileTitle = activeData?.path || activeDescriptor.filePath || activeDescriptor.relativePath || activeDescriptor.fileName;
        const displayName = activeData?.fileName || activeDescriptor.fileName;

        let extraTools = '';
        if (mode === 'preview' && kind === 'html') {
          extraTools +=
            `<div class="isdou-fp-tool-seg">` +
            `<button type="button" class="isdou-fp-icon-btn${viewportMode === 'desktop' ? ' is-active' : ''}" data-fp-act="vp-desktop" title="桌面视口">${ICONS.desktop}</button>` +
            `<button type="button" class="isdou-fp-icon-btn${viewportMode === 'mobile' ? ' is-active' : ''}" data-fp-act="vp-mobile" title="手机视口 (390px)">${ICONS.mobile}</button>` +
            `</div>`;
        } else if (mode === 'preview' && kind === 'svg') {
          extraTools +=
            `<button type="button" class="isdou-fp-icon-btn" data-fp-act="svg-bg" title="切换背景底纹">${ICONS.grid}</button>` +
            `<div class="isdou-fp-tool-seg">` +
            `<button type="button" class="isdou-fp-icon-btn" data-fp-act="svg-zoom-out" title="缩小">${ICONS.zoomOut}</button>` +
            `<button type="button" class="isdou-fp-zoom-val" data-fp-act="svg-zoom-reset" title="重置缩放">${svgZoom}%</button>` +
            `<button type="button" class="isdou-fp-icon-btn" data-fp-act="svg-zoom-in" title="放大">${ICONS.zoomIn}</button>` +
            `</div>`;
        }

        const externalBtn =
          activeData?.path || activeErrorMeta?.path || activeDescriptor.filePath
            ? `<button type="button" class="isdou-fp-icon-btn" data-fp-act="open-external" title="在系统默认应用中打开">${ICONS.external}</button>`
            : '';

        bar.innerHTML =
          `<div class="isdou-fp-bar-left" title="${escHtml(fileTitle)}">` +
          `<span class="isdou-fp-badge is-kind-${kind}">${kindLabel}</span>` +
          `<span class="isdou-fp-filename">${escHtml(displayName)}</span>` +
          `</div>` +
          `<div class="isdou-fp-seg" role="tablist" aria-label="视图切换">` +
          `<button type="button" role="tab" aria-selected="${mode === 'preview'}" class="isdou-fp-seg-btn${mode === 'preview' ? ' is-active' : ''}" data-fp-act="mode-preview">预览</button>` +
          `<button type="button" role="tab" aria-selected="${mode === 'source'}" class="isdou-fp-seg-btn${mode === 'source' ? ' is-active' : ''}" data-fp-act="mode-source">源码</button>` +
          `</div>` +
          `<div class="isdou-fp-bar-right">` +
          `${extraTools}` +
          `<button type="button" class="isdou-fp-icon-btn${activeLoading ? ' is-spinning' : ''}" data-fp-act="refresh" title="重新加载预览">${ICONS.refresh}</button>` +
          `${externalBtn}` +
          `</div>`;

        if (mode === 'source') {
          stage.hidden = true;
          return;
        }
        stage.hidden = false;

        if (activeLoading && !activeData) {
          stage.innerHTML = `<div class="isdou-fp-state">正在渲染预览…</div>`;
          return;
        }

        if (activeError && !activeData) {
          const forceBtn = activeErrorMeta?.tooLarge
            ? `<button type="button" class="isdou-fp-state-btn is-primary" data-fp-act="force-render">仍然渲染</button>`
            : '';
          const openExtBtn = activeErrorMeta?.path
            ? `<button type="button" class="isdou-fp-state-btn" data-fp-act="open-external">浏览器打开</button>`
            : '';
          stage.innerHTML =
            `<div class="isdou-fp-state is-error">` +
            `<div class="isdou-fp-state-msg">${escHtml(activeError)}</div>` +
            `<div class="isdou-fp-state-actions">${forceBtn}${openExtBtn}<button type="button" class="isdou-fp-state-btn" data-fp-act="mode-source">切换到源码</button></div>` +
            `</div>`;
          return;
        }

        if (!activeData) {
          stage.innerHTML = `<div class="isdou-fp-state">等待读取文件内容…</div>`;
          return;
        }

        if (kind === 'html') {
          const htmlPayload = activeData.renderedHtml || activeData.content || '';
          const renderSig = `html:${activeData.mtimeMs || 0}:${htmlPayload.length}:${viewportMode}`;
          if (stage.getAttribute('data-fp-sig') === renderSig && stage.querySelector('iframe.isdou-fp-iframe')) {
            return;
          }
          stage.setAttribute('data-fp-sig', renderSig);
          stage.innerHTML =
            `<div class="isdou-fp-html-wrap is-vp-${viewportMode}">` +
            `<iframe class="isdou-fp-iframe" sandbox="allow-scripts allow-forms allow-popups allow-modals" referrerpolicy="no-referrer"></iframe>` +
            `</div>`;
          const iframe = stage.querySelector('iframe.isdou-fp-iframe');
          if (iframe) {
            iframe.srcdoc = htmlPayload;
          }
          return;
        }

        if (kind === 'svg') {
          const svgText = activeData.content || '';
          const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
          stage.setAttribute('data-fp-sig', `svg:${activeData.mtimeMs || 0}:${svgBgMode}:${svgZoom}`);
          stage.innerHTML =
            `<div class="isdou-fp-svg-wrap is-bg-${svgBgMode}">` +
            `<div class="isdou-fp-svg-canvas" style="transform:scale(${(svgZoom / 100).toFixed(2)})">` +
            `<img class="isdou-fp-svg-img" src="${escHtml(svgDataUrl)}" alt="${escHtml(displayName)}" />` +
            `</div>` +
            `</div>`;
          return;
        }

        if (kind === 'markdown') {
          const mdHtml = renderMarkdownToHtml(activeData.content || '', activeData.localImages || {});
          const renderSig = `md:${activeData.mtimeMs || 0}:${(activeData.content || '').length}`;
          if (stage.getAttribute('data-fp-sig') === renderSig && stage.querySelector('.isdou-fp-md-article')) {
            return;
          }
          stage.setAttribute('data-fp-sig', renderSig);
          stage.innerHTML =
            `<div class="isdou-fp-md-scroll"><article class="isdou-fp-md-article">${mdHtml}</article></div>`;
        }
      }

      async function loadActiveFile(force = false, opts = {}) {
        if (!activeDescriptor || disposed) return;
        const desc = activeDescriptor;
        const token = ++loadToken;
        activeLoading = true;
        activeError = '';
        activeErrorMeta = null;
        if (force || !activeData) renderOverlay();

        const res = await callFilePreview({
          action: 'read',
          filePath: desc.filePath,
          relativePath: desc.relativePath,
          fileName: desc.fileName,
          projectName: desc.projectName,
          force: Boolean(opts.forceLarge)
        });

        if (disposed || token !== loadToken || !activeDescriptor || activeDescriptor.key !== desc.key) return;
        activeLoading = false;

        if (res && res.ok) {
          activeData = res;
          activeError = '';
          activeErrorMeta = null;
          renderOverlay();
          return;
        }

        // 文件确实存在但超限时，不走 DOM 截断降级，直接给用户提供「仍然渲染 / 浏览器打开 / 切源码」
        if (res && res.tooLarge) {
          activeData = null;
          activeError = res.error || '文件体积过大，已跳过自动渲染';
          activeErrorMeta = { tooLarge: true, path: res.path || desc.filePath || '' };
          renderOverlay();
          return;
        }

        // Daemon 无法定位本地文件时，优雅降级到从右侧 DOM 源码区域提取内容直接渲染
        const fallbackCode = extractInlineCodeFallback(activeHost);
        if (fallbackCode && fallbackCode.trim()) {
          activeData = {
            ok: true,
            kind: desc.kind,
            path: desc.filePath || '',
            fileName: desc.fileName,
            mtimeMs: Date.now(),
            size: fallbackCode.length,
            content: fallbackCode,
            renderedHtml: desc.kind === 'html' ? fallbackCode : undefined,
            localImages: {},
            fromDomFallback: true
          };
          activeError = '';
          activeErrorMeta = null;
          renderOverlay();
          return;
        }

        activeData = null;
        activeError = res?.error || '暂无法读取该文件进行渲染';
        activeErrorMeta = res?.path ? { path: res.path } : null;
        renderOverlay();
      }

      async function pollFileChange() {
        if (disposed || document.hidden) return;
        if (!activeHost || !activeDescriptor || !activeData || !activeData.path) return;
        if (getCurrentMode() !== 'preview') return;
        if (activeLoading) return;

        const desc = activeDescriptor;
        const res = await callFilePreview({
          action: 'stat',
          filePath: activeData.path
        });
        if (disposed || !activeDescriptor || activeDescriptor.key !== desc.key) return;
        if (res && res.ok && res.exists) {
          if (res.mtimeMs !== activeData.mtimeMs || res.size !== activeData.size) {
            void loadActiveFile(false);
          }
        }
      }

      function scanRightPane() {
        if (disposed) return;
        const host = findRightFileHost();
        if (!host) {
          if (activeHost) unmountOverlay();
          return;
        }
        const desc = detectActiveFileDescriptor(host);
        if (!desc) {
          if (activeHost) unmountOverlay();
          return;
        }
        const changed = !activeDescriptor || activeDescriptor.key !== desc.key || activeHost !== host;
        if (changed) {
          activeDescriptor = desc;
          activeFileKey = desc.key;
          activeData = null;
          activeError = '';
          ensureOverlayAttached(host);
          renderOverlay();
          void loadActiveFile(true);
        } else {
          // 确保 overlay 仍然挂载在正确宿主中
          ensureOverlayAttached(host);
        }
      }

      function scheduleScan(delay = 80) {
        if (disposed) return;
        if (scanTimer) clearTimeout(scanTimer);
        scanTimer = setTimeout(() => {
          scanTimer = 0;
          scanRightPane();
        }, delay);
      }

      document.addEventListener('click', onDocumentClickCapture, true);

      domObs = new MutationObserver((mutations) => {
        if (disposed) return;
        for (let i = 0; i < mutations.length; i++) {
          const target = mutations[i].target;
          if (target && target.closest && target.closest(`#${OVERLAY_ID}`)) continue;
          scheduleScan(90);
          return;
        }
      });

      if (document.body) {
        domObs.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['aria-selected', 'data-state', 'title']
        });
      }

      pollTimer = setInterval(() => {
        void pollFileChange();
      }, 2200);

      scheduleScan(180);

      // 暴露调试与单测 API
      window.__ag_file_preview_api = {
        scan: scanRightPane,
        refresh: () => loadActiveFile(true),
        setMode: setCurrentMode,
        getState: () => ({
          activeFileKey,
          descriptor: activeDescriptor,
          mode: getCurrentMode(),
          hasData: Boolean(activeData),
          viewportMode,
          svgBgMode,
          svgZoom
        }),
        renderMarkdownToHtml
      };

      window.__ag_cleanup_fns.push(() => {
        disposed = true;
        if (scanTimer) clearTimeout(scanTimer);
        if (pollTimer) clearInterval(pollTimer);
        if (domObs) {
          try {
            domObs.disconnect();
          } catch {}
        }
        document.removeEventListener('click', onDocumentClickCapture, true);
        unmountOverlay();
        pendingRpc.clear();
        delete window.__ag_on_file_preview;
        delete window.__ag_file_preview_api;
      });
    })();
  }
