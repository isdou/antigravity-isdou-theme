/**
 * Part 57: 项目级 UI 资产库与对话产出收藏引擎
 *
 * - 入口：左侧边栏独立导航行「UI 资产库」、输入框 + 旁图标、全局快捷键 ⌥⇧A
 * - 项目视角：自动识别当前 Antigravity 项目，支持「当前项目 / 跨项目共用 / 全部项目」切换
 * - 多类型资产：兼容 DSH 静态参考图，并支持一键收藏对话中的图片、SVG、HTML 原型、Markdown 文档与代码片段
 * - 对话引用：输入 @@关键词（或 @图）键盘选图/插代码；单 @关键词 匹配时浮现 ⌥1~5 快速建议条
 */
  function parseAssetMentionToken(beforeText) {
    if (typeof beforeText !== 'string' || !beforeText) return null;
    const dblMatch = beforeText.match(/(?:^|[\s\u00A0])(@@([^\s\u00A0]*))$/);
    if (dblMatch) {
      return { mode: 'exclusive', triggerText: dblMatch[1], query: dblMatch[2] || '' };
    }
    const imgMatch = beforeText.match(/(?:^|[\s\u00A0])(@图(?:\s+([^\s\u00A0]*))?)$/);
    if (imgMatch) {
      return { mode: 'exclusive', triggerText: imgMatch[1], query: imgMatch[2] || '' };
    }
    const quotedMatch = beforeText.match(/(?:^|[\s\u00A0])(@"([^"\n]{1,40}))$/);
    if (quotedMatch) {
      return { mode: 'passive', triggerText: quotedMatch[1], query: quotedMatch[2] };
    }
    const singleMatch = beforeText.match(/(?:^|[\s\u00A0])(@([^\s@"\n]{1,36}))$/);
    if (singleMatch) {
      return { mode: 'passive', triggerText: singleMatch[1], query: singleMatch[2] };
    }
    return null;
  }

  function formatAssetBytes(value) {
    const n = Number(value) || 0;
    return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
  }

  function ensureAssetFilename(name, mimeType) {
    const base = String(name || 'reference').trim() || 'reference';
    if (/\.(png|jpe?g|webp|gif)$/i.test(base)) return base;
    const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' })[mimeType] || 'png';
    return `${base}.${ext}`;
  }

  function classifyDeliverableText(rawText, langHint = '', preferredName = '') {
    const content = String(rawText || '').trim();
    const lang = String(langHint || '').trim().toLowerCase().replace(/^language-/, '');
    let kind = 'code';
    if (lang === 'svg' || (/^\s*<svg[\s>]/i.test(content) && /<\/svg>\s*$/i.test(content))) {
      kind = 'svg';
    } else if (lang === 'html' || lang === 'htm' || /^\s*(<!doctype\s+html|<html[\s>])/i.test(content)) {
      kind = 'html';
    } else if (lang === 'md' || lang === 'markdown') {
      kind = 'markdown';
    } else if (/^#{1,3}\s+\S+/m.test(content) && !/[{};]/.test(content.slice(0, 120))) {
      kind = 'markdown';
    }

    const cleanName = String(preferredName || '')
      .replace(/[\\/:*?"<>|\r\n]+/g, ' ')
      .trim()
      .slice(0, 48);

    const extMap = { svg: 'svg', html: 'html', markdown: 'md', code: lang && /^[a-z0-9]{1,10}$/.test(lang) ? lang : 'txt' };
    let name = cleanName;
    if (!name) {
      const heading = content.match(/^#{1,3}\s+(.{2,40})/m)?.[1]?.trim();
      const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
      name = heading ? heading.replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 40) : `${kind}-${stamp}`;
    }
    if (!name.includes('.')) {
      name = `${name}.${extMap[kind] || 'txt'}`;
    }
    return { kind, language: lang || kind, name, content };
  }

  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.assetLibrary !== false) {
    (() => {
      const BACKDROP_ID = 'isdou-assetlib-backdrop';
      const MODAL_ID = 'isdou-assetlib-modal';
      const LIGHTBOX_ID = 'isdou-assetlib-lightbox';
      const MENTION_ID = 'isdou-assetlib-mention';
      const STRIP_ID = 'isdou-assetlib-strip';
      const SIDEBAR_ROW_ID = 'isdou-assetlib-sidebar-row';
      const COMPOSER_BTN_ID = 'isdou-assetlib-composer-btn';
      const IMG_HOVER_ID = 'isdou-assetlib-img-hover-btn';
      const PRE_HOVER_ID = 'isdou-assetlib-pre-hover-btn';
      const TURN_BTN_CLS = 'isdou-save-turn-btn';
      const SHORTCUT_LABEL = boot.platform === 'darwin' ? '⌥⇧A' : 'Alt+Shift+A';
      const MAX_BYTES = 20 * 1024 * 1024;
      const PAGE_SIZE = 60;
      const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

      const LIBRARY_SVG =
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"></rect>' +
        '<rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"></rect>' +
        '<rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"></rect>' +
        '<rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"></rect>' +
        '</svg>';

      const ICONS = {
        search: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
        upload: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>',
        close: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
        plus: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
        expand: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
        back: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5m6-6-6 6 6 6"/></svg>',
        refresh: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>',
        bookmark: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>',
        trash: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>',
        check: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
        restore: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>'
      };

      let disposed = false;
      let isOpen = false;
      let loading = false;
      let loadingMore = false;
      let busy = false;
      let sharedWithDsh = false;
      let search = '';
      let searchTimer = 0;
      let scopeMode = 'auto'; // 'auto' | 'project' | 'global' | 'all'
      let kindFilter = 'all'; // 'all' | 'image' | 'deliverable'
      let collectionId = '';
      let selectedId = null;
      let selectedDetailText = '';
      let detailViewMode = 'preview'; // 'preview' | 'source'
      let assets = [];
      let collections = [];
      let counts =
        window.__ag_al_last_counts && typeof window.__ag_al_last_counts === 'object'
          ? Object.assign({ totalAll: 0, totalProject: 0, totalGlobal: 0 }, window.__ag_al_last_counts)
          : { totalAll: 0, totalProject: 0, totalGlobal: 0 };
      let total = 0;
      let createGroupOpen = false;
      let removeGroup = null;
      let deleteConfirm = false;
      let cardDeleteConfirmId = null;
      let cardDeleteConfirmTimer = 0;
      let batchMode = false;
      let batchSelectedIds = new Set();
      let batchDeleteConfirm = false;
      let trashViewOpen = false;
      let trashLoading = false;
      let trashItems = [];
      let trashTotalBytes = 0;
      let emptyTrashConfirm = false;
      let progress = null;
      let dragDepth = 0;
      let dragging = false;
      let lightboxAsset = null;
      let activeMention = null;
      let mentionTimer = 0;
      let mentionReqToken = 0;
      let composerObs = null;
      let composerSyncTimer = 0;
      let hoverImgTarget = null;
      let overrideProject = null;
      let overBoard = false;
      let hoverPreTarget = null;
      let hoverHideTimer = 0;
      let cachedStoreRef = null;
      let cachedPmsRef = null;
      let reqSeq = 1;

      const pendingReqs = new Map();
      const thumbCache = new Map();
      const thumbPromises = new Map();
      let thumbObserver = null;

      window.__ag_on_asset_response = (reqId, payload) => {
        const cb = pendingReqs.get(String(reqId));
        if (!cb) return;
        pendingReqs.delete(String(reqId));
        cb(payload);
      };

      function callAsset(payload = {}) {
        return new Promise((resolve) => {
          if (typeof window.__agAssetRequest !== 'function') {
            resolve({ ok: false, error: '资产库守护进程未连接' });
            return;
          }
          const reqId = 'al_' + Date.now() + '_' + reqSeq++;
          const timer = setTimeout(() => {
            if (pendingReqs.has(reqId)) {
              pendingReqs.delete(reqId);
              resolve({ ok: false, error: '请求超时' });
            }
          }, 30000);
          pendingReqs.set(reqId, (res) => {
            clearTimeout(timer);
            resolve(res || { ok: false, error: '空响应' });
          });
          try {
            window.__agAssetRequest(JSON.stringify(Object.assign({ reqId }, payload)));
          } catch (err) {
            clearTimeout(timer);
            pendingReqs.delete(reqId);
            resolve({ ok: false, error: err?.message || '调用失败' });
          }
        });
      }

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
        let toast = document.getElementById('isdou-drop-toast');
        if (!toast) {
          toast = document.createElement('div');
          toast.id = 'isdou-drop-toast';
          toast.setAttribute('data-ag-i18n-exclude', 'true');
          document.body.appendChild(toast);
        }
        toast.dataset.tone = tone;
        toast.textContent = text;
        toast.classList.add('is-visible');
        clearTimeout(toast.__alTimer);
        toast.__alTimer = setTimeout(() => toast.classList.remove('is-visible'), 2500);
      }

      function resolveAppRefs() {
        if (cachedStoreRef && cachedPmsRef) return { store: cachedStoreRef, pms: cachedPmsRef };
        const anchors = [
          document.querySelector('[data-testid="conversation-view"]'),
          document.querySelector('.surface-composer'),
          findConversationSidebar(),
          document.getElementById('root')?.firstElementChild
        ];
        for (const anchor of anchors) {
          if (!anchor) continue;
          const fk = Object.keys(anchor).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
          let cur = fk ? anchor[fk] : null;
          let guard = 0;
          while (cur && guard++ < 180) {
            let dep = cur.dependencies?.firstContext;
            while (dep) {
              const v = dep.memoizedValue;
              if (v && typeof v === 'object') {
                if (!cachedStoreRef && v.store && typeof v.store.getState === 'function') cachedStoreRef = v.store;
                if (!cachedPmsRef && v.core?.projectManagementService) cachedPmsRef = v.core.projectManagementService;
              }
              dep = dep.next;
            }
            if (cachedStoreRef && cachedPmsRef) break;
            cur = cur.return;
          }
          if (cachedStoreRef && cachedPmsRef) break;
        }
        return { store: cachedStoreRef, pms: cachedPmsRef };
      }

      function resolveActiveProject() {
        const cid = location.pathname.match(/\/c\/([0-9a-f-]+)/i)?.[1] || '';
        const urlPid = new URLSearchParams(location.search).get('project') || '';
        const { store, pms } = resolveAppRefs();
        const st = store?.getState?.();
        const convSum = cid ? st?.trajectorySummaries?.summaries?.[cid] || st?.conversationSummaries?.[cid] : null;
        const pidFromConv = convSum?.projectId || convSum?.trajectoryMetadata?.projectId || '';
        let projectId = pidFromConv || urlPid || st?.newConvoWorkspace?.projectIdsByCascadeId?.[cid] || '';
        if (projectId === 'outside-of-project' || projectId === 'standalone') projectId = '';

        let projectName = '';
        const plist = pms?.projectsStateProvider?.getSnapshot?.() || st?.projects || [];
        if (projectId && Array.isArray(plist)) {
          const hit = plist.find((p) => p?.id === projectId || p?.projectId === projectId);
          if (hit) projectName = hit.name || hit.displayName || '';
        }
        if (!projectName && projectId) {
          const crumb = document.querySelector(`a[href*="project=${CSS.escape(projectId)}"]`);
          if (crumb) projectName = crumb.textContent?.trim() || '';
        }
        if (!projectName && projectId) {
          const drop = document.querySelector(`[data-sidebar-section-drop-id="${CSS.escape(projectId)}"] [data-project-label]`);
          if (drop) projectName = drop.getAttribute('data-project-label') || drop.textContent?.trim() || '';
        }
        return {
          projectId,
          projectName: projectName || (projectId ? projectId.slice(0, 8) : ''),
          cascadeId: cid
        };
      }

      function resolveModalProject() {
        if (!overrideProject) return resolveActiveProject();
        const active = resolveActiveProject();
        return {
          projectId: overrideProject.projectId,
          projectName: overrideProject.projectName || active.projectName || overrideProject.projectId.slice(0, 8),
          cascadeId: active.projectId === overrideProject.projectId ? active.cascadeId : ''
        };
      }

      function effectiveScope(proj) {
        if (scopeMode === 'project') return proj.projectId ? 'project' : 'all';
        if (scopeMode === 'global') return 'global';
        if (scopeMode === 'all') return 'all';
        return proj.projectId ? 'project' : 'all';
      }

      function inferMime(file) {
        if (IMAGE_TYPES.includes(file.type)) return file.type;
        const ext = String(file.name || '').split('.').pop().toLowerCase();
        return ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' })[ext] || file.type || '';
      }

      function readBase64(file) {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
          reader.onerror = () => reject(reader.error || new Error('读取文件失败'));
          reader.readAsDataURL(file);
        });
      }

      async function createBrowserThumbnail(file) {
        if (file.type === 'image/gif' || file.size <= 96 * 1024) return '';
        try {
          const url = URL.createObjectURL(file);
          try {
            const img = await new Promise((resolve, reject) => {
              const node = new Image();
              node.onload = () => resolve(node);
              node.onerror = reject;
              node.src = url;
            });
            const maxDim = 480;
            const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
            const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
            const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx2d = canvas.getContext('2d');
            if (!ctx2d) return '';
            ctx2d.drawImage(img, 0, 0, w, h);
            return canvas.toDataURL('image/jpeg', 0.82).split(',')[1] || '';
          } finally {
            URL.revokeObjectURL(url);
          }
        } catch {
          return '';
        }
      }

      function dataUrlToBlob(dataUrl, fallbackMime = 'image/png') {
        const comma = String(dataUrl || '').indexOf(',');
        if (comma < 0) return null;
        const meta = dataUrl.slice(0, comma);
        const mimeMatch = meta.match(/^data:([^;]+);base64$/i);
        const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
        const binStr = atob(dataUrl.slice(comma + 1));
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        return new Blob([bytes], { type: mime });
      }

      function copyTextClipboard(text) {
        if (navigator.clipboard?.writeText) {
          return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
        }
        return Promise.resolve(false);
      }

      function setThumbCache(key, dataUrl) {
        if (thumbCache.has(key)) thumbCache.delete(key);
        thumbCache.set(key, dataUrl);
        if (thumbCache.size > 150) {
          thumbCache.delete(thumbCache.keys().next().value);
        }
      }

      function loadAssetImageUrl(asset, variant = 'thumbnail') {
        const key = `${asset.id}:${asset.updatedAt || ''}:${variant}`;
        if (thumbCache.has(key)) return Promise.resolve(thumbCache.get(key));
        if (thumbPromises.has(key)) return thumbPromises.get(key);
        const p = callAsset({ action: 'read', id: asset.id, variant }).then((res) => {
          thumbPromises.delete(key);
          if (res?.ok && res.dataUrl) {
            if (variant === 'thumbnail') setThumbCache(key, res.dataUrl);
            return res.dataUrl;
          }
          return '';
        });
        thumbPromises.set(key, p);
        return p;
      }

      function bindLazyImages(container) {
        if (!container) return;
        const placeholders = container.querySelectorAll('[data-al-img-id]');
        if (!placeholders.length) return;
        const loadSlot = (slot) => {
          const id = slot.getAttribute('data-al-img-id');
          const variant = slot.getAttribute('data-al-variant') || 'thumbnail';
          const asset = assets.find((a) => a.id === id) || lightboxAsset || (activeMention?.items || []).find((a) => a.id === id);
          if (!asset || (asset.kind && asset.kind !== 'image')) return;
          void loadAssetImageUrl(asset, variant).then((url) => {
            if (disposed || !slot.isConnected || !url) return;
            slot.innerHTML = `<img src="${esc(url)}" alt="${esc(asset.name)}" decoding="async" />`;
          });
        };
        if (typeof IntersectionObserver === 'undefined') {
          placeholders.forEach(loadSlot);
          return;
        }
        if (thumbObserver) thumbObserver.disconnect();
        thumbObserver = new IntersectionObserver(
          (entries) => {
            for (const ent of entries) {
              if (!ent.isIntersecting) continue;
              thumbObserver.unobserve(ent.target);
              loadSlot(ent.target);
            }
          },
          { rootMargin: '160px' }
        );
        placeholders.forEach((el) => {
          const variant = el.getAttribute('data-al-variant') || 'thumbnail';
          if (variant === 'original') {
            loadSlot(el);
          } else {
            const id = el.getAttribute('data-al-img-id');
            const asset = assets.find((a) => a.id === id);
            const cached = asset && thumbCache.get(`${asset.id}:${asset.updatedAt || ''}:thumbnail`);
            if (cached) {
              el.innerHTML = `<img src="${esc(cached)}" alt="${esc(asset.name)}" decoding="async" />`;
            } else {
              thumbObserver.observe(el);
            }
          }
        });
      }

      function getTargetComposerAndEditor() {
        const activeEl = document.activeElement;
        const focusedEd = activeEl && activeEl.closest ? activeEl.closest('[data-lexical-editor="true"]') : null;
        const editor =
          focusedEd ||
          Array.from(document.querySelectorAll('[data-lexical-editor="true"]')).find((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          }) ||
          null;
        const composer =
          (editor && editor.closest('#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer')) ||
          document.querySelector('#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer');
        return { composer, editor };
      }

      function insertTextIntoEditor(editor, text) {
        if (!editor || !text) return false;
        try {
          editor.focus();
          const beforeEv = new InputEvent('beforeinput', {
            inputType: 'insertText',
            data: text,
            bubbles: true,
            cancelable: true
          });
          editor.dispatchEvent(beforeEv);
          if (!beforeEv.defaultPrevented) {
            document.execCommand('insertText', false, text);
          }
          return true;
        } catch {
          return false;
        }
      }

      async function attachAssetToComposer(asset, triggerEditor = null, triggerChars = 0) {
        if (!asset || disposed) return false;
        const targetInfo = getTargetComposerAndEditor();
        const editor = triggerEditor && triggerEditor.isConnected ? triggerEditor : targetInfo.editor;
        const composer =
          (editor && editor.closest('#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer')) ||
          targetInfo.composer;

        if (editor && triggerChars > 0) {
          removeMentionSpanBeforeCaret(editor, triggerChars);
        }

        const isImg = !asset.kind || asset.kind === 'image';
        if (!isImg) {
          const res = await callAsset({ action: 'read', id: asset.id });
          if (disposed || !res?.ok || typeof res.text !== 'string') {
            showToast(res?.error || '读取资产内容失败', 'error');
            return false;
          }
          const formatted =
            asset.kind === 'markdown'
              ? res.text
              : `\n\`\`\`${asset.language || asset.kind}\n${res.text}\n\`\`\`\n`;
          if (editor && insertTextIntoEditor(editor, formatted)) {
            showToast(`已插入资产：${asset.name}`, 'ok');
            return true;
          }
          await copyTextClipboard(formatted);
          showToast(`已复制资产到剪贴板：${asset.name}`, 'ok');
          return true;
        }

        showToast(`正在载入参考图：${asset.name}`, 'info');
        const res = await callAsset({ action: 'read', variant: 'original', id: asset.id });
        if (disposed || !res?.ok || !res.dataUrl) {
          showToast(res?.error || '读取参考图失败', 'error');
          return false;
        }
        const blob = dataUrlToBlob(res.dataUrl, asset.mimeType);
        if (!blob) {
          showToast('参考图格式转换失败', 'error');
          return false;
        }
        const fileName = ensureAssetFilename(asset.name, res.mimeType || asset.mimeType);
        const file = new File([blob], fileName, { type: blob.type || asset.mimeType });
        const dt = new DataTransfer();
        dt.items.add(file);

        const fileInput =
          (composer && composer.querySelector('input[type="file"]')) ||
          document.querySelector('.surface-composer input[type="file"], input[type="file"]');

        let attached = false;
        if (fileInput) {
          try {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'files')?.set;
            if (setter) setter.call(fileInput, dt.files);
            else fileInput.files = dt.files;
            fileInput.dispatchEvent(new Event('change', { bubbles: true }));
            attached = true;
          } catch {}
        }

        if (!attached && editor) {
          try {
            editor.focus();
            editor.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
            attached = true;
          } catch {}
        }

        if (!attached) {
          showToast('当前页面未找到可附加图片的输入框', 'error');
          return false;
        }
        if (editor) {
          try { editor.focus(); } catch {}
        }
        showToast(`已加入参考图：${asset.name}`, 'ok');
        return true;
      }

      function removeMentionSpanBeforeCaret(editor, charCount) {
        if (!editor || charCount <= 0) return false;
        try {
          editor.focus();
          const sel = window.getSelection();
          if (!sel || sel.rangeCount === 0) return false;
          const endRange = sel.getRangeAt(0);
          if (!editor.contains(endRange.endContainer)) return false;

          const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
          const textNodes = [];
          let hitEnd = false;
          while (walker.nextNode()) {
            const node = walker.currentNode;
            if (node === endRange.endContainer) {
              textNodes.push({ node, endOffset: endRange.endOffset });
              hitEnd = true;
              break;
            }
            textNodes.push({ node, endOffset: (node.nodeValue || '').length });
          }
          if (!hitEnd && endRange.endContainer.nodeType === 1) {
            let prev = null;
            const child = endRange.endContainer.childNodes[endRange.endOffset - 1];
            if (child) {
              const w2 = document.createTreeWalker(child, NodeFilter.SHOW_TEXT);
              while (w2.nextNode()) prev = w2.currentNode;
            }
            if (prev) {
              const idx = textNodes.findIndex((t) => t.node === prev);
              if (idx >= 0) textNodes.splice(idx + 1);
            }
          }

          let remaining = charCount;
          let startNode = null;
          let startOffset = 0;
          for (let i = textNodes.length - 1; i >= 0; i--) {
            const { node, endOffset } = textNodes[i];
            if (endOffset >= remaining) {
              startNode = node;
              startOffset = endOffset - remaining;
              remaining = 0;
              break;
            }
            remaining -= endOffset;
          }
          if (!startNode) return false;

          const spanRange = document.createRange();
          spanRange.setStart(startNode, startOffset);
          spanRange.setEnd(endRange.endContainer, endRange.endOffset);
          sel.removeAllRanges();
          sel.addRange(spanRange);

          const beforeEv = new InputEvent('beforeinput', {
            inputType: 'deleteContentBackward',
            bubbles: true,
            cancelable: true
          });
          editor.dispatchEvent(beforeEv);
          if (!beforeEv.defaultPrevented) {
            document.execCommand('delete', false, null);
          }
          return true;
        } catch {
          return false;
        }
      }

      function readTextBeforeCaret(editor) {
        try {
          const sel = window.getSelection();
          if (!sel || !sel.isCollapsed || sel.rangeCount === 0) return null;
          const caret = sel.getRangeAt(0);
          if (!editor.contains(caret.endContainer)) return null;
          const pre = document.createRange();
          pre.selectNodeContents(editor);
          pre.setEnd(caret.endContainer, caret.endOffset);
          return pre.toString();
        } catch {
          return null;
        }
      }

      function positionPopoverAboveEditor(popEl, editor) {
        if (!popEl || !editor) return;
        const rect = editor.getBoundingClientRect();
        const card = editor.closest('.surface-composer-card, #antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"]');
        const anchorRect = card ? card.getBoundingClientRect() : rect;
        const left = Math.max(12, Math.min(window.innerWidth - 400, Math.round(anchorRect.left)));
        const bottomGap = Math.max(12, Math.round(window.innerHeight - anchorRect.top + 8));
        popEl.style.left = `${left}px`;
        popEl.style.bottom = `${bottomGap}px`;
        popEl.style.top = 'auto';
      }

      function closeMentionUi() {
        activeMention = null;
        document.getElementById(MENTION_ID)?.setAttribute('data-open', 'false');
        document.getElementById(STRIP_ID)?.setAttribute('data-open', 'false');
      }

      function renderMentionUi() {
        const mentionEl = document.getElementById(MENTION_ID);
        const stripEl = document.getElementById(STRIP_ID);
        if (!activeMention || !activeMention.editor?.isConnected) {
          if (mentionEl) mentionEl.setAttribute('data-open', 'false');
          if (stripEl) stripEl.setAttribute('data-open', 'false');
          return;
        }

        const { mode, items, activeIndex, editor, triggerText } = activeMention;
        if (mode === 'exclusive') {
          if (stripEl) stripEl.setAttribute('data-open', 'false');
          let box = mentionEl;
          if (!box && document.body) {
            box = document.createElement('div');
            box.id = MENTION_ID;
            box.setAttribute('data-ag-i18n-exclude', 'true');
            box.setAttribute('role', 'listbox');
            document.body.appendChild(box);
          }
          if (!box) return;
          if (!items.length) {
            box.innerHTML =
              `<div class="alm-hdr"><span>项目 UI 资产库</span><span>Enter 打开</span></div>` +
              `<button type="button" class="alm-item is-active" data-alm-open="1">` +
              `<span class="alm-item-thumb">${LIBRARY_SVG}</span>` +
              `<span class="alm-item-meta"><span class="alm-item-name">未匹配到资产 · 打开资产库</span><span class="alm-item-sub">支持图片、SVG、HTML、Markdown 与代码片段</span></span>` +
              `</button>`;
          } else {
            box.innerHTML =
              `<div class="alm-hdr"><span>引用项目资产</span><span>↑↓ 选择 · Enter 引用</span></div>` +
              items
                .map((asset, idx) => {
                  const isImg = !asset.kind || asset.kind === 'image';
                  const sub = [asset.projectName || '全局', ...(asset.tags || []).slice(0, 2)].filter(Boolean).join(' · ');
                  const thumbHtml = isImg
                    ? `<span class="alm-item-thumb" data-al-img-id="${esc(asset.id)}" data-al-variant="thumbnail"><span class="al-skeleton"></span></span>`
                    : `<span class="alm-item-thumb" style="font-size:10px;font-weight:600;text-transform:uppercase;">${esc(asset.kind)}</span>`;
                  return (
                    `<button type="button" class="alm-item${idx === activeIndex ? ' is-active' : ''}" data-alm-idx="${idx}">` +
                    `${thumbHtml}<span class="alm-item-meta"><span class="alm-item-name">${esc(asset.name)}</span><span class="alm-item-sub">${esc(sub)}</span></span>` +
                    `</button>`
                  );
                })
                .join('');
          }
          box.setAttribute('data-open', 'true');
          positionPopoverAboveEditor(box, editor);
          bindLazyImages(box);

          box.querySelector('[data-alm-open]')?.addEventListener('mousedown', (e) => {
            e.preventDefault();
            removeMentionSpanBeforeCaret(editor, triggerText.length);
            closeMentionUi();
            openModal();
          });
          box.querySelectorAll('[data-alm-idx]').forEach((btn) => {
            btn.addEventListener('mousedown', (e) => {
              e.preventDefault();
              const idx = Number(btn.getAttribute('data-alm-idx'));
              const chosen = activeMention?.items?.[idx];
              if (!chosen) return;
              const ed = activeMention.editor;
              const len = activeMention.triggerText.length;
              closeMentionUi();
              void attachAssetToComposer(chosen, ed, len);
            });
          });
          return;
        }

        if (mentionEl) mentionEl.setAttribute('data-open', 'false');
        if (!items.length) {
          if (stripEl) stripEl.setAttribute('data-open', 'false');
          return;
        }
        let strip = stripEl;
        if (!strip && document.body) {
          strip = document.createElement('div');
          strip.id = STRIP_ID;
          strip.setAttribute('data-ag-i18n-exclude', 'true');
          document.body.appendChild(strip);
        }
        if (!strip) return;
        const shown = items.slice(0, 5);
        strip.innerHTML =
          `<span class="als-label">项目资产</span>` +
          shown
            .map((asset, idx) => {
              const isImg = !asset.kind || asset.kind === 'image';
              const iconEl = isImg
                ? `<span data-al-img-id="${esc(asset.id)}" data-al-variant="thumbnail" style="width:20px;height:20px;display:inline-flex;border-radius:999px;overflow:hidden;"><span class="al-skeleton" style="width:20px;height:20px;border-radius:999px;"></span></span>`
                : `<span style="padding:1px 6px;border-radius:999px;background:var(--alm-accent-soft);color:var(--alm-accent);font-size:9.5px;font-weight:600;text-transform:uppercase;">${esc(asset.kind)}</span>`;
              return (
                `<button type="button" class="als-chip" data-als-idx="${idx}" title="点击或按 ⌥${idx + 1} 引用">` +
                `${iconEl}<span>${esc(asset.name)}</span><kbd>⌥${idx + 1}</kbd></button>`
              );
            })
            .join('');
        strip.setAttribute('data-open', 'true');
        positionPopoverAboveEditor(strip, editor);
        bindLazyImages(strip);

        strip.querySelectorAll('[data-als-idx]').forEach((btn) => {
          btn.addEventListener('mousedown', (e) => {
            e.preventDefault();
            const idx = Number(btn.getAttribute('data-als-idx'));
            const chosen = activeMention?.items?.[idx];
            if (!chosen) return;
            const ed = activeMention.editor;
            const len = activeMention.triggerText.length;
            closeMentionUi();
            void attachAssetToComposer(chosen, ed, len);
          });
        });
      }

      async function evaluateComposerMention(editor) {
        if (!editor || !editor.isConnected || isOpen) {
          closeMentionUi();
          return;
        }
        const beforeText = readTextBeforeCaret(editor);
        const parsed = parseAssetMentionToken(beforeText);
        if (!parsed) {
          closeMentionUi();
          return;
        }
        const token = ++mentionReqToken;
        const proj = resolveActiveProject();
        const res = await callAsset({
          action: 'list',
          search: parsed.query,
          projectId: proj.projectId || null,
          scope: 'all',
          limit: parsed.mode === 'exclusive' ? 8 : 5
        });
        if (disposed || token !== mentionReqToken || isOpen) return;
        const latestBefore = readTextBeforeCaret(editor);
        const stillSame = parseAssetMentionToken(latestBefore);
        if (!stillSame || stillSame.mode !== parsed.mode || stillSame.triggerText !== parsed.triggerText) return;
        collections = Array.isArray(res?.collections) ? res.collections : collections;
        const rawMatched = res?.ok && Array.isArray(res.assets) ? res.assets : [];
        // 当前项目匹配的资产排在前面
        const matched = rawMatched.slice().sort((a, b) => {
          const aCur = proj.projectId && a.projectId === proj.projectId ? 0 : 1;
          const bCur = proj.projectId && b.projectId === proj.projectId ? 0 : 1;
          return aCur - bCur;
        });
        if (parsed.mode === 'passive' && matched.length === 0) {
          closeMentionUi();
          return;
        }
        activeMention = {
          mode: parsed.mode,
          query: parsed.query,
          triggerText: parsed.triggerText,
          editor,
          items: matched,
          activeIndex: 0
        };
        renderMentionUi();
      }

      function scheduleMentionCheck() {
        if (mentionTimer) clearTimeout(mentionTimer);
        mentionTimer = setTimeout(() => {
          const activeEl = document.activeElement;
          const editor = activeEl && activeEl.closest ? activeEl.closest('[data-lexical-editor="true"]') : null;
          if (!editor) {
            closeMentionUi();
            return;
          }
          void evaluateComposerMention(editor);
        }, 90);
      }

      async function refreshList(reset = true) {
        if (disposed) return;
        if (reset) loading = true;
        else loadingMore = true;
        renderModal();
        const proj = resolveModalProject();
        const scope = effectiveScope(proj);
        const offset = reset ? 0 : assets.length;
        const res = await callAsset({
          action: 'list',
          search,
          collectionId: collectionId || null,
          projectId: proj.projectId || null,
          scope,
          kind: kindFilter,
          limit: PAGE_SIZE,
          offset
        });
        if (disposed) return;
        loading = false;
        loadingMore = false;
        if (res?.ok) {
          sharedWithDsh = Boolean(res.sharedWithDsh);
          collections = Array.isArray(res.collections) ? res.collections : [];
          counts = res.counts || counts;
          total = Number(res.total) || 0;
          if (!overrideProject) {
            updateSidebarRowCount(proj.projectId ? counts.totalProject : counts.totalAll, counts.totalAll);
          }
          if (reset) {
            assets = Array.isArray(res.assets) ? res.assets : [];
          } else {
            const seen = new Map(assets.map((a) => [a.id, a]));
            for (const a of res.assets || []) seen.set(a.id, a);
            assets = Array.from(seen.values());
          }
          if (collectionId && !collections.some((c) => c.id === collectionId)) collectionId = '';
          if (selectedId && !assets.some((a) => a.id === selectedId)) selectedId = null;
          if (batchSelectedIds.size > 0) {
            const liveIds = new Set(assets.map((a) => a.id));
            for (const sid of Array.from(batchSelectedIds)) {
              if (!liveIds.has(sid)) batchSelectedIds.delete(sid);
            }
          }
        } else if (res?.error) {
          showToast(res.error, 'error');
        }
        renderModal();
      }

      async function refreshTrash() {
        if (disposed) return;
        trashLoading = true;
        renderModal();
        const res = await callAsset({ action: 'trash.list' });
        if (disposed) return;
        trashLoading = false;
        if (res?.ok) {
          trashItems = Array.isArray(res.items) ? res.items : [];
          trashTotalBytes = Number(res.totalBytes) || 0;
          counts = Object.assign({}, counts, { totalTrash: trashItems.length });
        } else if (res?.error) {
          const msg = /未知的资产库操作/.test(res.error)
            ? '回收站接口需要重启 Antigravity 或主题守护进程后生效'
            : res.error;
          showToast(msg, 'error');
        }
        renderModal();
      }

      async function importFiles(fileList) {
        const files = Array.from(fileList || []).filter(Boolean);
        if (!files.length || progress || disposed) return;
        const proj = resolveModalProject();
        const curScope = effectiveScope(proj);
        const assignProj = curScope === 'project' && proj.projectId ? proj : null;
        progress = { done: 0, total: files.length };
        renderModal();
        let importedCount = 0;
        const errors = [];
        try {
          for (const file of files) {
            if (disposed) break;
            try {
              const mimeType = inferMime(file);
              if (!IMAGE_TYPES.includes(mimeType)) throw new Error('仅支持 PNG、JPEG、WebP、GIF');
              if (file.size > MAX_BYTES) throw new Error('超过 20 MB 上限');
              const [base64, thumbBase64] = await Promise.all([readBase64(file), createBrowserThumbnail(file)]);
              const res = await callAsset({
                action: 'import',
                name: file.name || `screenshot-${Date.now()}.png`,
                mimeType,
                base64,
                thumbBase64,
                collectionIds: collectionId ? [collectionId] : [],
                tags: [],
                projectId: assignProj?.projectId || '',
                projectName: assignProj?.projectName || '',
                sourceCid: proj.cascadeId || ''
              });
              if (!res?.ok) throw new Error(res?.error || '导入失败');
              importedCount += 1;
            } catch (err) {
              errors.push(`${file.name || 'image'}: ${err?.message || '失败'}`);
            }
            progress = { done: progress.done + 1, total: files.length };
            renderModal();
          }
        } finally {
          progress = null;
          if (!disposed) {
            if (importedCount > 0) showToast(`已存入 ${importedCount} 张到${assignProj ? `项目「${assignProj.projectName}」` : '跨项目资产库'}`, 'ok');
            if (errors.length > 0) showToast(errors[0], 'error');
            await refreshList(true);
          }
        }
      }

      async function captureImageElement(imgEl) {
        if (!imgEl) return;
        const proj = resolveActiveProject();
        const src = imgEl.currentSrc || imgEl.src || '';
        if (!src) return;
        try {
          let mimeType = 'image/png';
          let base64 = '';
          let thumbBase64 = '';
          let name = (imgEl.getAttribute('alt') || '').trim().replace(/[\\/:*?"<>|\r\n]+/g, ' ').slice(0, 48);

          if (/^data:image\/(png|jpeg|webp|gif);base64,/i.test(src)) {
            mimeType = src.match(/^data:(image\/[^;]+);base64,/i)[1].toLowerCase();
            base64 = src.split(',')[1] || '';
          } else {
            let fetchedOk = false;
            try {
              const resp = await fetch(src);
              if (resp.ok) {
                const blob = await resp.blob();
                const inferred = IMAGE_TYPES.includes(blob.type) ? blob.type : '';
                if (inferred && blob.size > 0 && blob.size <= MAX_BYTES) {
                  mimeType = inferred;
                  base64 = await readBase64(blob);
                  thumbBase64 = await createBrowserThumbnail(blob);
                  fetchedOk = Boolean(base64);
                }
              }
            } catch {}

            if (!fetchedOk) {
              try {
                const canvas = document.createElement('canvas');
                canvas.width = imgEl.naturalWidth || imgEl.width || 1;
                canvas.height = imgEl.naturalHeight || imgEl.height || 1;
                const c = canvas.getContext('2d');
                if (c) {
                  c.drawImage(imgEl, 0, 0);
                  base64 = canvas.toDataURL('image/png').split(',')[1] || '';
                  mimeType = 'image/png';
                }
              } catch (canvasErr) {
                if (canvasErr?.name === 'SecurityError') {
                  showToast('跨域外链图片受浏览器限制，请右键复制图片后在资产库内 ⌘V 粘贴导入', 'error');
                  return;
                }
                throw canvasErr;
              }
            }
          }
          if (!base64) {
            showToast('无法读取图片像素数据', 'error');
            return;
          }
          const fileName = ensureAssetFilename(name || `chat-img-${Date.now().toString().slice(-6)}`, mimeType);
          const res = await callAsset({
            action: 'import',
            name: fileName,
            mimeType,
            base64,
            thumbBase64,
            tags: ['对话产出'],
            projectId: proj.projectId || '',
            projectName: proj.projectName || '',
            sourceCid: proj.cascadeId || ''
          });
          if (res?.ok) {
            showToast(`已存入${proj.projectName ? `「${proj.projectName}」` : ''}资产库`, 'ok');
            void refreshBadgeInfo();
          } else {
            showToast(res?.error || '保存失败', 'error');
          }
        } catch (err) {
          showToast(err?.message || '保存图片失败', 'error');
        }
      }

      async function captureDeliverableText(rawText, langHint = '', preferredName = '') {
        const meta = classifyDeliverableText(rawText, langHint, preferredName);
        if (!meta.content || meta.content.length < 4) {
          showToast('内容为空，无法存入资产库', 'error');
          return;
        }
        const proj = resolveActiveProject();
        const res = await callAsset({
          action: 'importDeliverable',
          name: meta.name,
          kind: meta.kind,
          language: meta.language,
          content: meta.content,
          tags: ['对话产出'],
          projectId: proj.projectId || '',
          projectName: proj.projectName || '',
          sourceCid: proj.cascadeId || ''
        });
        if (res?.ok) {
          showToast(`已存档 ${meta.name} 到${proj.projectName ? `「${proj.projectName}」` : ''}资产库`, 'ok');
          void refreshBadgeInfo();
        } else {
          showToast(res?.error || '保存失败', 'error');
        }
      }

      function ensureLightbox() {
        if (!document.body) return null;
        let el = document.getElementById(LIGHTBOX_ID);
        if (!el) {
          el = document.createElement('div');
          el.id = LIGHTBOX_ID;
          el.setAttribute('data-ag-i18n-exclude', 'true');
          el.addEventListener('click', (e) => {
            if (e.target === el || e.target.classList.contains('al-lb-body')) closeLightbox();
          });
          document.body.appendChild(el);
        }
        return el;
      }

      function openLightbox(asset) {
        lightboxAsset = asset;
        const lb = ensureLightbox();
        if (!lb) return;
        lb.innerHTML =
          `<div class="al-lb-head"><span>${esc(asset.name)}</span>` +
          `<button type="button" class="al-icon-btn" style="color:#f4f6fb;background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.14);width:32px;height:32px;border-radius:999px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;backdrop-filter:blur(12px);" data-al-lb-close="1">${ICONS.close}</button></div>` +
          `<div class="al-lb-body" data-al-img-id="${esc(asset.id)}" data-al-variant="original"><span style="font-size:13px;opacity:0.75;">加载原图中…</span></div>`;
        lb.setAttribute('data-open', 'true');
        lb.querySelector('[data-al-lb-close]')?.addEventListener('click', closeLightbox);
        bindLazyImages(lb);
      }

      function closeLightbox() {
        lightboxAsset = null;
        document.getElementById(LIGHTBOX_ID)?.setAttribute('data-open', 'false');
      }

      function ensureBackdrop() {
        if (!document.body) return null;
        let el = document.getElementById(BACKDROP_ID);
        if (!el) {
          el = document.createElement('div');
          el.id = BACKDROP_ID;
          el.setAttribute('data-ag-i18n-exclude', 'true');
          el.innerHTML = `<div id="${MODAL_ID}" aria-modal="true" aria-label="UI 资产库"></div>`;
          el.addEventListener('click', (e) => {
            if (e.target === el) closeModal();
          });

          const modal = el.querySelector(`#${MODAL_ID}`);
          modal.addEventListener('dragenter', (e) => {
            if (!e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
            e.stopPropagation();
            dragDepth += 1;
            if (!dragging) {
              dragging = true;
              renderModal();
            }
          });
          modal.addEventListener('dragleave', (e) => {
            if (!e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
            e.stopPropagation();
            dragDepth -= 1;
            if (dragDepth <= 0) {
              dragDepth = 0;
              dragging = false;
              renderModal();
            }
          });
          modal.addEventListener('dragover', (e) => {
            if (!e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'copy';
          });
          modal.addEventListener('drop', (e) => {
            if (!e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
            e.stopPropagation();
            dragDepth = 0;
            dragging = false;
            void importFiles(e.dataTransfer.files);
          });
          document.body.appendChild(el);
        }
        return el;
      }

      async function selectDetailAsset(assetId) {
        selectedId = assetId;
        deleteConfirm = false;
        selectedDetailText = '';
        detailViewMode = 'preview';
        renderModal();
        const item = assets.find((a) => a.id === assetId);
        if (item && item.kind && item.kind !== 'image') {
          const res = await callAsset({ action: 'read', id: item.id });
          if (!disposed && selectedId === assetId && res?.ok) {
            selectedDetailText = res.text || '';
            renderModal();
          }
        }
      }

      function renderDetailLeftPane(selected) {
        if (!selected.kind || selected.kind === 'image') {
          return `<button type="button" class="al-detail-preview" data-al-preview="${esc(selected.id)}" data-al-img-id="${esc(selected.id)}" data-al-variant="original"><span class="al-skeleton"></span></button>`;
        }
        const canVisual = selected.kind === 'svg' || selected.kind === 'html';
        const mode = canVisual ? detailViewMode : 'source';
        const toggleHtml = canVisual
          ? `<div class="al-seg">` +
            `<button type="button" class="al-seg-btn${mode === 'preview' ? ' is-active' : ''}" data-al-dmode="preview">预览</button>` +
            `<button type="button" class="al-seg-btn${mode === 'source' ? ' is-active' : ''}" data-al-dmode="source">源码</button>` +
            `</div>`
          : `<span>${esc((selected.language || selected.kind).toUpperCase())}</span>`;

        let bodyHtml = `<pre>${esc(selectedDetailText || '加载中…')}</pre>`;
        if (mode === 'preview' && selectedDetailText) {
          if (selected.kind === 'svg') {
            const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(selectedDetailText)}`;
            bodyHtml = `<div class="al-svg-frame"><img src="${svgDataUrl}" alt="${esc(selected.name)}" style="max-width:100%;max-height:100%;object-fit:contain;" /></div>`;
          } else if (selected.kind === 'html') {
            bodyHtml = `<iframe class="al-detail-sandbox" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${esc(selectedDetailText)}"></iframe>`;
          }
        }
        return (
          `<div class="al-detail-codebox">` +
          `<div class="al-detail-code-bar"><span>${esc(selected.name)}</span>${toggleHtml}</div>` +
          `${bodyHtml}</div>`
        );
      }

      const review = createAssetReviewPanel({ callAsset, context: resolveModalProject, openLibrary: openModal,
        back: renderModal, closeLibrary: closeModal,
        insert: (ed, text) => {
          const ok = insertTextIntoEditor(ed, text);
          if (ok && overBoard) window.__ag_project_board_api?.close?.();
          return ok;
        },
        toast: showToast, esc });

      function renderModal() {
        if (review.active) return;
        const modal = document.getElementById(MODAL_ID);
        if (!modal) return;
        const proj = resolveModalProject();
        const curScope = effectiveScope(proj);
        const selected = selectedId ? assets.find((a) => a.id === selectedId) : null;
        const activeSearch = document.activeElement?.getAttribute?.('data-al-search') === '1';
        const selStart = activeSearch ? document.activeElement.selectionStart : null;

        const progHtml = progress
          ? `<div class="al-progress"><span style="width:${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%"></span></div>`
          : '';

        const scopeBarHtml =
          `<div class="al-scope-bar">` +
          `<div class="al-seg" role="group" aria-label="项目范围">` +
          (proj.projectId
            ? `<button type="button" class="al-seg-btn${curScope === 'project' ? ' is-active' : ''}" data-al-scope="project">当前项目 · ${esc(proj.projectName)} <span class="al-seg-count">${counts.totalProject || 0}</span></button>`
            : '') +
          `<button type="button" class="al-seg-btn${curScope === 'global' ? ' is-active' : ''}" data-al-scope="global">跨项目共用 <span class="al-seg-count">${counts.totalGlobal || 0}</span></button>` +
          `<button type="button" class="al-seg-btn${curScope === 'all' ? ' is-active' : ''}" data-al-scope="all">全部 <span class="al-seg-count">${counts.totalAll || 0}</span></button>` +
          `</div>` +
          `<div class="al-seg" role="group" aria-label="资产类型">` +
          `<button type="button" class="al-seg-btn${kindFilter === 'all' ? ' is-active' : ''}" data-al-kind="all">全部类型</button>` +
          `<button type="button" class="al-seg-btn${kindFilter === 'image' ? ' is-active' : ''}" data-al-kind="image">图片</button>` +
          `<button type="button" class="al-seg-btn${kindFilter === 'deliverable' ? ' is-active' : ''}" data-al-kind="deliverable">原型·文档·代码</button>` +
          `</div></div>`;

        const groupChipsHtml =
          `<div class="al-group-chip${!collectionId ? ' is-active' : ''}">` +
          `<button type="button" class="al-group-btn" data-al-col="">全部分组</button></div>` +
          collections
            .map(
              (c) =>
                `<div class="al-group-chip${collectionId === c.id ? ' is-active' : ''}">` +
                `<button type="button" class="al-group-btn" data-al-col="${esc(c.id)}">${esc(c.name)}</button>` +
                `<button type="button" class="al-icon-btn al-group-del" data-al-col-del="${esc(c.id)}" aria-label="删除分组">${ICONS.close}</button>` +
                `</div>`
            )
            .join('');

        const newGroupFormHtml = createGroupOpen
          ? `<form class="al-inline-bar" data-al-new-group-form="1">` +
            `<input class="al-input" style="max-width:240px;" data-al-new-group-input="1" placeholder="输入分组名称" maxlength="80" required />` +
            `<button type="submit" class="al-btn al-btn-primary">创建</button>` +
            `<button type="button" class="al-btn al-btn-quiet" data-al-new-group-cancel="1">取消</button>` +
            `</form>`
          : '';

        const removeGroupHtml = removeGroup
          ? `<div class="al-inline-bar al-confirm" style="flex-direction:row;justify-content:space-between;margin-top:6px;">` +
            `<span>删除分组“${esc(removeGroup.name)}”？（资产仍保留在库中）</span>` +
            `<div style="display:flex;gap:6px;">` +
            `<button type="button" class="al-btn al-btn-danger" data-al-col-del-confirm="${esc(removeGroup.id)}">确认删除</button>` +
            `<button type="button" class="al-btn al-btn-quiet" data-al-col-del-cancel="1">取消</button>` +
            `</div></div>`
          : '';

        let mainHtml = '';
        if (trashViewOpen) {
          const trashHeadHtml =
            `<div class="al-detail-head">` +
            `<button type="button" class="al-btn al-btn-quiet" data-al-trash-back="1">${ICONS.back}<span>返回资产库</span></button>` +
            `<div class="al-detail-title"><h2>回收站</h2><p>${trashItems.length} 项已移除资产 · 占用 ${formatAssetBytes(trashTotalBytes)}</p></div>` +
            `<button type="button" class="al-btn al-btn-danger" data-al-trash-empty="1" ${!trashItems.length || busy ? 'disabled' : ''}>${ICONS.trash}<span>清空回收站</span></button>` +
            `</div>` +
            (emptyTrashConfirm && trashItems.length
              ? `<div class="al-confirm al-detail-confirm-bar"><span>清空后将永久删除回收站中的全部 ${trashItems.length} 项文件（共 ${formatAssetBytes(trashTotalBytes)}），此操作不可恢复</span><div style="display:flex;gap:8px;flex-shrink:0;"><button type="button" class="al-btn al-btn-danger" data-al-trash-empty-confirm="1" ${busy ? 'disabled' : ''}>确认永久清空</button><button type="button" class="al-btn al-btn-quiet" data-al-trash-empty-cancel="1">取消</button></div></div>`
              : '');

          const trashListHtml = trashLoading && !trashItems.length
            ? `<div class="al-empty"><span>正在读取回收站…</span></div>`
            : trashItems.length
            ? `<div class="al-trash-list">` +
              trashItems
                .map((item) => {
                  const isImg = item.kind === 'image';
                  const kindLabel = isImg
                    ? (item.mimeType.split('/')[1] || 'img').replace('jpeg', 'jpg').toUpperCase()
                    : (item.language || item.kind || 'code').toUpperCase();
                  const dimStr = isImg && item.width && item.height ? `${item.width}×${item.height} · ` : '';
                  const delTime = item.deletedAt ? new Date(item.deletedAt).toLocaleString() : '';
                  const sub = [
                    `${dimStr}${formatAssetBytes(item.size)}`,
                    item.projectName ? `项目：${item.projectName}` : '跨项目共用',
                    delTime ? `删除于 ${delTime}` : ''
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    `<div class="al-trash-row">` +
                    `<span class="al-card-kind-pill">${esc(kindLabel)}</span>` +
                    `<div class="al-trash-meta"><div class="al-trash-name" title="${esc(item.name)}">${esc(item.name)}</div><div class="al-trash-sub">${esc(sub)}</div></div>` +
                    `<div class="al-trash-actions">` +
                    `<button type="button" class="al-btn" data-al-trash-restore="${esc(item.id)}" ${busy ? 'disabled' : ''}>${ICONS.restore}<span>还原</span></button>` +
                    `<button type="button" class="al-btn al-btn-quiet al-btn-danger" data-al-trash-purge="${esc(item.id)}" ${busy ? 'disabled' : ''}>${ICONS.trash}<span>彻底删除</span></button>` +
                    `</div></div>`
                  );
                })
                .join('') +
              `</div>`
            : `<div class="al-empty">` +
              `<h3>回收站是空的</h3>` +
              `<p>移到回收站的资产会暂存在这里，支持随时还原或永久清空释放磁盘空间</p>` +
              `</div>`;

          mainHtml = trashHeadHtml + trashListHtml;
        } else if (selected) {
          const isImg = !selected.kind || selected.kind === 'image';
          const kind = isImg
            ? (selected.mimeType.split('/')[1] || '').replace('jpeg', 'jpg').toUpperCase()
            : (selected.language || selected.kind).toUpperCase();
          const dims = isImg && selected.width && selected.height ? `${selected.width} × ${selected.height}` : formatAssetBytes(selected.size);
          const ownerLabel = selected.projectId ? `项目：${selected.projectName || selected.projectId}` : '跨项目共用';
          const canMoveToCur = proj.projectId && selected.projectId !== proj.projectId;
          const scopeActionBtn = selected.projectId
            ? `<button type="button" class="al-btn al-btn-wide" data-al-set-project="">转为跨项目共用</button>`
            : canMoveToCur
            ? `<button type="button" class="al-btn al-btn-wide" data-al-set-project="${esc(proj.projectId)}">归入项目「${esc(proj.projectName)}」</button>`
            : '';

          mainHtml =
            `<div class="al-detail-head">` +
            `<button type="button" class="al-btn al-btn-quiet" data-al-back="1">${ICONS.back}<span>返回</span></button>` +
            `<div class="al-detail-title"><h2>${esc(selected.name)}</h2><p>${esc(kind)} · ${esc(dims)} · ${esc(ownerLabel)}</p></div>` +
            (isImg
              ? `<button type="button" class="al-btn" data-al-preview="${esc(selected.id)}">${ICONS.expand}<span>放大预览</span></button>`
              : `<button type="button" class="al-btn" data-al-copy="${esc(selected.id)}">复制内容</button>`) +
            `<button type="button" class="al-btn al-btn-danger" data-al-del="${esc(selected.id)}" title="移到回收站">${ICONS.trash}<span>删除</span></button>` +
            `</div>` +
            (deleteConfirm
              ? `<div class="al-confirm al-detail-confirm-bar"><span>移到回收站后将从图库移除（原件保留在 trash 目录）</span><div style="display:flex;gap:8px;flex-shrink:0;"><button type="button" class="al-btn al-btn-danger" data-al-del-confirm="${esc(selected.id)}">确认删除</button><button type="button" class="al-btn al-btn-quiet" data-al-del-cancel="1">取消</button></div></div>`
              : '') +
            `<div class="al-detail-grid">` +
            renderDetailLeftPane(selected) +
            `<div class="al-detail-side">` +
            `<button type="button" class="al-btn al-btn-primary al-btn-wide" data-al-attach="${esc(selected.id)}">${isImg ? '加入当前对话' : '插入当前对话'}</button>` +
            scopeActionBtn +
            `<form data-al-edit-form="${esc(selected.id)}">` +
            `<label class="al-field"><span>名称</span><input class="al-input" name="name" value="${esc(selected.name)}" required maxlength="240" /></label>` +
            `<label class="al-field"><span>标签（逗号分隔）</span><input class="al-input" name="tags" value="${esc((selected.tags || []).join(', '))}" placeholder="配色, 首页, 组件" maxlength="1000" /></label>` +
            `<div class="al-field"><span>所属分组</span><div class="al-checks">${
              collections.length
                ? collections
                    .map(
                      (c) =>
                        `<label class="al-check"><input type="checkbox" name="collectionIds" value="${esc(c.id)}" ${(selected.collectionIds || []).includes(c.id) ? 'checked' : ''} /><span>${esc(c.name)}</span></label>`
                    )
                    .join('')
                : '<span style="font-size:12px;color:var(--al-fg-muted);">暂无分组</span>'
            }</div></div>` +
            `<button type="submit" class="al-btn al-btn-wide" ${busy ? 'disabled' : ''}>保存更改</button>` +
            `</form>` +
            `<dl class="al-dl">` +
            `<div><dt>归属</dt><dd>${esc(ownerLabel)}</dd></div>` +
            `<div><dt>大小</dt><dd>${formatAssetBytes(selected.size)}</dd></div>` +
            `<div><dt>创建时间</dt><dd>${esc(new Date(selected.createdAt).toLocaleDateString())}</dd></div>` +
            `</dl>` +
            `<button type="button" class="al-btn al-btn-quiet al-btn-danger al-btn-wide" data-al-del="${esc(selected.id)}">${ICONS.trash}<span>移到回收站</span></button>` +
            `</div></div>`;
        } else {
          const cardsHtml = assets
            .map((asset) => {
              const isImg = !asset.kind || asset.kind === 'image';
              const isSelected = batchMode && batchSelectedIds.has(asset.id);
              const isConfirmingDel = !batchMode && cardDeleteConfirmId === asset.id;
              const kindLabel = isImg
                ? (asset.mimeType.split('/')[1] || '').replace('jpeg', 'jpg').toUpperCase()
                : (asset.language || asset.kind).toUpperCase();
              const subLeft = isImg && asset.width && asset.height ? `${asset.width}×${asset.height}` : formatAssetBytes(asset.size);
              const tagsHtml = (asset.tags || [])
                .slice(0, 2)
                .map((tg) => `<span class="al-tag">${esc(tg)}</span>`)
                .join('');
              const thumbInner = isImg
                ? `<span class="al-card-thumb" data-al-img-id="${esc(asset.id)}" data-al-variant="thumbnail"><span class="al-skeleton"></span></span>`
                : `<span class="al-card-thumb"><span class="al-card-deliv"><span class="al-card-kind-pill">${esc(kindLabel)}</span><span class="al-card-snippet">${esc(asset.snippet || asset.name)}</span></span></span>`;
              const checkBadgeHtml = batchMode
                ? `<span class="al-card-check${isSelected ? ' is-checked' : ''}" aria-hidden="true">${isSelected ? ICONS.check : ''}</span>`
                : '';
              const actionsHtml = batchMode
                ? ''
                : isConfirmingDel
                ? `<button type="button" class="al-card-del-confirm" data-al-card-del-confirm="${esc(asset.id)}" title="确认移到回收站">${ICONS.trash}<span>确认删除</span></button>` +
                  `<button type="button" class="al-icon-btn al-card-act" data-al-card-del-cancel="1" title="取消">${ICONS.close}</button>`
                : (isImg
                    ? `<button type="button" class="al-icon-btn al-card-act" data-al-preview="${esc(asset.id)}" title="放大预览">${ICONS.expand}</button>`
                    : `<button type="button" class="al-icon-btn al-card-act" data-al-copy="${esc(asset.id)}" title="复制源码">${ICONS.bookmark}</button>`) +
                  `<button type="button" class="al-icon-btn al-card-act" data-al-attach="${esc(asset.id)}" title="${isImg ? '加入当前对话' : '插入当前对话'}">${ICONS.plus}</button>` +
                  `<button type="button" class="al-icon-btn al-card-act al-card-act-danger" data-al-card-del="${esc(asset.id)}" title="删除（移到回收站）">${ICONS.trash}</button>`;
              return (
                `<article class="al-card${isConfirmingDel ? ' is-confirming-del' : ''}${batchMode ? ' is-batch-mode' : ''}${isSelected ? ' is-selected' : ''}">` +
                `<button type="button" class="al-card-main" data-al-select="${esc(asset.id)}">` +
                thumbInner +
                `<span class="al-card-name" title="${esc(asset.name)}">${esc(asset.name)}</span>` +
                `<span class="al-card-info"><span>${esc(subLeft)}</span><span>${esc(asset.projectName || kindLabel)}</span></span>` +
                `<span class="al-card-tags">${tagsHtml}</span>` +
                `</button>` +
                checkBadgeHtml +
                (actionsHtml ? `<div class="al-card-actions">${actionsHtml}</div>` : '') +
                `</article>`
              );
            })
            .join('');

          const scopeText =
            curScope === 'project'
              ? `当前项目「${proj.projectName}」暂无资产`
              : curScope === 'global'
              ? '跨项目共用库暂无资产'
              : '导入或从对话收藏第一份资产';
          const bodyContent = loading && !assets.length
            ? `<div class="al-empty"><span>正在读取资产库…</span></div>`
            : assets.length
            ? `<div class="al-gallery">${cardsHtml}</div>` +
              (assets.length < total
                ? `<div style="display:flex;justify-content:center;padding-top:20px;"><button type="button" class="al-btn" data-al-more="1" ${loadingMore ? 'disabled' : ''}>${loadingMore ? '加载中…' : `加载更多 (${assets.length}/${total})`}</button></div>`
                : '')
            : `<div class="al-empty">` +
              `<h3>${search ? '没有匹配的资产' : scopeText}</h3>` +
              `<p>${search ? '尝试其他关键词或切换作用域' : '支持拖入/⌘V粘贴图片，也可在对话中悬停图片或代码块「存入项目库」'}</p>` +
              `<button type="button" class="al-btn al-btn-primary" data-al-import="1">${ICONS.upload}<span>导入图片</span></button>` +
              `</div>`;

          const allPageSelected = assets.length > 0 && assets.every((a) => batchSelectedIds.has(a.id));
          const metaBarHtml = batchMode
            ? `<div class="al-meta-bar al-batch-bar">` +
              `<span class="al-batch-status">已选 <strong>${batchSelectedIds.size}</strong> / ${assets.length} 项</span>` +
              `<div class="al-batch-actions">` +
              `<button type="button" class="al-btn al-btn-sm" data-al-batch-select-all="1">${allPageSelected ? '取消全选' : '全选当前页'}</button>` +
              `<button type="button" class="al-btn al-btn-sm al-btn-danger" data-al-batch-del="1" ${batchSelectedIds.size === 0 || busy ? 'disabled' : ''}>${ICONS.trash}<span>移到回收站 (${batchSelectedIds.size})</span></button>` +
              `<button type="button" class="al-btn al-btn-sm al-btn-quiet" data-al-batch-toggle="1">完成</button>` +
              `</div></div>` +
              (batchDeleteConfirm && batchSelectedIds.size > 0
                ? `<div class="al-confirm al-detail-confirm-bar"><span>确认将已选的 ${batchSelectedIds.size} 项资产移到回收站？（原件仍保留在 trash 目录，可随时还原）</span><div style="display:flex;gap:8px;flex-shrink:0;"><button type="button" class="al-btn al-btn-danger" data-al-batch-del-confirm="1" ${busy ? 'disabled' : ''}>确认批量删除</button><button type="button" class="al-btn al-btn-quiet" data-al-batch-del-cancel="1">取消</button></div></div>`
                : '')
            : `<div class="al-meta-bar">` +
              `<span>${total} 项资产</span>` +
              `<div class="al-meta-right">` +
              `<span class="al-meta-hint">输入 @@ 或 @关键词 快速引用</span>` +
              (assets.length
                ? `<button type="button" class="al-btn al-btn-sm al-btn-quiet" data-al-batch-toggle="1">${ICONS.trash}<span>批量删除</span></button>`
                : '') +
              `</div></div>`;

          mainHtml = metaBarHtml + bodyContent;
        }

        const trashCount = Number(counts?.totalTrash) || 0;
        const prevScroll = modal.querySelector('.al-main')?.scrollTop || 0;
        modal.innerHTML =
          `<input type="file" accept="${IMAGE_TYPES.join(',')}" multiple hidden data-al-file-input="1" />` +
          `<header class="al-head">` +
          `<div class="al-brand"><span class="al-logo">${LIBRARY_SVG}</span><span>UI 资产库</span>${sharedWithDsh ? '<span class="al-shared-pill">DSH 共用</span>' : ''}</div>` +
          `<div class="al-toolbar">` +
          `<label class="al-search">${ICONS.search}<input class="al-raw-input" type="search" value="${esc(search)}" placeholder="搜索名称、标签、项目…" data-al-search="1" /></label>` +
          `<button type="button" class="al-btn" data-al-reviews>审阅</button>` +
          `<button type="button" class="al-btn al-btn-primary" data-al-import="1" ${progress ? 'disabled' : ''}>${ICONS.upload}<span>导入图片</span></button>` +
          `<button type="button" class="al-icon-btn" data-al-refresh="1" title="刷新">${ICONS.refresh}</button>` +
          `<button type="button" class="al-icon-btn" data-al-close="1" aria-label="关闭">${ICONS.close}</button>` +
          `</div>` +
          `</header>` +
          progHtml +
          scopeBarHtml +
          `<nav class="al-rail">${groupChipsHtml}` +
          `<div class="al-rail-right">` +
          `<button type="button" class="al-btn al-btn-quiet${trashViewOpen ? ' is-active-pill' : ''}" data-al-trash-open="1">${ICONS.trash}<span>回收站</span>${trashCount > 0 ? `<span class="al-seg-count">${trashCount}</span>` : ''}</button>` +
          `<button type="button" class="al-btn al-btn-quiet" data-al-new-group="1">${ICONS.plus}<span>新建分组</span></button>` +
          `</div>` +
          `${newGroupFormHtml}${removeGroupHtml}</nav>` +
          `<main class="al-main">${mainHtml}</main>` +
          (dragging ? `<div class="al-drop-overlay">${ICONS.upload}<strong>松开以存入资产库</strong></div>` : '');

        const mainEl = modal.querySelector('.al-main');
        if (mainEl && prevScroll > 0 && !selected) mainEl.scrollTop = prevScroll;

        const searchEl = modal.querySelector('[data-al-search]');
        if (activeSearch && searchEl) {
          searchEl.focus();
          if (typeof selStart === 'number') searchEl.setSelectionRange(selStart, selStart);
        }

        modal.querySelector('[data-al-reviews]')?.addEventListener('click', () => void review.open());
        const fileInput = modal.querySelector('[data-al-file-input]');
        fileInput?.addEventListener('change', (e) => {
          void importFiles(e.target.files);
          e.target.value = '';
        });
        modal.querySelectorAll('[data-al-import]').forEach((btn) => btn.addEventListener('click', () => fileInput?.click()));
        modal.querySelector('[data-al-close]')?.addEventListener('click', closeModal);
        modal.querySelector('[data-al-refresh]')?.addEventListener('click', () => {
          if (trashViewOpen) void refreshTrash();
          else void refreshList(true);
        });
        searchEl?.addEventListener('input', (e) => {
          search = e.target.value || '';
          selectedId = null;
          trashViewOpen = false;
          if (searchTimer) clearTimeout(searchTimer);
          searchTimer = setTimeout(() => void refreshList(true), 160);
        });

        modal.querySelectorAll('[data-al-scope]').forEach((btn) => {
          btn.addEventListener('click', () => {
            scopeMode = btn.getAttribute('data-al-scope') || 'all';
            selectedId = null;
            trashViewOpen = false;
            batchDeleteConfirm = false;
            void refreshList(true);
          });
        });
        modal.querySelectorAll('[data-al-kind]').forEach((btn) => {
          btn.addEventListener('click', () => {
            kindFilter = btn.getAttribute('data-al-kind') || 'all';
            selectedId = null;
            trashViewOpen = false;
            batchDeleteConfirm = false;
            void refreshList(true);
          });
        });
        modal.querySelectorAll('[data-al-dmode]').forEach((btn) => {
          btn.addEventListener('click', () => {
            detailViewMode = btn.getAttribute('data-al-dmode') || 'preview';
            renderModal();
          });
        });

        modal.querySelectorAll('[data-al-col]').forEach((btn) => {
          btn.addEventListener('click', () => {
            collectionId = btn.getAttribute('data-al-col') || '';
            selectedId = null;
            trashViewOpen = false;
            batchDeleteConfirm = false;
            void refreshList(true);
          });
        });
        modal.querySelectorAll('[data-al-col-del]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const cid = btn.getAttribute('data-al-col-del');
            removeGroup = collections.find((c) => c.id === cid) || null;
            renderModal();
          });
        });
        modal.querySelector('[data-al-col-del-cancel]')?.addEventListener('click', () => {
          removeGroup = null;
          renderModal();
        });
        modal.querySelector('[data-al-col-del-confirm]')?.addEventListener('click', async (e) => {
          const cid = e.currentTarget.getAttribute('data-al-col-del-confirm');
          const res = await callAsset({ action: 'collection.remove', id: cid });
          if (res?.ok) {
            removeGroup = null;
            if (collectionId === cid) collectionId = '';
            showToast('分组已删除', 'ok');
            await refreshList(true);
          } else {
            showToast(res?.error || '删除失败', 'error');
          }
        });

        modal.querySelector('[data-al-new-group]')?.addEventListener('click', () => {
          createGroupOpen = !createGroupOpen;
          renderModal();
          modal.querySelector('[data-al-new-group-input]')?.focus();
        });
        modal.querySelector('[data-al-new-group-cancel]')?.addEventListener('click', () => {
          createGroupOpen = false;
          renderModal();
        });
        modal.querySelector('[data-al-new-group-form]')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const val = (modal.querySelector('[data-al-new-group-input]')?.value || '').trim();
          if (!val) return;
          const res = await callAsset({ action: 'collection.create', name: val });
          if (res?.ok) {
            createGroupOpen = false;
            showToast('分组已创建', 'ok');
            await refreshList(true);
          } else {
            showToast(res?.error || '创建失败', 'error');
          }
        });

        modal.querySelectorAll('[data-al-select]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const aid = btn.getAttribute('data-al-select');
            if (!aid) return;
            if (batchMode) {
              if (batchSelectedIds.has(aid)) batchSelectedIds.delete(aid);
              else batchSelectedIds.add(aid);
              batchDeleteConfirm = false;
              renderModal();
              return;
            }
            void selectDetailAsset(aid);
          });
        });
        modal.querySelector('[data-al-batch-toggle]')?.addEventListener('click', () => {
          batchMode = !batchMode;
          batchSelectedIds.clear();
          batchDeleteConfirm = false;
          cardDeleteConfirmId = null;
          renderModal();
        });
        modal.querySelector('[data-al-batch-select-all]')?.addEventListener('click', () => {
          const allSelected = assets.length > 0 && assets.every((a) => batchSelectedIds.has(a.id));
          if (allSelected) {
            batchSelectedIds.clear();
          } else {
            for (const a of assets) batchSelectedIds.add(a.id);
          }
          batchDeleteConfirm = false;
          renderModal();
        });
        modal.querySelector('[data-al-batch-del]')?.addEventListener('click', () => {
          if (batchSelectedIds.size === 0) return;
          batchDeleteConfirm = true;
          renderModal();
        });
        modal.querySelector('[data-al-batch-del-cancel]')?.addEventListener('click', () => {
          batchDeleteConfirm = false;
          renderModal();
        });
        modal.querySelector('[data-al-batch-del-confirm]')?.addEventListener('click', async () => {
          const ids = Array.from(batchSelectedIds);
          if (!ids.length || busy) return;
          busy = true;
          renderModal();
          let removedCount = 0;
          let errMsg = '';
          const res = await callAsset({ action: 'removeBatch', ids });
          if (res?.ok) {
            removedCount = Number(res.removedCount) || 0;
          } else if (/未知的资产库操作/.test(String(res?.error || ''))) {
            // 兼容旧版尚未重启的守护进程：自动回退为逐条移出
            for (const id of ids) {
              const r = await callAsset({ action: 'remove', id });
              if (r?.ok) removedCount += 1;
            }
          } else {
            errMsg = res?.error || '批量删除失败';
          }
          busy = false;
          batchDeleteConfirm = false;
          if (removedCount > 0) {
            batchSelectedIds.clear();
            batchMode = false;
            showToast(`已将 ${removedCount} 项移到回收站`, 'ok');
            await refreshList(true);
          } else {
            renderModal();
            showToast(errMsg || '批量删除失败', 'error');
          }
        });
        modal.querySelector('[data-al-trash-open]')?.addEventListener('click', () => {
          if (trashViewOpen) {
            trashViewOpen = false;
            emptyTrashConfirm = false;
            void refreshList(true);
            return;
          }
          trashViewOpen = true;
          selectedId = null;
          batchMode = false;
          batchSelectedIds.clear();
          batchDeleteConfirm = false;
          emptyTrashConfirm = false;
          void refreshTrash();
        });
        modal.querySelector('[data-al-trash-back]')?.addEventListener('click', () => {
          trashViewOpen = false;
          emptyTrashConfirm = false;
          void refreshList(true);
        });
        modal.querySelector('[data-al-trash-empty]')?.addEventListener('click', () => {
          if (!trashItems.length) return;
          emptyTrashConfirm = true;
          renderModal();
        });
        modal.querySelector('[data-al-trash-empty-cancel]')?.addEventListener('click', () => {
          emptyTrashConfirm = false;
          renderModal();
        });
        modal.querySelector('[data-al-trash-empty-confirm]')?.addEventListener('click', async () => {
          if (busy) return;
          busy = true;
          renderModal();
          const res = await callAsset({ action: 'trash.empty' });
          busy = false;
          emptyTrashConfirm = false;
          if (res?.ok) {
            showToast(`已清空回收站（释放 ${formatAssetBytes(res.freedBytes || 0)}）`, 'ok');
            await refreshTrash();
          } else {
            renderModal();
            showToast(res?.error || '清空回收站失败', 'error');
          }
        });
        modal.querySelectorAll('[data-al-trash-restore]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            if (busy) return;
            const aid = btn.getAttribute('data-al-trash-restore');
            busy = true;
            renderModal();
            const res = await callAsset({ action: 'trash.restore', id: aid });
            busy = false;
            if (res?.ok) {
              showToast('已从回收站还原到资产库', 'ok');
              await refreshTrash();
            } else {
              renderModal();
              showToast(res?.error || '还原失败', 'error');
            }
          });
        });
        modal.querySelectorAll('[data-al-trash-purge]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            if (busy) return;
            const aid = btn.getAttribute('data-al-trash-purge');
            busy = true;
            renderModal();
            const res = await callAsset({ action: 'trash.purge', id: aid });
            busy = false;
            if (res?.ok) {
              showToast('已彻底删除', 'ok');
              await refreshTrash();
            } else {
              renderModal();
              showToast(res?.error || '彻底删除失败', 'error');
            }
          });
        });
        modal.querySelector('[data-al-back]')?.addEventListener('click', () => {
          selectedId = null;
          deleteConfirm = false;
          renderModal();
        });
        modal.querySelectorAll('[data-al-preview]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const item = assets.find((a) => a.id === btn.getAttribute('data-al-preview'));
            if (item) openLightbox(item);
          });
        });
        modal.querySelectorAll('[data-al-copy]').forEach((btn) => {
          btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const aid = btn.getAttribute('data-al-copy');
            const res = await callAsset({ action: 'read', id: aid });
            if (res?.ok && typeof res.text === 'string') {
              await copyTextClipboard(res.text);
              showToast(`已复制 ${res.name}`, 'ok');
            }
          });
        });
        modal.querySelectorAll('[data-al-attach]').forEach((btn) => {
          btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const item = assets.find((a) => a.id === btn.getAttribute('data-al-attach'));
            if (!item) return;
            const wasOverBoard = overBoard;
            closeModal();
            const attached = await attachAssetToComposer(item);
            if (attached && wasOverBoard) {
              window.__ag_project_board_api?.close?.();
            }
          });
        });
        modal.querySelector('[data-al-set-project]')?.addEventListener('click', async (e) => {
          if (!selected) return;
          const targetPid = e.currentTarget.getAttribute('data-al-set-project') || '';
          const res = await callAsset({
            action: 'update',
            id: selected.id,
            projectId: targetPid,
            projectName: targetPid ? proj.projectName : ''
          });
          if (res?.ok) {
            showToast(targetPid ? `已归属项目「${proj.projectName}」` : '已转为跨项目共用', 'ok');
            await refreshList(true);
          }
        });
        modal.querySelector('[data-al-more]')?.addEventListener('click', () => void refreshList(false));

        modal.querySelector('[data-al-edit-form]')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const aid = form.getAttribute('data-al-edit-form');
          const fd = new FormData(form);
          const nextName = String(fd.get('name') || '').trim();
          const nextTags = String(fd.get('tags') || '').split(/[,，]/).map((t) => t.trim()).filter(Boolean);
          const nextCols = fd.getAll('collectionIds').map(String);
          busy = true;
          renderModal();
          const res = await callAsset({ action: 'update', id: aid, name: nextName, tags: nextTags, collectionIds: nextCols });
          busy = false;
          if (res?.ok) {
            showToast('更改已保存', 'ok');
            await refreshList(true);
          } else {
            renderModal();
            showToast(res?.error || '保存失败', 'error');
          }
        });

        modal.querySelectorAll('[data-al-del]').forEach((btn) => {
          btn.addEventListener('click', () => {
            deleteConfirm = true;
            renderModal();
          });
        });
        modal.querySelector('[data-al-del-cancel]')?.addEventListener('click', () => {
          deleteConfirm = false;
          renderModal();
        });
        modal.querySelector('[data-al-del-confirm]')?.addEventListener('click', async (e) => {
          const aid = e.currentTarget.getAttribute('data-al-del-confirm');
          const res = await callAsset({ action: 'remove', id: aid });
          if (res?.ok) {
            selectedId = null;
            deleteConfirm = false;
            showToast('已移到回收站', 'ok');
            await refreshList(true);
          } else {
            showToast(res?.error || '移出失败', 'error');
          }
        });

        modal.querySelectorAll('[data-al-card-del]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const aid = btn.getAttribute('data-al-card-del');
            cardDeleteConfirmId = aid;
            if (cardDeleteConfirmTimer) clearTimeout(cardDeleteConfirmTimer);
            cardDeleteConfirmTimer = setTimeout(() => {
              if (cardDeleteConfirmId === aid) {
                cardDeleteConfirmId = null;
                renderModal();
              }
            }, 4000);
            renderModal();
          });
        });
        modal.querySelectorAll('[data-al-card-del-cancel]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (cardDeleteConfirmTimer) clearTimeout(cardDeleteConfirmTimer);
            cardDeleteConfirmId = null;
            renderModal();
          });
        });
        modal.querySelectorAll('[data-al-card-del-confirm]').forEach((btn) => {
          btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const aid = btn.getAttribute('data-al-card-del-confirm');
            if (cardDeleteConfirmTimer) clearTimeout(cardDeleteConfirmTimer);
            cardDeleteConfirmId = null;
            const res = await callAsset({ action: 'remove', id: aid });
            if (res?.ok) {
              showToast('已移到回收站', 'ok');
              await refreshList(true);
            } else {
              renderModal();
              showToast(res?.error || '移出失败', 'error');
            }
          });
        });

        bindLazyImages(modal);
      }

      function openModal(opts = null) {
        if (disposed) return;
        closeMentionUi();
        if (opts && typeof opts === 'object' && opts.projectId) {
          overrideProject = {
            projectId: String(opts.projectId),
            projectName: String(opts.projectName || opts.projectId.slice(0, 8))
          };
          overBoard = Boolean(opts.overBoard);
          scopeMode = 'project';
          kindFilter = 'all';
          collectionId = '';
          search = '';
        } else {
          overrideProject = null;
          overBoard = false;
        }
        isOpen = true;
        selectedId = null;
        deleteConfirm = false;
        batchMode = false;
        batchSelectedIds.clear();
        batchDeleteConfirm = false;
        trashViewOpen = false;
        emptyTrashConfirm = false;
        const bd = ensureBackdrop();
        if (bd) {
          if (overBoard) bd.setAttribute('data-over-board', 'true');
          else bd.removeAttribute('data-over-board');
          bd.setAttribute('data-open', 'true');
          bd.querySelector(`#${MODAL_ID}`)?.setAttribute('role', 'dialog');
        }
        renderModal();
        void refreshList(true);
      }

      function closeModal() {
        review.stop();
        isOpen = false;
        overrideProject = null;
        overBoard = false;
        cardDeleteConfirmId = null;
        batchMode = false;
        batchSelectedIds.clear();
        batchDeleteConfirm = false;
        trashViewOpen = false;
        emptyTrashConfirm = false;
        if (cardDeleteConfirmTimer) clearTimeout(cardDeleteConfirmTimer);
        dragDepth = 0;
        dragging = false;
        closeLightbox();
        const bd = document.getElementById(BACKDROP_ID);
        if (bd) {
          bd.removeAttribute('data-over-board');
          bd.setAttribute('data-open', 'false');
          bd.querySelector(`#${MODAL_ID}`)?.removeAttribute('role');
        }
      }

      function toggleModal() {
        if (isOpen) closeModal();
        else openModal();
      }

      function updateSidebarRowCount(projCount, allCount) {
        window.__ag_al_last_counts = {
          totalAll: Number(allCount) || 0,
          totalProject: Number(projCount) || 0,
          totalGlobal: Number(counts?.totalGlobal) || 0
        };
        const countEl = document.querySelector(`#${SIDEBAR_ROW_ID} .al-sb-count`);
        if (!countEl) return;
        const proj = resolveActiveProject();
        if (proj.projectId && Number(projCount) > 0) {
          countEl.textContent = `${projCount}`;
        } else {
          countEl.textContent = Number(allCount) > 0 ? String(allCount) : '';
        }
      }

      function refreshBadgeInfo() {
        const proj = resolveActiveProject();
        return callAsset({ action: 'info', projectId: proj.projectId || null }).then((res) => {
          if (!disposed && res?.ok) {
            sharedWithDsh = Boolean(res.sharedWithDsh);
            counts = res.counts || counts;
            total = Number(res.total) || 0;
            updateSidebarRowCount(counts.totalProject, counts.totalAll);
          }
        });
      }

      function syncSidebarRow() {
        if (disposed) return;
        const sidebar = findConversationSidebar();
        let row = document.getElementById(SIDEBAR_ROW_ID);
        if (!sidebar) {
          if (row && !isConversationSidebarStructure(row.parentElement)) row.remove();
          return;
        }
        if (!row) {
          row = document.createElement('button');
          row.id = SIDEBAR_ROW_ID;
          row.type = 'button';
          row.setAttribute('data-ag-i18n-exclude', 'true');
          row.title = `项目 UI 资产库 (${SHORTCUT_LABEL} · 输入 @@)`;
          row.innerHTML =
            `<span class="al-sb-left">${LIBRARY_SVG}<span>UI 资产库</span></span>` +
            `<span class="al-sb-count"></span>`;
          row.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleModal();
          });
          const countEl = row.querySelector('.al-sb-count');
          if (countEl) {
            const proj = resolveActiveProject();
            countEl.textContent =
              proj.projectId && Number(counts.totalProject) > 0
                ? `${counts.totalProject}`
                : Number(counts.totalAll) > 0
                  ? String(counts.totalAll)
                  : '';
          }
        }
        const sbHeader = document.getElementById('isdou-t3-sidebar-header');
        const scrollArea = findSidebarScrollArea(sidebar);
        if (sbHeader && sbHeader.parentElement === sidebar) {
          if (row.previousElementSibling !== sbHeader) sbHeader.insertAdjacentElement('afterend', row);
        } else if (scrollArea && scrollArea.parentElement === sidebar) {
          if (row.nextElementSibling !== scrollArea) sidebar.insertBefore(row, scrollArea);
        } else if (row.parentElement !== sidebar || sidebar.firstElementChild !== row) {
          sidebar.prepend(row);
        }
      }

      function syncTurnSaveButtons() {
        const toolbars = document.querySelectorAll('[data-testid="cascade-system-message-toolbar"]');
        for (const tb of toolbars) {
          if (tb.closest('[data-testid="side-question-panel"], [class*="side-question"]')) continue;
          const btnGroup = tb.querySelector('.flex.shrink-0.items-center') || tb.querySelector(':scope > div.flex-wrap');
          if (!btnGroup || btnGroup.querySelector(`.${TURN_BTN_CLS}`)) continue;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = TURN_BTN_CLS;
          btn.setAttribute('data-ag-i18n-exclude', 'true');
          btn.setAttribute('aria-label', '将本条产出存入项目资产库');
          btn.title = '存入项目资产库';
          btn.innerHTML = ICONS.bookmark;
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const turnRoot = tb.parentElement;
            const mdEl =
              turnRoot?.querySelector('[data-markdown-root], .markdown, .prose') ||
              tb.previousElementSibling?.querySelector?.('[data-markdown-root], .markdown, .prose') ||
              tb.previousElementSibling;
            const raw = mdEl?.innerText || mdEl?.textContent || '';
            void captureDeliverableText(raw, 'markdown');
          });
          btnGroup.appendChild(btn);
        }
      }

      function ensureHoverPill(id, label, onClick) {
        let btn = document.getElementById(id);
        if (!btn && document.body) {
          btn = document.createElement('button');
          btn.id = id;
          btn.type = 'button';
          btn.setAttribute('data-ag-i18n-exclude', 'true');
          btn.textContent = label;
          btn.addEventListener('mouseenter', () => {
            if (hoverHideTimer) clearTimeout(hoverHideTimer);
          });
          btn.addEventListener('mouseleave', () => scheduleHideHoverPills());
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            onClick();
          });
          document.body.appendChild(btn);
        }
        return btn;
      }

      function hideHoverPillsNow() {
        if (hoverHideTimer) {
          clearTimeout(hoverHideTimer);
          hoverHideTimer = 0;
        }
        hoverImgTarget = null;
        hoverPreTarget = null;
        document.getElementById(IMG_HOVER_ID)?.setAttribute('data-visible', 'false');
        document.getElementById(PRE_HOVER_ID)?.setAttribute('data-visible', 'false');
      }

      function scheduleHideHoverPills() {
        if (hoverHideTimer) clearTimeout(hoverHideTimer);
        hoverHideTimer = setTimeout(hideHoverPillsNow, 180);
      }

      /** 计算目标元素在对话滚动容器与顶栏下方真正可见的矩形区域，防止滚出顶栏后悬浮胶囊漂浮到标题栏上 */
      function getHoverVisibleBounds(el, targetRect) {
        if (!el || !targetRect) return null;
        const winW = window.innerWidth || 1280;
        const winH = window.innerHeight || 720;
        let clipTop = 0;
        let clipBottom = winH;
        let clipLeft = 0;
        let clipRight = winW;

        let cur = el.parentElement;
        while (cur && cur !== document.body && cur !== document.documentElement) {
          const cs = getComputedStyle(cur);
          const isContainer =
            cur.matches?.('[data-testid="conversation-view"], [data-main-content-body], [data-side-panel-body]') ||
            /auto|scroll|hidden|clip/.test(cs.overflowY || '') ||
            /auto|scroll|hidden|clip/.test(cs.overflowX || '');
          if (isContainer) {
            const cr = cur.getBoundingClientRect();
            if (cr.width > 0 && cr.height > 0) {
              clipTop = Math.max(clipTop, cr.top);
              clipBottom = Math.min(clipBottom, cr.bottom);
              clipLeft = Math.max(clipLeft, cr.left);
              clipRight = Math.min(clipRight, cr.right);
            }
          }
          cur = cur.parentElement;
        }

        // 若顶部存在主内容顶栏或 Windows 横向标题栏，进一步将上界压到其底边之下
        const topBars = document.querySelectorAll(
          `[data-main-content-header="true"], .bg-sidebar:not([${SIDEBAR_CONV_ATTR}="1"]):not([data-testid="settings-sidebar"])`
        );
        for (const bar of topBars) {
          const br = bar.getBoundingClientRect();
          if (br.width <= 0 || br.height <= 0 || br.height >= 96) continue;
          if (br.left >= targetRect.right || br.right <= targetRect.left) continue;
          if (br.top <= clipTop + 16 && br.bottom > clipTop) {
            clipTop = Math.max(clipTop, Math.ceil(br.bottom));
          }
        }

        const visTop = Math.max(targetRect.top, clipTop);
        const visBottom = Math.min(targetRect.bottom, clipBottom);
        const visLeft = Math.max(targetRect.left, clipLeft);
        const visRight = Math.min(targetRect.right, clipRight);
        if (visBottom - visTop < 32 || visRight - visLeft < 96) return null;
        return { visTop, visBottom, visLeft, visRight };
      }

      function onConversationHover(e) {
        if (disposed || isOpen) return;
        const target = e.target;
        if (!target || typeof target.closest !== 'function') return;
        if (target.closest(`#${IMG_HOVER_ID}, #${PRE_HOVER_ID}, #isdou-assetlib-modal, #isdou-modmgr-modal`)) return;

        const img = target.tagName === 'IMG' ? target : null;
        if (img && img.closest('[data-testid="conversation-view"], [data-markdown-root], .markdown, .prose, .agy-user-bubble')) {
          const src = img.currentSrc || img.src || '';
          const r = img.getBoundingClientRect();
          if (!src.includes('/symbols-icons/') && r.width >= 48 && r.height >= 48) {
            const bounds = getHoverVisibleBounds(img, r);
            if (!bounds) {
              hideHoverPillsNow();
              return;
            }
            if (hoverHideTimer) clearTimeout(hoverHideTimer);
            hoverImgTarget = img;
            const pill = ensureHoverPill(IMG_HOVER_ID, '+ 存入项目库', () => {
              if (hoverImgTarget) void captureImageElement(hoverImgTarget);
            });
            if (pill) {
              const top = Math.min(bounds.visBottom - 30, Math.max(bounds.visTop + 6, Math.round(r.top + 8)));
              const left = Math.min(bounds.visRight - 102, Math.max(bounds.visLeft + 8, Math.round(r.right - 96)));
              pill.style.top = `${Math.round(top)}px`;
              pill.style.left = `${Math.round(left)}px`;
              pill.setAttribute('data-visible', 'true');
            }
            return;
          }
        }

        const pre = target.closest('[data-markdown-root] pre, .markdown pre, .prose pre');
        if (pre && (pre.textContent || '').trim().length >= 20) {
          const r = pre.getBoundingClientRect();
          const bounds = getHoverVisibleBounds(pre, r);
          if (!bounds) {
            hideHoverPillsNow();
            return;
          }
          if (hoverHideTimer) clearTimeout(hoverHideTimer);
          hoverPreTarget = pre;
          const pill = ensureHoverPill(PRE_HOVER_ID, '存为项目资产', () => {
            if (!hoverPreTarget) return;
            const codeEl = hoverPreTarget.querySelector('code');
            const cls = codeEl?.className || hoverPreTarget.className || '';
            const langMatch = cls.match(/language-([a-z0-9_-]+)/i);
            void captureDeliverableText(hoverPreTarget.textContent || '', langMatch ? langMatch[1] : '');
          });
          if (pill) {
            const top = Math.min(bounds.visBottom - 30, Math.max(bounds.visTop + 6, Math.round(r.top + 6)));
            const left = Math.min(bounds.visRight - 110, Math.max(bounds.visLeft + 8, Math.round(r.left + 10)));
            pill.style.top = `${Math.round(top)}px`;
            pill.style.left = `${Math.round(left)}px`;
            pill.setAttribute('data-visible', 'true');
          }
          return;
        }

        if (hoverImgTarget || hoverPreTarget) {
          scheduleHideHoverPills();
        }
      }

      function syncComposerButton() {
        if (disposed) return;
        syncSidebarRow();
        syncTurnSaveButtons();
        const boxes = document.querySelectorAll('#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer');
        for (const box of boxes) {
          const ctxBtn = box.querySelector('button[aria-label="添加上下文"], button[aria-label="添加内容"], button[aria-label*="上下文"], button[aria-label*="context" i]');
          const host = ctxBtn?.parentElement;
          if (!host) continue;
          let btn = host.querySelector(`#${COMPOSER_BTN_ID}`);
          if (!btn) {
            btn = document.createElement('button');
            btn.id = COMPOSER_BTN_ID;
            btn.type = 'button';
            btn.setAttribute('data-ag-i18n-exclude', 'true');
            btn.title = `UI 资产库 (${SHORTCUT_LABEL} · 输入 @@)`;
            btn.setAttribute('aria-label', '打开 UI 资产库');
            btn.innerHTML = LIBRARY_SVG;
            btn.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
              openModal();
            });
            if (ctxBtn.nextSibling) host.insertBefore(btn, ctxBtn.nextSibling);
            else host.appendChild(btn);
          }
        }
      }

      function onDocKeyDown(e) {
        if (document.querySelector("dialog.rv-zoom[open]")) return;
        if (e.isComposing) return;
        if (lightboxAsset && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeLightbox();
          return;
        }
        if (isOpen && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeModal();
          return;
        }
        if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyA') {
          e.preventDefault();
          e.stopPropagation();
          toggleModal();
          return;
        }

        if (activeMention && !isOpen) {
          if (activeMention.mode === 'exclusive') {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              closeMentionUi();
              return;
            }
            if (activeMention.items.length > 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault();
              e.stopPropagation();
              const n = activeMention.items.length;
              activeMention.activeIndex = (activeMention.activeIndex + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
              renderMentionUi();
              return;
            }
            if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
              e.preventDefault();
              e.stopPropagation();
              const ed = activeMention.editor;
              const len = activeMention.triggerText.length;
              const chosen = activeMention.items[activeMention.activeIndex];
              closeMentionUi();
              if (chosen) void attachAssetToComposer(chosen, ed, len);
              else {
                removeMentionSpanBeforeCaret(ed, len);
                openModal();
              }
              return;
            }
          } else if (activeMention.mode === 'passive') {
            if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && /^Digit[1-5]$/.test(e.code)) {
              const idx = Number(e.code.slice(5)) - 1;
              const chosen = activeMention.items[idx];
              if (chosen) {
                e.preventDefault();
                e.stopPropagation();
                const ed = activeMention.editor;
                const len = activeMention.triggerText.length;
                closeMentionUi();
                void attachAssetToComposer(chosen, ed, len);
                return;
              }
            }
          }
        }
      }

      function onDocPaste(e) {
        if (!isOpen || disposed) return;
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
        const items = Array.from(e.clipboardData?.items || []);
        const imageFiles = items
          .filter((it) => it.kind === 'file' && IMAGE_TYPES.includes(it.type))
          .map((it) => it.getAsFile())
          .filter(Boolean);
        if (imageFiles.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          void importFiles(imageFiles);
        }
      }

      function onEditorActivity(e) {
        const target = e.target;
        if (target && target.closest && target.closest('[data-lexical-editor="true"]')) {
          scheduleMentionCheck();
        }
      }

      function onDocSelectionChange() {
        const activeEl = document.activeElement;
        if (activeEl && activeEl.closest && activeEl.closest('[data-lexical-editor="true"]')) {
          scheduleMentionCheck();
        } else if (activeMention) {
          closeMentionUi();
        }
      }

      if (document.body) {
        syncComposerButton();
        void refreshBadgeInfo();
        composerObs = new MutationObserver(() => {
          if (composerSyncTimer) clearTimeout(composerSyncTimer);
          composerSyncTimer = setTimeout(syncComposerButton, 120);
        });
        composerObs.observe(document.body, { childList: true, subtree: true });
      }

      document.addEventListener('keydown', onDocKeyDown, true);
      document.addEventListener('paste', onDocPaste, true);
      document.addEventListener('input', onEditorActivity, true);
      document.addEventListener('keyup', onEditorActivity, true);
      document.addEventListener('selectionchange', onDocSelectionChange);
      document.addEventListener('mouseover', onConversationHover, true);
      document.addEventListener('scroll', hideHoverPillsNow, true);

      review.discover(document);
      const reviewObserver = new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) {
          review.discover(node.closest?.('pre') || node.parentElement?.closest('pre') || node);
        }
      });
      if (document.body) reviewObserver.observe(document.body, {subtree:true,childList:true});
      setTimeout(() => { if (!disposed) review.resume(); }, 350);
      window.__isdouAssetLibrary = {
        open: openModal,
        close: closeModal,
        toggle: toggleModal
      };

      window.__ag_cleanup_fns.push(() => {
        disposed = true;
        reviewObserver.disconnect();
        review.destroy();
        if (searchTimer) clearTimeout(searchTimer);
        if (mentionTimer) clearTimeout(mentionTimer);
        if (composerSyncTimer) clearTimeout(composerSyncTimer);
        if (hoverHideTimer) clearTimeout(hoverHideTimer);
        if (cardDeleteConfirmTimer) clearTimeout(cardDeleteConfirmTimer);
        if (composerObs) composerObs.disconnect();
        if (thumbObserver) thumbObserver.disconnect();
        thumbCache.clear();
        thumbPromises.clear();
        document.removeEventListener('keydown', onDocKeyDown, true);
        document.removeEventListener('paste', onDocPaste, true);
        document.removeEventListener('input', onEditorActivity, true);
        document.removeEventListener('keyup', onEditorActivity, true);
        document.removeEventListener('selectionchange', onDocSelectionChange);
        document.removeEventListener('mouseover', onConversationHover, true);
        document.removeEventListener('scroll', hideHoverPillsNow, true);
        document.getElementById(SIDEBAR_ROW_ID)?.remove();
        document.getElementById(IMG_HOVER_ID)?.remove();
        document.getElementById(PRE_HOVER_ID)?.remove();
        document.querySelectorAll(`.${TURN_BTN_CLS}, #${COMPOSER_BTN_ID}`).forEach((el) => el.remove());
        document.getElementById(BACKDROP_ID)?.remove();
        document.getElementById(LIGHTBOX_ID)?.remove();
        document.getElementById(MENTION_ID)?.remove();
        document.getElementById(STRIP_ID)?.remove();
        delete window.__ag_on_asset_response;
        delete window.__isdouAssetLibrary;
      });
    })();
  }
