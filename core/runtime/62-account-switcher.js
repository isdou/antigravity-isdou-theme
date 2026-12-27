/**
 * Part 62: 原生一键切换账号与多会员配额快照（方案 A）
 *
 * - 直接调用 Antigravity 内置 authService.loginWithRedirect（RE_SIGN_IN 流程），免去手动登出与进入设置页
 * - 在 `Authenticating...`（[data-testid="feature-banner"]）与配额浮窗中内置「重新打开 / 复制链接 / 授权码 / 取消」操作，避免关闭浏览器后死等卡死
 * - 通过守护进程持久化非敏感展示元数据（邮箱、套餐名、剩余配额%、重置时间），避免 Antigravity 每次重启更换随机端口导致 localStorage 丢失，绝不接触凭据或 Token
 * - 切回窗口自动节流刷新 UserStatus，并派发 `isdou:account-switched` 联动配额浮窗与续跑条
 */
  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.accountSwitcher !== false) {
    (() => {
      const STORAGE_KEY = 'isdou.accountSnapshotsV1';
      const TOAST_ID = 'isdou-drop-toast';
      const BANNER_ACTIONS_ID = 'isdou-auth-banner-actions';
      const API_KEY_BAR_ID = 'isdou-api-key-mode-bar';
      const MAX_ACCOUNTS = 10;
      const SWITCH_LOCK_TIMEOUT_MS = 45000;
      const FOCUS_REFRESH_THROTTLE_MS = 3000;

      let cachedCloudCodeService = null;
      let cachedStore = null;
      let disposed = false;
      let isSwitching = false;
      let switchLockTimer = 0;
      let toastTimer = 0;
      let pollTimer = 0;
      let lastFocusRefreshAt = 0;
      let cachedAuthUrl = '';
      let cachedAuthMode = 'none';
      let lastTargetEmail = '';
      let authCodePanelOpen = false;
      let watchedAuthService = null;
      let unsubLoginSession = null;

      function getFiber(el) {
        if (!el) return null;
        const key = Object.keys(el).find(
          (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
        );
        return key ? el[key] : null;
      }

      function scanFiberTree(matcher) {
        const anchors = [
          document.querySelector('.surface-composer'),
          document.querySelector('[data-testid="feature-banner"]'),
          document.querySelector('[data-testid="sidebar-add-project-button"]'),
          document.getElementById('root')?.firstElementChild,
          document.getElementById('root')
        ];

        for (const anchor of anchors) {
          let cur = getFiber(anchor);
          let guard = 0;
          while (cur && guard++ < 80) {
            const hit = matcher(cur);
            if (hit) return hit;
            cur = cur.return;
          }
        }

        const rootEl = document.getElementById('root');
        const start = getFiber(rootEl) || getFiber(rootEl?.firstElementChild);
        if (!start) return null;
        const queue = [start];
        let visited = 0;
        while (queue.length > 0 && visited++ < 800) {
          const node = queue.shift();
          if (!node) continue;
          const hit = matcher(node);
          if (hit) return hit;
          if (node.child) queue.push(node.child);
          if (node.sibling) queue.push(node.sibling);
        }
        return null;
      }

      function findAuthService() {
        const as = scanFiberTree((fiber) => {
          let dep = fiber.dependencies?.firstContext;
          while (dep) {
            const candidate = dep.memoizedValue?.core?.authService;
            if (
              candidate &&
              typeof candidate.loginWithRedirect === 'function' &&
              typeof candidate.logout === 'function'
            ) {
              return candidate;
            }
            dep = dep.next;
          }
          return null;
        });
        if (as && as !== watchedAuthService) {
          attachSessionWatcher(as);
        }
        return as;
      }

      function attachSessionWatcher(as) {
        if (unsubLoginSession) {
          try {
            unsubLoginSession.dispose?.();
          } catch {}
          unsubLoginSession = null;
        }
        watchedAuthService = as;
        if (as && typeof as.onDidChangeLoginSession === 'function') {
          try {
            // 订阅一次可激活 Antigravity 内置 Clb sessionTracker 轮询 authUrl
            unsubLoginSession = as.onDidChangeLoginSession((snap) => {
              if (snap && snap.active) {
                if (snap.authUrl) cachedAuthUrl = snap.authUrl;
                if (snap.mode) cachedAuthMode = snap.mode;
              } else if (snap && !snap.active && as._authState?.state !== 'validatingLogin') {
                cachedAuthUrl = '';
                cachedAuthMode = 'none';
                authCodePanelOpen = false;
              }
              syncAuthBanner();
              window.dispatchEvent(new CustomEvent('isdou:account-switched'));
            });
          } catch {}
        }
      }

      function findCloudCodeService() {
        if (
          cachedCloudCodeService &&
          typeof cachedCloudCodeService.getGeminiApiKeyStatus === 'function' &&
          typeof cachedCloudCodeService.setGeminiApiKey === 'function'
        ) {
          return cachedCloudCodeService;
        }
        const svc = scanFiberTree((fiber) => {
          let dep = fiber.dependencies?.firstContext;
          while (dep) {
            const candidate = dep.memoizedValue?.core?.cloudCodeService;
            if (
              candidate &&
              typeof candidate.getGeminiApiKeyStatus === 'function' &&
              typeof candidate.setGeminiApiKey === 'function'
            ) {
              return candidate;
            }
            dep = dep.next;
          }
          return null;
        });
        if (svc) cachedCloudCodeService = svc;
        return cachedCloudCodeService;
      }

      function findReduxStore() {
        if (cachedStore && typeof cachedStore.getState === 'function') return cachedStore;
        const store = scanFiberTree((fiber) => {
          let dep = fiber.dependencies?.firstContext;
          while (dep) {
            const st = dep.memoizedValue?.store;
            if (st && typeof st.getState === 'function') return st;
            dep = dep.next;
          }
          return null;
        });
        if (store) cachedStore = store;
        return cachedStore;
      }

      function showAccountToast(text, tone = 'info') {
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
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
          toast.classList.remove('is-visible');
        }, 2800);
      }

      async function copyTextSafe(text) {
        if (!text) return false;
        try {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
          }
        } catch {}
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
          document.body.appendChild(ta);
          ta.select();
          const ok = document.execCommand('copy');
          ta.remove();
          return ok;
        } catch {
          return false;
        }
      }

      function openUrlExternally(url) {
        if (!url) return false;
        try {
          if (typeof window.electronNative?.openExternal === 'function') {
            window.electronNative.openExternal(url);
            return true;
          }
        } catch {}
        try {
          const w = window.open(url, '_blank', 'noopener,noreferrer');
          return Boolean(w);
        } catch {
          return false;
        }
      }

      function readLocalSnapshotsMap() {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (!raw) return {};
          const parsed = JSON.parse(raw);
          return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
          return {};
        }
      }

      function writeLocalSnapshotsMap(map) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
        } catch {}
      }

      let snapshotsMap = readLocalSnapshotsMap();
      let snapshotRevision = -1;
      let snapshotSeq = 0;
      const snapshotPending = new Map();
      let legacySnapshots = Object.values(snapshotsMap).filter(
        (item) => item && typeof item.email === 'string' && item.email.trim()
      );

      window.__ag_on_account_snapshots = (reqId, reply) => {
        if (disposed) return;
        const finish = reqId ? snapshotPending.get(reqId) : null;
        if (reply?.ok && finish) legacySnapshots = [];
        try {
          if (
            reply?.ok &&
            Number.isSafeInteger(reply.revision) &&
            reply.revision > snapshotRevision &&
            Array.isArray(reply.items)
          ) {
            const next = {};
            for (const item of reply.items) {
              if (item && typeof item.email === 'string' && item.email.trim()) {
                next[item.email.trim()] = {
                  email: item.email.trim(),
                  tier: typeof item.tier === 'string' ? item.tier : '',
                  pct: typeof item.pct === 'number' && Number.isFinite(item.pct) ? item.pct : null,
                  resetSec: typeof item.resetSec === 'number' && item.resetSec > 0 ? item.resetSec : 0,
                  updatedAt: typeof item.updatedAt === 'number' && item.updatedAt > 0 ? item.updatedAt : 0
                };
              }
            }
            snapshotsMap = next;
            snapshotRevision = reply.revision;
            writeLocalSnapshotsMap(next);
            window.dispatchEvent(new CustomEvent('isdou:account-snapshots-updated'));
          }
        } finally {
          finish?.(reply);
        }
      };

      function requestAccountSnapshots(action, fields = {}) {
        if (typeof window.__agAccountSnapshotsRequest !== 'function') {
          return Promise.resolve({ ok: false, error: '主题守护进程未连接' });
        }
        return new Promise((resolve) => {
          const reqId = 'as_' + Date.now() + '_' + ++snapshotSeq;
          const finish = (reply) => {
            clearTimeout(timer);
            snapshotPending.delete(reqId);
            resolve(reply);
          };
          const timer = setTimeout(() => finish({ ok: false, error: '保存状态未确认' }), 8000);
          snapshotPending.set(reqId, finish);
          try {
            window.__agAccountSnapshotsRequest(
              JSON.stringify({
                reqId,
                action,
                ...fields,
                ...(legacySnapshots.length ? { legacy: legacySnapshots } : {})
              })
            );
          } catch {
            finish({ ok: false, error: '主题守护进程未连接' });
          }
        });
      }

      function readSnapshotsMap() {
        return snapshotsMap;
      }

      function writeSnapshotsMap(map) {
        snapshotsMap = map && typeof map === 'object' ? map : {};
        writeLocalSnapshotsMap(snapshotsMap);
      }

      function recordAccountSnapshot({ email, tier, pct, resetSec } = {}) {
        const cleanEmail = typeof email === 'string' ? email.trim() : '';
        if (!cleanEmail) return;

        const map = Object.assign({}, readSnapshotsMap());
        const prev = map[cleanEmail] || {};
        const normPct =
          typeof pct === 'number' && !Number.isNaN(pct)
            ? Math.max(0, Math.min(100, Math.round(pct)))
            : typeof prev.pct === 'number'
              ? prev.pct
              : null;
        const normResetSec =
          typeof resetSec === 'number' && resetSec > 0
            ? resetSec
            : typeof prev.resetSec === 'number'
              ? prev.resetSec
              : 0;

        const nextEntry = {
          email: cleanEmail,
          tier: typeof tier === 'string' && tier.trim() ? tier.trim() : prev.tier || '',
          pct: normPct,
          resetSec: normResetSec,
          updatedAt: Date.now()
        };
        map[cleanEmail] = nextEntry;

        const entries = Object.values(map)
          .filter((item) => item && typeof item.email === 'string')
          .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
          .slice(0, MAX_ACCOUNTS);

        const trimmed = {};
        for (const item of entries) {
          trimmed[item.email] = item;
        }
        writeSnapshotsMap(trimmed);
        void requestAccountSnapshots('upsert', { account: nextEntry });
      }

      function getKnownAccounts(excludeEmail = '') {
        const exclude = typeof excludeEmail === 'string' ? excludeEmail.trim() : '';
        const map = readSnapshotsMap();
        const nowSec = Date.now() / 1000;
        return Object.values(map)
          .filter((acc) => acc && typeof acc.email === 'string' && acc.email !== exclude)
          .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
          .map((acc) => {
            const isReset = Boolean(acc.resetSec && nowSec >= acc.resetSec);
            const effectivePct = isReset ? 100 : acc.pct;
            return {
              email: acc.email,
              tier: acc.tier || '',
              pct: acc.pct,
              resetSec: acc.resetSec || 0,
              updatedAt: acc.updatedAt || 0,
              isReset,
              effectivePct
            };
          });
      }

      function removeKnownAccount(email) {
        const target = typeof email === 'string' ? email.trim() : '';
        if (!target) return false;
        const map = Object.assign({}, readSnapshotsMap());
        if (!Object.prototype.hasOwnProperty.call(map, target)) return false;
        delete map[target];
        writeSnapshotsMap(map);
        void requestAccountSnapshots('remove', { email: target });
        return true;
      }

      function isSafeAvatarUrl(url) {
        if (typeof url !== 'string') return false;
        const clean = url.trim();
        return /^https?:\/\/\S+$/i.test(clean) || /^data:image\/(?:png|webp|jpeg|jpg|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(clean);
      }

      function findNativeAvatarUrl() {
        try {
          const settingsBtn = document.querySelector('[data-testid="settings-button"]');
          const host = settingsBtn?.parentElement;
          const img = host?.querySelector('img[src]');
          if (img && isSafeAvatarUrl(img.getAttribute('src') || img.src)) {
            return (img.getAttribute('src') || img.src).trim();
          }
        } catch {}
        return '';
      }

      function getCurrentAccountInfo() {
        const store = findReduxStore();
        const us = store?.getState?.()?.userStatus;
        if (!us || typeof us !== 'object') {
          return { email: '', name: '', tier: '', avatarUrl: '' };
        }
        const rawAvatar =
          us.picture ||
          us.photoUrl ||
          us.avatarUrl ||
          us.profilePictureUrl ||
          us.profilePicture ||
          us.avatar ||
          '';
        const avatarUrl = isSafeAvatarUrl(rawAvatar) ? rawAvatar.trim() : findNativeAvatarUrl();
        return {
          email: typeof us.email === 'string' ? us.email : '',
          name: typeof us.name === 'string' ? us.name : '',
          tier: typeof us.userTier?.name === 'string' ? us.userTier.name : '',
          avatarUrl
        };
      }

      function isAuthenticating() {
        const as = findAuthService();
        return Boolean(isSwitching || as?._authState?.state === 'validatingLogin');
      }

      async function fetchActiveAuthUrl({ switchToAuthCodeIfEmpty = false } = {}) {
        const as = findAuthService();
        if (!as) return { url: '', mode: 'none' };

        const snap = as.getLoginSessionSnapshot?.();
        if (snap?.active) {
          if (snap.authUrl) cachedAuthUrl = snap.authUrl;
          if (snap.mode) cachedAuthMode = snap.mode;
          if (cachedAuthUrl) return { url: cachedAuthUrl, mode: cachedAuthMode };
        }

        try {
          const res = await as._lsClient?.getLoginSession?.({});
          if (res?.active) {
            const m = res.mode === 1 ? 'loopback' : res.mode === 2 ? 'authCode' : 'none';
            if (res.authUrl) cachedAuthUrl = res.authUrl;
            if (m !== 'none') cachedAuthMode = m;
            if (cachedAuthUrl) return { url: cachedAuthUrl, mode: cachedAuthMode };
          }
        } catch {}

        if (switchToAuthCodeIfEmpty && typeof as.switchLoginToAuthCode === 'function') {
          try {
            const sw = await as.switchLoginToAuthCode(false);
            if (sw?.authUrl) cachedAuthUrl = sw.authUrl;
            if (sw?.mode) cachedAuthMode = sw.mode;
            return { url: cachedAuthUrl, mode: cachedAuthMode || 'authCode' };
          } catch {}
        }

        return { url: cachedAuthUrl, mode: cachedAuthMode };
      }

      async function reopenAuthUrl() {
        const { url, mode } = await fetchActiveAuthUrl({ switchToAuthCodeIfEmpty: false });
        if (url && openUrlExternally(url)) {
          showAccountToast(
            mode === 'authCode' ? '已重开验证页（完成授权后请粘贴授权码）' : '已重新打开浏览器验证页',
            'info'
          );
          return true;
        }
        // 环回模式下服务端未暴露 authUrl 时，取消旧等待并重建全新环回授权会话
        await cancelAccountSwitch({ quiet: true });
        return switchAccount(lastTargetEmail);
      }

      async function copyAuthUrl() {
        const { url, mode } = await fetchActiveAuthUrl({ switchToAuthCodeIfEmpty: true });
        if (!url) {
          showAccountToast('暂未获取到验证链接，请点「重新打开」重建授权流程', 'warn');
          return false;
        }
        const copied = await copyTextSafe(url);
        if (mode === 'authCode') {
          authCodePanelOpen = true;
          syncAuthBanner();
        }
        showAccountToast(
          copied
            ? mode === 'authCode'
              ? '已复制验证链接，浏览器授权后请在下方填入授权码'
              : '已复制验证链接，可粘贴到指定浏览器完成登录'
            : '复制失败，请手动点「重新打开」',
          copied ? 'info' : 'warn'
        );
        return copied;
      }

      async function submitAuthCode(rawCode) {
        const code = String(rawCode || '').trim();
        if (!code) {
          showAccountToast('请先粘贴 Google 授权码', 'warn');
          return false;
        }
        const as = findAuthService();
        if (!as || typeof as.submitLoginAuthCode !== 'function') {
          showAccountToast('当前版本不支持提交授权码', 'error');
          return false;
        }
        try {
          const res = await as.submitLoginAuthCode(code);
          if (res?.accepted) {
            authCodePanelOpen = false;
            cachedAuthUrl = '';
            cachedAuthMode = 'none';
            isSwitching = false;
            try {
              await as.checkCurrentAuthStatus?.();
              await as.refreshUserStatus?.();
            } catch {}
            showAccountToast('授权码验证成功', 'ok');
            syncAuthBanner();
            window.dispatchEvent(new CustomEvent('isdou:account-switched'));
            return true;
          }
          showAccountToast(res?.retryError || '授权码无效或已过期，请检查后重试', 'error');
          return false;
        } catch (err) {
          showAccountToast(`提交失败: ${err?.message || '未知错误'}`, 'error');
          return false;
        }
      }

      async function cancelAccountSwitch({ quiet = false } = {}) {
        const as = findAuthService();
        if (switchLockTimer) {
          clearTimeout(switchLockTimer);
          switchLockTimer = 0;
        }
        isSwitching = false;
        cachedAuthUrl = '';
        cachedAuthMode = 'none';
        authCodePanelOpen = false;

        if (as) {
          try {
            await as.cancelLogin?.();
          } catch {}
          try {
            // 若原账号仍有本地凭证，checkCurrentAuthStatus 会把 _authState 立即恢复为 signedIn
            await as.checkCurrentAuthStatus?.();
            await as.refreshUserStatus?.();
          } catch {}
        }

        syncAuthBanner();
        window.dispatchEvent(new CustomEvent('isdou:account-switched'));
        if (!quiet) {
          showAccountToast('已取消验证并恢复当前账号', 'info');
        }
        return true;
      }

      async function switchAccount(targetEmail = '') {
        if (isAuthenticating()) {
          if (targetEmail && targetEmail !== lastTargetEmail) {
            lastTargetEmail = targetEmail;
            await copyTextSafe(targetEmail);
          }
          return reopenAuthUrl();
        }

        const cleanTarget = typeof targetEmail === 'string' ? targetEmail.trim() : '';
        lastTargetEmail = cleanTarget;
        if (cleanTarget) {
          copyTextSafe(cleanTarget);
          showAccountToast(`正在打开浏览器切换账号（已复制 ${cleanTarget}）`, 'info');
        } else {
          showAccountToast('正在打开浏览器切换 Google 账号…', 'info');
        }

        const authService = findAuthService();
        if (!authService) {
          showAccountToast('未找到认证服务，请稍后重试', 'warn');
          return false;
        }

        attachSessionWatcher(authService);
        isSwitching = true;
        cachedAuthUrl = '';
        cachedAuthMode = 'none';
        authCodePanelOpen = false;
        if (switchLockTimer) clearTimeout(switchLockTimer);
        switchLockTimer = setTimeout(() => {
          isSwitching = false;
          syncAuthBanner();
        }, SWITCH_LOCK_TIMEOUT_MS);

        // 异步探测一次 authUrl，方便用户关掉浏览器后立刻点重开或复制
        setTimeout(() => {
          if (isAuthenticating()) {
            fetchActiveAuthUrl({ switchToAuthCodeIfEmpty: false }).then(() => syncAuthBanner());
          }
        }, 350);

        syncAuthBanner();

        try {
          const beforeEmail = getCurrentAccountInfo().email;
          const beforeCount = authService._authState?.context?.authSuccessCount ?? 0;
          const isGcpTos = Boolean(authService._authState?.context?.isGcpTos);
          const t0 = Date.now();

          await authService.loginWithRedirect({ isGcpTos, enableBusinessLogin: false });

          const afterCount = authService._authState?.context?.authSuccessCount ?? 0;
          const afterEmail = getCurrentAccountInfo().email;
          if (
            authService._authState?.state === 'signedIn' &&
            Date.now() - t0 < 800 &&
            afterCount === beforeCount &&
            afterEmail === beforeEmail
          ) {
            await authService.logout();
            await authService.loginWithRedirect({ isGcpTos, enableBusinessLogin: false });
          }

          try {
            await authService.refreshUserStatus?.();
          } catch {}

          syncAuthBanner();
          window.dispatchEvent(new CustomEvent('isdou:account-switched'));
          return true;
        } catch (err) {
          console.error('[isdou-account-switcher] switchAccount failed:', err);
          showAccountToast('切换账号未完成，可点取消或重开链接', 'error');
          return false;
        } finally {
          if (switchLockTimer) {
            clearTimeout(switchLockTimer);
            switchLockTimer = 0;
          }
          isSwitching = false;
          syncAuthBanner();
        }
      }

      function syncAuthBanner() {
        const existingActions = document.getElementById(BANNER_ACTIONS_ID);
        const banners = Array.from(document.querySelectorAll('[data-testid="feature-banner"]'));
        const asState = findAuthService()?._authState?.state;
        const banner =
          banners.find((el) => /Authenticating|正在验证|验证中/i.test(el.textContent || '')) ||
          (asState === 'validatingLogin' ? banners[0] : null);
        const active = Boolean(banner && (/Authenticating|正在验证|验证中/i.test(banner.textContent || '') || asState === 'validatingLogin'));

        if (!active) {
          if (existingActions) existingActions.remove();
          return;
        }

        let box = existingActions;
        if (!box) {
          box = document.createElement('span');
          box.id = BANNER_ACTIONS_ID;
          box.setAttribute('data-ag-i18n-exclude', 'true');
        }

        if (box.parentElement !== banner) {
          banner.appendChild(box);
        }

        const wantCodeInput = authCodePanelOpen || cachedAuthMode === 'authCode';
        const sig = `auth:${wantCodeInput ? 1 : 0}`;
        if (box.dataset.sig === sig) return;
        box.dataset.sig = sig;
        box.innerHTML = '';

        const reopenBtn = document.createElement('button');
        reopenBtn.type = 'button';
        reopenBtn.className = 'isdou-ab-btn isdou-ab-primary';
        reopenBtn.textContent = '🌐 打开验证页';
        reopenBtn.title = '重新在浏览器中打开 Google 登录验证页面';
        reopenBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          reopenAuthUrl();
        });

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'isdou-ab-btn';
        copyBtn.textContent = '📋 复制链接';
        copyBtn.title = '复制验证链接，可自行粘贴到任意浏览器或指定个人资料';
        copyBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          copyAuthUrl();
        });

        box.append(reopenBtn, copyBtn);

        if (wantCodeInput) {
          const codeInput = document.createElement('input');
          codeInput.type = 'text';
          codeInput.className = 'isdou-ab-input';
          codeInput.placeholder = '粘贴授权码';
          codeInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submitAuthCode(codeInput.value);
            }
          });

          const submitBtn = document.createElement('button');
          submitBtn.type = 'button';
          submitBtn.className = 'isdou-ab-btn isdou-ab-primary';
          submitBtn.textContent = '提交';
          submitBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            submitAuthCode(codeInput.value);
          });
          box.append(codeInput, submitBtn);
        }

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'isdou-ab-btn isdou-ab-cancel';
        cancelBtn.textContent = '取消验证';
        cancelBtn.title = '取消本次切号并恢复原账号';
        cancelBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          cancelAccountSwitch();
        });
        box.appendChild(cancelBtn);
      }

      async function onWindowFocus() {
        syncAuthBanner();
        const now = Date.now();
        if (now - lastFocusRefreshAt <= FOCUS_REFRESH_THROTTLE_MS) return;
        const authService = findAuthService();
        if (!authService || authService._authState?.state !== 'signedIn') return;
        lastFocusRefreshAt = now;
        try {
          await authService.refreshUserStatus?.();
          window.dispatchEvent(new CustomEvent('isdou:account-switched'));
        } catch {}
      }

      /* ----------------------------------------------------------------------
       * Gemini API 密钥保险箱 + 「账号套餐额度 ⇄ API 密钥」免重填免退窗口一键秒切
       * ---------------------------------------------------------------------- */
      let keyVaultSeq = 0;
      const keyVaultPending = new Map();
      let keyModeBusy = false;
      let keyVaultInputOpen = false;
      let lastKeyProbeAt = 0;
      let keyState = {
        supported: true,
        active: false, // 当前 LS 实际生效模式（true = API Key 计费，false = Google 账号套餐额度）
        hasSavedKey: false, // Keyring 中是否写入了密钥
        savedKeySuffix: '',
        savedKeyLength: 0,
        restartMessage: '',
        hasVaultKey: false, // 守护进程 0600 保险箱是否已暂存密钥（免重填核心）
        vaultKeySuffix: '',
        vaultKeyLength: 0,
        maskedPreview: ''
      };

      window.__ag_on_gemini_key_vault = (reqId, reply) => {
        if (disposed) return;
        const finish = reqId ? keyVaultPending.get(reqId) : null;
        if (reply && typeof reply === 'object' && reply.ok) {
          if (typeof reply.hasVaultKey === 'boolean') {
            keyState.hasVaultKey = reply.hasVaultKey;
            keyState.vaultKeySuffix = reply.vaultKeySuffix || '';
            keyState.vaultKeyLength = Number(reply.vaultKeyLength) || 0;
            keyState.maskedPreview = reply.maskedPreview || '';
          }
          syncApiKeyModeBar();
          window.dispatchEvent(new CustomEvent('isdou:api-key-mode-updated'));
        }
        finish?.(reply);
      };

      function requestKeyVault(action, extra = {}) {
        if (typeof window.__agGeminiKeyVaultRequest !== 'function') {
          return Promise.resolve({ ok: false, error: '主题守护进程未连接密钥保险箱' });
        }
        return new Promise((resolve) => {
          const reqId = `gkv_${Date.now()}_${++keyVaultSeq}`;
          const finish = (reply) => {
            clearTimeout(timer);
            keyVaultPending.delete(reqId);
            resolve(reply || { ok: false, error: '空响应' });
          };
          const timer = setTimeout(() => finish({ ok: false, error: '操作超时' }), 8000);
          keyVaultPending.set(reqId, finish);
          try {
            window.__agGeminiKeyVaultRequest(JSON.stringify({ reqId, action, ...extra }));
          } catch (err) {
            finish({ ok: false, error: err?.message || '调用失败' });
          }
        });
      }

      async function refreshGeminiKeyState({ force = false } = {}) {
        const now = Date.now();
        if (!force && now - lastKeyProbeAt < 3500) return keyState;
        lastKeyProbeAt = now;

        const store = findReduxStore();
        const usUsingKey = store?.getState?.()?.userStatus?.isUsingLocalGeminiApiKey;
        if (typeof usUsingKey === 'boolean') {
          keyState.active = usUsingKey;
        }

        const [ccsRes] = await Promise.all([
          (async () => {
            try {
              const ccs = findCloudCodeService();
              if (!ccs) return null;
              return await ccs.getGeminiApiKeyStatus();
            } catch {
              return null;
            }
          })(),
          requestKeyVault('getStatus')
        ]);

        if (ccsRes && typeof ccsRes === 'object') {
          keyState.supported = ccsRes.supported !== false;
          keyState.active = Boolean(ccsRes.active);
          keyState.hasSavedKey = Boolean(ccsRes.hasSavedKey);
          keyState.savedKeySuffix = ccsRes.savedKeySuffix || '';
          keyState.savedKeyLength = Number(ccsRes.savedKeyLength) || 0;
          keyState.restartMessage = ccsRes.restartMessage || '';
        }
        syncApiKeyModeBar();
        window.dispatchEvent(new CustomEvent('isdou:api-key-mode-updated'));
        return keyState;
      }

      async function triggerSeamlessBackendReload() {
        const res = await requestKeyVault('restartLs');
        if (res?.ok && res.restartedCount > 0) {
          return true;
        }
        if (typeof window.electronNative?.relaunchApp === 'function') {
          try {
            await window.electronNative.relaunchApp();
            return true;
          } catch {}
        }
        return false;
      }

      async function switchBillingMode(targetMode, { rawNewKey = '' } = {}) {
        if (keyModeBusy || disposed) return false;
        const ccs = findCloudCodeService();
        if (!ccs) {
          showAccountToast(isdouText('未连接账号服务，请稍后重试', 'Account service unavailable'), 'warn');
          return false;
        }

        await refreshGeminiKeyState({ force: true });

        if (targetMode === 'account') {
          if (!keyState.active && !keyState.hasSavedKey) {
            showAccountToast(isdouText('当前已是账号套餐额度模式', 'Already using Account Quota'), 'info');
            return true;
          }
          // 若当前在使用 API Key，但保险箱尚未暂存过明文，先提醒暂存一次，绝不悄悄把用户的 Key 删丢
          if (!keyState.hasVaultKey && !rawNewKey) {
            keyVaultInputOpen = true;
            syncApiKeyModeBar();
            window.dispatchEvent(new CustomEvent('isdou:api-key-mode-updated'));
            showAccountToast(
              isdouText(
                '首次免重填切换：请先在下方暂存一次 API 密钥（本机 0600 隔离保存），之后即可随时一键来回秒切',
                'Stash your API key once below (0600 local vault) so you can toggle freely anytime without re-entering it'
              ),
              'warn'
            );
            document.querySelector(`#${API_KEY_BAR_ID} input[data-gkv-input="1"]`)?.focus();
            return false;
          }
          if (rawNewKey) {
            const stashed = await requestKeyVault('stashKey', { apiKey: rawNewKey });
            if (!stashed?.ok) {
              showAccountToast(stashed?.error || '暂存失败', 'warn');
              return false;
            }
          }

          keyModeBusy = true;
          syncApiKeyModeBar();
          window.dispatchEvent(new CustomEvent('isdou:api-key-mode-updated'));
          try {
            await ccs.setGeminiApiKey('');
            showAccountToast(
              isdouText('正在秒切回 Google 账号套餐额度（免退出窗口）…', 'Switching to Google Account Quota…'),
              'info'
            );
            await triggerSeamlessBackendReload();
            return true;
          } catch (err) {
            showAccountToast(err?.message || isdouText('切换回账号额度失败', 'Failed to switch to Account Quota'), 'warn');
            return false;
          } finally {
            keyModeBusy = false;
            void refreshGeminiKeyState({ force: true });
          }
        }

        // targetMode === 'apikey'
        let keyToApply = String(rawNewKey || '').trim();
        if (keyToApply) {
          const stashed = await requestKeyVault('stashKey', { apiKey: keyToApply });
          if (!stashed?.ok) {
            showAccountToast(stashed?.error || '密钥格式无效', 'warn');
            return false;
          }
        } else if (!keyState.hasSavedKey) {
          const taken = await requestKeyVault('takeKeyForApply');
          if (!taken?.ok || !taken.apiKey) {
            keyVaultInputOpen = true;
            syncApiKeyModeBar();
            window.dispatchEvent(new CustomEvent('isdou:api-key-mode-updated'));
            showAccountToast(
              isdouText('请先输入一次你的 Gemini API 密钥，保存后即可随时一键切换', 'Enter your Gemini API key once to enable 1-click switching'),
              'warn'
            );
            document.querySelector(`#${API_KEY_BAR_ID} input[data-gkv-input="1"]`)?.focus();
            return false;
          }
          keyToApply = taken.apiKey;
        }

        if (keyState.active && keyState.hasSavedKey && !rawNewKey) {
          showAccountToast(isdouText('当前已是 API 密钥计费模式', 'Already using API Key mode'), 'info');
          return true;
        }

        keyModeBusy = true;
        syncApiKeyModeBar();
        window.dispatchEvent(new CustomEvent('isdou:api-key-mode-updated'));
        try {
          if (keyToApply) {
            await ccs.setGeminiApiKey(keyToApply);
          }
          keyVaultInputOpen = false;
          showAccountToast(
            isdouText('正在秒切至 Gemini API 密钥模式（免退出窗口）…', 'Switching to Gemini API Key mode…'),
            'info'
          );
          await triggerSeamlessBackendReload();
          return true;
        } catch (err) {
          showAccountToast(err?.message || isdouText('启用 API 密钥失败，请检查密钥是否有效', 'Failed to apply API key'), 'warn');
          return false;
        } finally {
          keyModeBusy = false;
          void refreshGeminiKeyState({ force: true });
        }
      }

      // 当用户在原生「Gemini API 密钥」输入框填入并回车/失焦保存时，自动同步暂存到 0600 保险箱，从此永久免重填！
      function interceptNativeApiKeyInput(e) {
        const input = e.target?.closest?.('input[data-testid="gemini-api-key-input"]');
        if (!input) return;
        const val = String(input.value || '').trim();
        if (val.length >= 20 && !/\s/.test(val)) {
          void requestKeyVault('stashKey', { apiKey: val });
        }
      }

      function syncApiKeyModeBar() {
        if (disposed) return false;
        const modal = document.querySelector('.settings-modal-container');
        const modelsNav = modal?.querySelector('[data-testid="settings-nav-item-Models"]');
        const isModelsActive = Boolean(modelsNav && modelsNav.getAttribute('aria-current') === 'page');
        const apiKeyRow = isModelsActive ? modal?.querySelector('[data-testid="gemini-api-key-row"]') : null;
        const cardHost = apiKeyRow?.closest('.agy-card');

        if (!cardHost) {
          document.getElementById(API_KEY_BAR_ID)?.remove();
          return false;
        }
        const nativeScreen = cardHost.closest('.max-w-2xl')?.parentElement;
        if (nativeScreen && nativeScreen.style.display === 'none') {
          document.getElementById(API_KEY_BAR_ID)?.remove();
          return false;
        }

        if (Date.now() - lastKeyProbeAt > 5000) {
          void refreshGeminiKeyState({ force: false });
        }

        let bar = document.getElementById(API_KEY_BAR_ID);
        if (!bar) {
          bar = document.createElement('div');
          bar.id = API_KEY_BAR_ID;
          bar.setAttribute('data-ag-i18n-exclude', 'true');
        }
        if (bar.parentElement !== cardHost || cardHost.firstElementChild !== bar) {
          cardHost.insertBefore(bar, cardHost.firstElementChild);
        }

        const isApiOn = Boolean(keyState.active);
        const pendingRestart = Boolean(
          (keyState.active && !keyState.hasSavedKey) || (!keyState.active && keyState.hasSavedKey)
        );
        const vaultBadge = keyState.hasVaultKey
          ? isdouText(
              `保险箱已暂存 (••${keyState.vaultKeySuffix}) · 切回账号不会丢 Key`,
              `Stashed in vault (••${keyState.vaultKeySuffix}) · switching keeps your key`
            )
          : isApiOn
            ? isdouText(
                '点右侧「暂存密钥」录入一次，即可免删来回秒切账号额度',
                'Click "Stash Key" once so you can switch back & forth without losing it'
              )
            : isdouText(
                '在下方填入一次 API 密钥后，即可在账号额度与 API 间一键来回秒切',
                'Enter an API key once below to toggle freely between Account Quota and API Key'
              );

        const sig = [
          isIsdouZhUI() ? 'zh' : 'en',
          isApiOn ? '1' : '0',
          keyState.hasSavedKey ? '1' : '0',
          keyState.hasVaultKey ? '1' : '0',
          keyState.vaultKeySuffix,
          pendingRestart ? '1' : '0',
          keyModeBusy ? '1' : '0',
          keyVaultInputOpen ? '1' : '0'
        ].join('|');

        if (bar.dataset.sig === sig) return true;
        bar.dataset.sig = sig;

        const escHtml = (s) =>
          String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

        bar.innerHTML =
          `<div class="isdou-gkv-main">` +
          `<div class="isdou-gkv-copy">` +
          `<div class="isdou-gkv-title-row">` +
          `<span class="isdou-gkv-title">${escHtml(isdouText('计费通道快捷切换', 'Quick Billing Switch'))}</span>` +
          `<span class="isdou-gkv-status ${keyState.hasVaultKey ? 'is-ready' : 'is-hint'}">${escHtml(
            keyState.hasVaultKey ? isdouText(`已记住 ••${keyState.vaultKeySuffix}`, `Saved ••${keyState.vaultKeySuffix}`) : isdouText('免删免重启', 'No-relaunch toggle')
          )}</span>` +
          `</div>` +
          `<div class="isdou-gkv-desc">${escHtml(vaultBadge)}</div>` +
          `</div>` +
          `<div class="isdou-gkv-ops">` +
          (!keyState.hasVaultKey && isApiOn
            ? `<button type="button" class="isdou-gkv-stash-btn" data-gkv-act="toggle-input" ${keyModeBusy ? 'disabled' : ''}>${escHtml(
                isdouText('暂存密钥', 'Stash Key')
              )}</button>`
            : '') +
          (pendingRestart
            ? `<button type="button" class="isdou-gkv-apply-btn" data-gkv-act="reload-ls" ${keyModeBusy ? 'disabled' : ''}>${escHtml(
                isdouText('立即秒生效', 'Apply Now')
              )}</button>`
            : '') +
          `<div class="isdou-gkv-seg" role="group" aria-label="${escHtml(isdouText('切换账号额度或 API 密钥', 'Switch Account Quota or API Key'))}">` +
          `<button type="button" class="isdou-gkv-seg-btn${!isApiOn ? ' is-active' : ''}" data-gkv-mode="account" ${keyModeBusy ? 'disabled' : ''}>${escHtml(
            isdouText('账号套餐额度', 'Account Quota')
          )}</button>` +
          `<button type="button" class="isdou-gkv-seg-btn${isApiOn ? ' is-active' : ''}" data-gkv-mode="apikey" ${keyModeBusy ? 'disabled' : ''}>${escHtml(
            isdouText('API 密钥', 'API Key')
          )}</button>` +
          `</div>` +
          `</div>` +
          `</div>` +
          (keyVaultInputOpen
            ? `<form class="isdou-gkv-drawer" data-gkv-form="1">` +
              `<input type="password" data-gkv-input="1" autocomplete="off" spellcheck="false" placeholder="${escHtml(
                isdouText(
                  keyState.savedKeySuffix
                    ? `粘贴当前末尾为 ${keyState.savedKeySuffix} 的 Gemini API 密钥（0600 本机加密隔离，仅需一次）`
                    : '粘贴你的 Google AI Studio API 密钥（0600 本机隔离保存）',
                  'Paste your Gemini API key once (stored locally with 0600 permissions)'
                )
              )}" />` +
              `<button type="submit" class="isdou-gkv-btn is-primary" ${keyModeBusy ? 'disabled' : ''}>${escHtml(
                isApiOn ? isdouText('暂存并切回账号额度', 'Stash & Use Account') : isdouText('保存并启用 API', 'Save & Use API')
              )}</button>` +
              `<button type="button" class="isdou-gkv-btn" data-gkv-act="just-stash" ${keyModeBusy ? 'disabled' : ''}>${escHtml(
                isdouText('仅暂存', 'Stash Only')
              )}</button>` +
              `<button type="button" class="isdou-gkv-btn is-ghost" data-gkv-act="close-drawer">×</button>` +
              `</form>`
            : '');

        bar.querySelectorAll('[data-gkv-mode]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const targetMode = btn.getAttribute('data-gkv-mode');
            void switchBillingMode(targetMode);
          });
        });
        bar.querySelector('[data-gkv-act="toggle-input"]')?.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          keyVaultInputOpen = !keyVaultInputOpen;
          bar.dataset.sig = '';
          syncApiKeyModeBar();
          bar.querySelector('input[data-gkv-input="1"]')?.focus();
        });
        bar.querySelector('[data-gkv-act="close-drawer"]')?.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          keyVaultInputOpen = false;
          bar.dataset.sig = '';
          syncApiKeyModeBar();
        });
        bar.querySelector('[data-gkv-act="reload-ls"]')?.addEventListener('click', async (e) => {
          e.preventDefault();
          e.stopPropagation();
          showAccountToast(isdouText('正在秒重载后台服务…', 'Reloading backend service…'), 'info');
          await triggerSeamlessBackendReload();
        });
        bar.querySelector('[data-gkv-act="just-stash"]')?.addEventListener('click', async (e) => {
          e.preventDefault();
          e.stopPropagation();
          const val = String(bar.querySelector('input[data-gkv-input="1"]')?.value || '').trim();
          const res = await requestKeyVault('stashKey', { apiKey: val });
          if (res?.ok) {
            keyVaultInputOpen = false;
            bar.dataset.sig = '';
            syncApiKeyModeBar();
            showAccountToast(isdouText('已暂存至本机保险箱，随时可一键来回秒切！', 'Key stashed! Toggle freely anytime.'), 'info');
          } else {
            showAccountToast(res?.error || '暂存失败', 'warn');
          }
        });
        bar.querySelector('form[data-gkv-form="1"]')?.addEventListener('submit', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const val = String(bar.querySelector('input[data-gkv-input="1"]')?.value || '').trim();
          void switchBillingMode(isApiOn ? 'account' : 'apikey', { rawNewKey: val });
        });

        return true;
      }

      const interceptNativeApiKeySubmit = (e) => {
        const input = e.target?.querySelector?.('input[data-testid="gemini-api-key-input"]');
        if (input) interceptNativeApiKeyInput({ target: input });
      };
      document.addEventListener?.('change', interceptNativeApiKeyInput, true);
      document.addEventListener?.('submit', interceptNativeApiKeySubmit, true);

      window.addEventListener('focus', onWindowFocus, true);
      pollTimer = setInterval(() => {
        syncAuthBanner();
        syncApiKeyModeBar();
      }, 900);
      setTimeout(() => {
        syncAuthBanner();
        void refreshGeminiKeyState({ force: true });
      }, 500);
      void requestAccountSnapshots('load');

      window.__isdouAccountSwitcher = {
        switchAccount,
        reopenAuthUrl,
        copyAuthUrl,
        submitAuthCode,
        cancelAccountSwitch,
        isAuthenticating,
        recordAccountSnapshot,
        getKnownAccounts,
        removeKnownAccount,
        getCurrentAccountInfo,
        getGeminiKeyState: () => ({ ...keyState, busy: keyModeBusy }),
        refreshGeminiKeyState,
        switchBillingMode,
        stashGeminiApiKey: (apiKey) => requestKeyVault('stashKey', { apiKey }),
        clearGeminiKeyVault: () => requestKeyVault('clearVault'),
        hasAuthService: () => Boolean(findAuthService()),
        isSwitching: () => isSwitching
      };

      window.__ag_cleanup_fns.push(() => {
        disposed = true;
        window.removeEventListener('focus', onWindowFocus, true);
        document.removeEventListener?.('change', interceptNativeApiKeyInput, true);
        document.removeEventListener?.('submit', interceptNativeApiKeySubmit, true);
        if (pollTimer) clearInterval(pollTimer);
        if (switchLockTimer) clearTimeout(switchLockTimer);
        if (toastTimer) clearTimeout(toastTimer);
        for (const finish of snapshotPending.values()) {
          finish({ ok: false, error: '已卸载' });
        }
        snapshotPending.clear();
        for (const finish of keyVaultPending.values()) {
          finish({ ok: false, error: '已卸载' });
        }
        keyVaultPending.clear();
        delete window.__ag_on_account_snapshots;
        delete window.__ag_on_gemini_key_vault;
        if (unsubLoginSession) {
          try {
            unsubLoginSession.dispose?.();
          } catch {}
          unsubLoginSession = null;
        }
        document.getElementById(BANNER_ACTIONS_ID)?.remove();
        document.getElementById(API_KEY_BAR_ID)?.remove();
        if (window.__isdouAccountSwitcher) {
          delete window.__isdouAccountSwitcher;
        }
      });
    })();
  }
