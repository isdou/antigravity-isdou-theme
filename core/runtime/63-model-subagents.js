/**
 * Part 63: 双引擎外部模型 Subagent 工坊（HTTP 兼容网关 + 官方 CLI 无头委派）
 *
 * - 快捷键 ⌥⇧S / Alt+Shift+S 或在「设置 → isdou 主题」一键打开
 * - 每张助手卡片内置「去对话用」蓝底主按钮：点击关闭弹窗并把调用指令直接填入 Antigravity 输入框
 * - 多助手启用时提供「并发问大家」一键召唤；模型来源页支持直接点选 Magpie 模型一键设为助手
 */
  function filterSubagentListByTab(agents = [], filter = 'all') {
    const list = Array.isArray(agents) ? agents : [];
    if (filter === 'http') return list.filter((a) => a.engine === 'http');
    if (filter === 'cli') return list.filter((a) => a.engine === 'cli');
    return list;
  }

  function suggestAgentIdFromModelOrName(modelId, name) {
    const raw = String(modelId || name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36);
    if (raw && raw.length >= 2) return raw;
    return `agent-${Math.random().toString(36).slice(2, 6)}`;
  }

  function buildInvokePrompt(agent) {
    if (!agent) return '';
    return `请调用「${agent.name}」(${agent.id}) 帮我处理以下任务：`;
  }

  function buildParallelInvokePrompt(agents = []) {
    const ready = agents.filter((a) => a && a.enabled && a.ready);
    if (ready.length < 2) return ready[0] ? buildInvokePrompt(ready[0]) : '';
    const labels = ready.slice(0, 4).map((a) => `「${a.name}」(${a.id})`).join('、');
    return `请并发调用 ${labels} 从各自视角独立分析，最后汇总异同：`;
  }

  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.modelSubagents !== false) {
    (() => {
      const BACKDROP_ID = 'isdou-subagents-backdrop';
      const MODAL_ID = 'isdou-subagents-modal';
      const TOAST_ID = 'isdou-drop-toast';

      let disposed = false;
      let isOpen = false;
      let activeTab = 'agents'; // 'agents' | 'providers' | 'audit'
      let engineFilter = 'all'; // 'all' | 'http' | 'cli'
      let snapshot = null;
      let loading = false;
      let editingAgent = null; // null | object
      let customModelInput = false;
      let editingProvider = null; // null | object
      let expandedProviderId = 'magpie-local';
      let testingAgentId = '';
      let testResults = new Map();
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
        clearTimeout(toast.__msTimer);
        toast.__msTimer = setTimeout(() => toast.classList.remove('is-visible'), 2800);
      }

      /** 安全写入 Antigravity 输入框并聚焦；若已有草稿则复制到剪贴板绝不覆盖 */
      async function fillComposerOrCopy(promptText) {
        if (!promptText) return;
        const editor = document.querySelector(
          '.surface-composer [data-lexical-editor="true"], .surface-composer [contenteditable="true"]'
        );
        const existing = (editor?.textContent || '').replace(/[\u200B-\u200D\uFEFF\n\r]/g, '').trim();
        if (editor && !existing) {
          try {
            editor.focus();
            const range = document.createRange();
            range.selectNodeContents(editor);
            range.collapse(false);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(range);
            const lex = editor.__lexicalEditor;
            const cmd = Array.from(lex?._commands?.keys?.() || []).find(
              (k) => k.type === 'CONTROLLED_TEXT_INSERTION_COMMAND'
            );
            if (cmd) {
              lex.dispatchCommand(cmd, promptText);
            } else {
              const ev = new InputEvent('beforeinput', {
                inputType: 'insertText',
                data: promptText,
                bubbles: true,
                cancelable: true
              });
              editor.dispatchEvent(ev);
              if (!(editor.textContent || '').trim()) {
                document.execCommand('insertText', false, promptText);
              }
            }
            if ((editor.textContent || '').trim()) {
              showToast('已填入输入框，接着输入你的任务回车即可', 'ok');
              return;
            }
          } catch {}
        }
        try {
          await navigator.clipboard.writeText(promptText);
          showToast(existing ? '输入框已有草稿，调用口令已复制到剪贴板' : '已复制调用口令，直接粘贴到聊天框即可', 'ok');
        } catch {
          showToast('请在聊天框里直接输入：' + promptText, 'info');
        }
      }

      window.__ag_on_subagents_response = (reqId, payload) => {
        const cb = pendingReqs.get(String(reqId));
        if (!cb) return;
        pendingReqs.delete(String(reqId));
        cb(payload);
      };

      function callSubagents(payload = {}, timeoutMs = 15000) {
        return new Promise((resolve) => {
          if (typeof window.__agSubagentsRequest !== 'function') {
            resolve({ ok: false, error: 'Subagent 工坊服务未连接' });
            return;
          }
          const reqId = `msa_${Date.now()}_${reqSeq++}`;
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
            window.__agSubagentsRequest(JSON.stringify(Object.assign({ reqId }, payload)));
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
        modalEl.setAttribute('aria-label', '外部模型 Subagent 工坊');

        backdropEl.appendChild(modalEl);
        document.body.appendChild(backdropEl);

        backdropEl.addEventListener('click', (e) => {
          if (e.target === backdropEl) closeModal();
        });
      }

      async function refreshSnapshot(probe = true) {
        loading = true;
        renderModal();
        const res = await callSubagents({ action: 'getSnapshot', probe }, 12000);
        loading = false;
        if (res?.ok) {
          snapshot = res;
        } else if (res?.error) {
          showToast(res.error, 'warn');
        }
        renderModal();
      }

      function openModal() {
        if (disposed) return;
        ensureModalDom();
        if (!backdropEl) return;
        isOpen = true;
        backdropEl.setAttribute('data-open', 'true');
        void refreshSnapshot(true);
      }

      function closeModal() {
        isOpen = false;
        editingAgent = null;
        editingProvider = null;
        customModelInput = false;
        if (backdropEl) backdropEl.setAttribute('data-open', 'false');
      }

      function renderGroupedModelOptions(models, selectedModel) {
        const groups = new Map();
        for (const m of models) {
          const id = String(m.id || '');
          const g = m.ownedBy || (id.includes('/') ? id.split('/')[0] : '其他');
          if (!groups.has(g)) groups.set(g, []);
          groups.get(g).push(m);
        }
        let html = `<option value="">请选择一个模型…</option>`;
        for (const [groupName, list] of groups.entries()) {
          html += `<optgroup label="${esc(groupName)}">`;
          for (const m of list) {
            const sel = m.id === selectedModel ? ' selected' : '';
            html += `<option value="${esc(m.id)}"${sel}>${esc(m.id)}</option>`;
          }
          html += `</optgroup>`;
        }
        return html;
      }

      function renderAgentEditor() {
        const a = editingAgent;
        const providers = snapshot?.providers || [];
        const clis = snapshot?.clis || [];
        const activeProv = providers.find((p) => p.id === (a.providerId || 'magpie-local')) || providers[0] || null;
        const models = activeProv?.models || [];
        const isCli = a.engine === 'cli';
        const hasModelInList = Boolean(a.model && models.some((m) => m.id === a.model));
        const useManualModel = customModelInput || models.length === 0 || (Boolean(a.model) && !hasModelInList);

        const provOptions = providers
          .map(
            (p) =>
              `<option value="${esc(p.id)}"${p.id === a.providerId ? ' selected' : ''}>${esc(p.name)}${p.online ? ` (${p.models.length} 个模型)` : ' (未连接)'}</option>`
          )
          .join('');
        const cliOptions = clis
          .map(
            (c) =>
              `<option value="${esc(c.id)}"${c.id === a.cliProvider ? ' selected' : ''}>${esc(c.name)}${c.installed ? '' : ' (未安装)'}</option>`
          )
          .join('');

        return (
          `<div class="msa-editor">` +
          `<div class="msa-editor-head"><span>${a._isNew ? '新建外部模型助手' : `编辑助手 · ${esc(a.name)}`}</span>` +
          `<button type="button" class="msa-btn is-ghost" data-msa-act="cancel-agent">返回列表</button></div>` +
          `<div class="msa-form-grid">` +
          `<label class="msa-field"><span>助手名称</span><input type="text" id="msa-f-name" value="${esc(a.name || '')}" placeholder="如 GPT 代码二审官 / Grok 毒舌顾问" /></label>` +
          `<label class="msa-field"><span>英文 ID（留空自动生成）</span><input type="text" id="msa-f-id" value="${esc(a.id || '')}" placeholder="如 gpt-reviewer" ${a._isNew ? '' : 'readonly'} /></label>` +
          `<div class="msa-field"><span>接入方式</span>` +
          `<div class="msa-seg"><button type="button" class="msa-seg-btn${!isCli ? ' is-active' : ''}" data-msa-engine="http">Magpie / API 网关</button>` +
          `<button type="button" class="msa-seg-btn${isCli ? ' is-active' : ''}" data-msa-engine="cli">本机 CLI</button></div></div>` +
          (isCli
            ? `<label class="msa-field"><span>本机 CLI</span><select id="msa-f-cli">${cliOptions}</select></label>` +
              `<label class="msa-field"><span>指定模型（留空用默认）</span><input type="text" id="msa-f-model" value="${esc(a.model || '')}" placeholder="如 gpt-5.3-codex / sonnet" /></label>` +
              `<label class="msa-field"><span>文件权限</span><select id="msa-f-perm">` +
              `<option value="read-only"${a.permissionMode !== 'workspace-write' ? ' selected' : ''}>只读沙箱（推荐）</option>` +
              `<option value="workspace-write"${a.permissionMode === 'workspace-write' ? ' selected' : ''}>允许修改工作区文件</option>` +
              `</select></label>`
            : `<label class="msa-field"><span>模型来源</span><select id="msa-f-provider">${provOptions}</select></label>` +
              `<label class="msa-field msa-span-2"><span>选择模型</span>` +
              `<div class="msa-model-row">` +
              (useManualModel
                ? `<input type="text" id="msa-f-model" value="${esc(a.model || '')}" placeholder="输入模型 ID（自动拦截 antigravity/*）" />`
                : `<select id="msa-f-model">${renderGroupedModelOptions(models, a.model || '')}</select>`) +
              (models.length > 0
                ? `<button type="button" class="msa-btn is-ghost" data-msa-act="toggle-manual-model">${useManualModel ? '选列表' : '手填'}</button>`
                : '') +
              `</div></label>` +
              `<label class="msa-field"><span>推理深度（可选）</span><select id="msa-f-effort">` +
              `<option value=""${!a.reasoningEffort ? ' selected' : ''}>跟随模型默认</option>` +
              `<option value="low"${a.reasoningEffort === 'low' ? ' selected' : ''}>Low</option>` +
              `<option value="medium"${a.reasoningEffort === 'medium' ? ' selected' : ''}>Medium</option>` +
              `<option value="high"${a.reasoningEffort === 'high' ? ' selected' : ''}>High</option>` +
              `<option value="xhigh"${a.reasoningEffort === 'xhigh' ? ' selected' : ''}>XHigh</option>` +
              `</select></label>`) +
          `<label class="msa-field"><span>超时（秒）</span><input type="number" id="msa-f-timeout" min="15" max="300" value="${Number(a.timeoutSec) || 120}" /></label>` +
          `<label class="msa-field msa-span-2"><span>擅长什么（一句话简介）</span><input type="text" id="msa-f-desc" value="${esc(a.description || '')}" placeholder="如：负责代码二审、抓边界 Bug 与安全风险" /></label>` +
          `<label class="msa-field msa-span-2"><span>人设指令（System Prompt）</span><textarea id="msa-f-prompt" rows="3" placeholder="定义该助手的评审视角与输出风格">${esc(a.systemPrompt || '')}</textarea></label>` +
          `</div>` +
          `<div class="msa-editor-foot">` +
          `<button type="button" class="msa-btn is-ghost" data-msa-act="cancel-agent">取消</button>` +
          `<button type="button" class="msa-btn is-primary" data-msa-act="save-agent">保存助手</button>` +
          `</div></div>`
        );
      }

      function renderProviderEditor() {
        const p = editingProvider;
        return (
          `<div class="msa-editor">` +
          `<div class="msa-editor-head"><span>${p._isNew ? '新增 OpenAI 兼容网关' : `编辑来源 · ${esc(p.name)}`}</span>` +
          `<button type="button" class="msa-btn is-ghost" data-msa-act="cancel-provider">返回</button></div>` +
          `<div class="msa-form-grid">` +
          `<label class="msa-field"><span>名称</span><input type="text" id="msa-p-name" value="${esc(p.name || '')}" placeholder="如 DeepSeek 官方 API" /></label>` +
          `<label class="msa-field"><span>标识 ID</span><input type="text" id="msa-p-id" value="${esc(p.id || '')}" placeholder="如 deepseek" ${p._isNew ? '' : 'readonly'} /></label>` +
          `<label class="msa-field msa-span-2"><span>Base URL（含 /v1）</span><input type="text" id="msa-p-url" value="${esc(p.baseUrl || '')}" placeholder="如 http://127.0.0.1:3425/v1 或 https://api.deepseek.com/v1" /></label>` +
          `<label class="msa-field"><span>认证方式</span><select id="msa-p-auth">` +
          `<option value="none"${p.authMode !== 'bearer' ? ' selected' : ''}>无需密钥（本地网关）</option>` +
          `<option value="bearer"${p.authMode === 'bearer' ? ' selected' : ''}>Bearer API Key</option>` +
          `</select></label>` +
          `<label class="msa-field"><span>API Key 或 \${ENV_VAR}（0600 隔离保存）</span><input type="password" id="msa-p-key" value="" placeholder="${p.hasKey ? `已保存 ${esc(p.keyPreview)}，留空保持不变` : '如 ${DEEPSEEK_API_KEY} 或 sk-...'}" /></label>` +
          `</div>` +
          `<div class="msa-editor-foot">` +
          `<button type="button" class="msa-btn is-ghost" data-msa-act="cancel-provider">取消</button>` +
          `<button type="button" class="msa-btn is-primary" data-msa-act="save-provider">保存并测连通</button>` +
          `</div></div>`
        );
      }

      function renderAgentsTab() {
        if (editingAgent) return renderAgentEditor();
        const allAgents = snapshot?.agents || [];
        const readyAgents = allAgents.filter((a) => a.enabled && a.ready);
        const agents = filterSubagentListByTab(allAgents, engineFilter);
        const presets = snapshot?.presets || [];

        const cardsHtml = agents.length
          ? agents
              .map((a) => {
                const provLabel = a.providerId === 'magpie-local' ? 'Magpie' : a.providerId;
                const modelChip =
                  a.engine === 'cli'
                    ? `${a.cliProvider.toUpperCase()} CLI${a.model ? ` · ${a.model}` : ''}`
                    : `${provLabel} · ${a.model || '未选模型'}`;
                const testRec = testResults.get(a.id);
                const isTesting = testingAgentId === a.id;
                const testBox = testRec
                  ? `<div class="msa-test-out${testRec.ok ? '' : ' is-err'}">` +
                    `<div class="msa-test-meta">${testRec.ok ? `试跑通过 · ${(testRec.durationMs / 1000).toFixed(1)}s · ${esc(testRec.model || '')}` : `试跑失败 · ${esc(testRec.error || '')}`}</div>` +
                    (testRec.output ? `<div class="msa-test-body">${esc(testRec.output.slice(0, 320))}</div>` : '') +
                    `</div>`
                  : '';
                return (
                  `<div class="msa-card${a.enabled ? '' : ' is-off'}">` +
                  `<div class="msa-card-top">` +
                  `<div class="msa-card-identity">` +
                  `<span class="msa-dot ${a.ready ? 'is-ready' : 'is-warn'}" title="${esc(a.ready ? '就绪' : a.unavailableReason || '未就绪')}"></span>` +
                  `<span class="msa-card-name">${esc(a.name)}</span>` +
                  `<span class="msa-model-tag" title="${esc(modelChip)}">${esc(modelChip)}</span>` +
                  (a.permissionMode === 'workspace-write' ? `<span class="msa-badge is-write">可写</span>` : '') +
                  `</div>` +
                  `<div class="msa-card-ops">` +
                  `<button type="button" class="msa-btn is-primary" data-msa-use="${esc(a.id)}"${!a.enabled || !a.ready ? ' disabled' : ''} title="关闭弹窗并填入对话输入框">去对话用</button>` +
                  `<button type="button" class="msa-btn is-ghost" data-msa-test="${esc(a.id)}"${isTesting || !a.enabled ? ' disabled' : ''}>${isTesting ? '试跑中…' : '试跑'}</button>` +
                  `<button type="button" class="msa-btn is-ghost" data-msa-edit="${esc(a.id)}">编辑</button>` +
                  `<button type="button" class="msa-btn is-ghost" data-msa-toggle="${esc(a.id)}">${a.enabled ? '停用' : '启用'}</button>` +
                  `<button type="button" class="msa-btn is-danger-ghost" data-msa-del="${esc(a.id)}" aria-label="删除" title="删除">×</button>` +
                  `</div></div>` +
                  `<div class="msa-card-desc">` +
                  `<span>${!a.ready && a.unavailableReason ? `<span class="msa-warn-txt">${esc(a.unavailableReason)}</span>` : esc(a.description || '在聊天中点名即可委派任务')}</span>` +
                  `<span class="msa-id-hint">@${esc(a.id)}</span>` +
                  `</div>` +
                  `${testBox}` +
                  `</div>`
                );
              })
              .join('')
          : `<div class="msa-empty">还没有外部模型助手 · 点下方模板或切到「模型来源」直接挑一个 Magpie 模型一键添加</div>`;

        const presetsHtml = presets
          .map(
            (p) =>
              `<button type="button" class="msa-preset" data-msa-preset="${esc(p.id)}">` +
              `<span class="msa-preset-top"><span>${esc(p.name)}</span><span class="msa-badge is-${p.engine}">${p.engine === 'cli' ? p.cliProvider : 'Magpie'}</span></span>` +
              `<span class="msa-preset-desc">${esc(p.description)}</span>` +
              `</button>`
          )
          .join('');

        return (
          `<div class="msa-toolbar">` +
          `<div class="msa-seg">` +
          `<button type="button" class="msa-seg-btn${engineFilter === 'all' ? ' is-active' : ''}" data-msa-filter="all">全部 ${allAgents.length}</button>` +
          `<button type="button" class="msa-seg-btn${engineFilter === 'http' ? ' is-active' : ''}" data-msa-filter="http">网关</button>` +
          `<button type="button" class="msa-seg-btn${engineFilter === 'cli' ? ' is-active' : ''}" data-msa-filter="cli">CLI</button>` +
          `</div>` +
          `<div class="msa-toolbar-right">` +
          (readyAgents.length >= 2
            ? `<button type="button" class="msa-btn" data-msa-act="use-parallel" title="把所有就绪助手拼成一句并发指令填入输入框">并发问大家 (${readyAgents.length})</button>`
            : '') +
          `<button type="button" class="msa-btn is-ghost" data-msa-act="refresh">${loading ? '探测中…' : '刷新'}</button>` +
          `<button type="button" class="msa-btn is-primary" data-msa-act="new-agent">+ 新建助手</button>` +
          `</div></div>` +
          `<div class="msa-list">${cardsHtml}</div>` +
          `<div class="msa-section-head"><span class="msa-section-title">一键预设模板</span></div>` +
          `<div class="msa-preset-grid">${presetsHtml}</div>`
        );
      }

      function renderProvidersTab() {
        if (editingProvider) return renderProviderEditor();
        const providers = snapshot?.providers || [];
        const clis = snapshot?.clis || [];

        const httpRows = providers
          .map((p) => {
            const models = Array.isArray(p.models) ? p.models : [];
            const isExpanded = expandedProviderId === p.id && models.length > 0;
            const quickModelsHtml = isExpanded
              ? `<div class="msa-quick-models">` +
                models
                  .slice(0, 24)
                  .map(
                    (m) =>
                      `<button type="button" class="msa-model-chip" data-msa-quick-model="${esc(m.id)}" data-msa-quick-prov="${esc(p.id)}" title="点击立即将该模型设为 Subagent 助手">+ ${esc(m.id)}</button>`
                  )
                  .join('') +
                (models.length > 24 ? `<span class="msa-id-hint">其余 ${models.length - 24} 个可在新建助手下拉中选用</span>` : '') +
                `</div>`
              : '';
            return (
              `<div class="msa-card">` +
              `<div class="msa-card-top">` +
              `<div class="msa-card-identity">` +
              `<span class="msa-dot ${p.online ? 'is-ready' : 'is-warn'}"></span>` +
              `<span class="msa-card-name">${esc(p.name)}</span>` +
              `<span class="msa-model-tag">${esc(p.baseUrl)}</span>` +
              `</div>` +
              `<div class="msa-card-ops">` +
              (models.length > 0
                ? `<button type="button" class="msa-btn is-ghost" data-msa-expand-prov="${esc(p.id)}">${isExpanded ? '收起模型' : `选模型 (${models.length})`}</button>`
                : '') +
              `<button type="button" class="msa-btn is-ghost" data-msa-probe="${esc(p.id)}">测连通</button>` +
              `<button type="button" class="msa-btn is-ghost" data-msa-edit-prov="${esc(p.id)}">编辑</button>` +
              (!p.builtin ? `<button type="button" class="msa-btn is-danger-ghost" data-msa-del-prov="${esc(p.id)}" aria-label="删除">×</button>` : '') +
              `</div></div>` +
              `<div class="msa-provider-note">` +
              (p.online
                ? `已连接 · ${models.length} 个模型可直接点选设为助手` +
                  (p.id === 'magpie-local' ? '（无需在 Magpie 中打开 Antigravity 开关）' : '') +
                  (p.blockedLoopbackCount > 0 ? ` · 已拦截 ${p.blockedLoopbackCount} 个回环模型` : '')
                : `未连接 · ${esc(p.probeError || '请先启动对应服务')}`) +
              (p.hasKey ? ` · 密钥 ${esc(p.keyPreview)}` : '') +
              `</div>${quickModelsHtml}</div>`
            );
          })
          .join('');

        const cliRows = clis
          .map(
            (c) =>
              `<div class="msa-cli-item">` +
              `<span class="msa-dot ${c.installed ? 'is-ready' : 'is-warn'}"></span>` +
              `<strong>${esc(c.name)}</strong>` +
              `<span class="msa-cli-meta">${c.installed ? esc(c.version || '已就绪') : '未安装'}</span>` +
              `</div>`
          )
          .join('');

        return (
          `<div class="msa-toolbar">` +
          `<span class="msa-section-title">网关与模型发现</span>` +
          `<div class="msa-toolbar-right">` +
          `<button type="button" class="msa-btn is-ghost" data-msa-act="refresh">${loading ? '探测中…' : '刷新'}</button>` +
          `<button type="button" class="msa-btn is-primary" data-msa-act="new-provider">+ 添加 API 网关</button>` +
          `</div></div>` +
          `<div class="msa-list">${httpRows}</div>` +
          `<div class="msa-section-head"><span class="msa-section-title">本机官方 CLI（默认只读沙箱）</span></div>` +
          `<div class="msa-list-table">${cliRows}</div>`
        );
      }

      function renderAuditTab() {
        const audit = snapshot?.audit || [];
        if (!audit.length) {
          return `<div class="msa-empty">暂无调用记录 · 在「我的助手」点任意助手的「去对话用」试试</div>`;
        }
        return (
          `<div class="msa-list-table">` +
          audit
            .map(
              (r) =>
                `<div class="msa-audit-row">` +
                `<span class="msa-dot ${r.ok ? 'is-ready' : 'is-err'}"></span>` +
                `<strong>${esc(r.agentName || r.agentId)}</strong>` +
                `<span class="msa-model-tag">${esc(r.model || r.engine)}</span>` +
                `<span class="msa-audit-msg">${r.ok ? '成功' : esc(r.error || '失败')}</span>` +
                `<span class="msa-audit-time">${(Number(r.durationMs || 0) / 1000).toFixed(1)}s</span>` +
                `</div>`
            )
            .join('') +
          `</div>`
        );
      }

      function wireModalEvents() {
        if (!modalEl) return;
        modalEl.querySelector('[data-msa-act="close"]')?.addEventListener('click', closeModal);
        modalEl.querySelectorAll('[data-msa-tab]').forEach((btn) => {
          btn.addEventListener('click', () => {
            activeTab = btn.getAttribute('data-msa-tab') || 'agents';
            editingAgent = null;
            editingProvider = null;
            customModelInput = false;
            renderModal();
          });
        });
        modalEl.querySelectorAll('[data-msa-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            engineFilter = btn.getAttribute('data-msa-filter') || 'all';
            renderModal();
          });
        });
        modalEl.querySelector('[data-msa-act="refresh"]')?.addEventListener('click', () => void refreshSnapshot(true));
        modalEl.querySelector('[data-msa-act="new-agent"]')?.addEventListener('click', () => {
          customModelInput = false;
          editingAgent = {
            _isNew: true,
            id: '',
            name: '',
            description: '',
            engine: 'http',
            providerId: 'magpie-local',
            cliProvider: 'codex',
            model: '',
            permissionMode: 'read-only',
            reasoningEffort: '',
            timeoutSec: 120,
            systemPrompt: ''
          };
          renderModal();
        });
        modalEl.querySelector('[data-msa-act="use-parallel"]')?.addEventListener('click', () => {
          const text = buildParallelInvokePrompt(snapshot?.agents || []);
          closeModal();
          void fillComposerOrCopy(text);
        });
        modalEl.querySelector('[data-msa-act="new-provider"]')?.addEventListener('click', () => {
          editingProvider = {
            _isNew: true,
            id: '',
            name: '',
            baseUrl: '',
            authMode: 'bearer',
            enabled: true
          };
          renderModal();
        });

        // 预设一键添加
        modalEl.querySelectorAll('[data-msa-preset]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const presetId = btn.getAttribute('data-msa-preset');
            const res = await callSubagents({ action: 'addPreset', presetId });
            if (res?.ok) {
              snapshot = res;
              showToast('已添加助手，点「去对话用」即可召唤', 'ok');
              renderModal();
            } else {
              showToast(res?.error || '添加失败', 'warn');
            }
          });
        });

        // 模型来源页：点任意 Magpie 模型直接预填设为助手
        modalEl.querySelectorAll('[data-msa-quick-model]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const modelId = btn.getAttribute('data-msa-quick-model') || '';
            const providerId = btn.getAttribute('data-msa-quick-prov') || 'magpie-local';
            const shortName = modelId.includes('/') ? modelId.split('/').pop() : modelId;
            customModelInput = false;
            activeTab = 'agents';
            editingAgent = {
              _isNew: true,
              id: suggestAgentIdFromModelOrName(modelId, shortName),
              name: `${shortName} 顾问`,
              description: `使用 ${modelId} 提供独立第二视角分析与评审`,
              engine: 'http',
              providerId,
              cliProvider: 'codex',
              model: modelId,
              permissionMode: 'read-only',
              reasoningEffort: '',
              timeoutSec: 120,
              systemPrompt: '请作为独立技术顾问直接分析问题与代码，给出明确结论、风险点和可执行建议。'
            };
            renderModal();
          });
        });

        modalEl.querySelectorAll('[data-msa-expand-prov]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-msa-expand-prov') || '';
            expandedProviderId = expandedProviderId === id ? '' : id;
            renderModal();
          });
        });

        // 助手卡片操作
        modalEl.querySelectorAll('[data-msa-use]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-msa-use');
            const hit = (snapshot?.agents || []).find((a) => a.id === id);
            if (!hit) return;
            const text = buildInvokePrompt(hit);
            closeModal();
            void fillComposerOrCopy(text);
          });
        });
        modalEl.querySelectorAll('[data-msa-edit]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-msa-edit');
            const hit = (snapshot?.agents || []).find((a) => a.id === id);
            if (hit) {
              customModelInput = false;
              editingAgent = Object.assign({ _isNew: false }, hit);
              renderModal();
            }
          });
        });
        modalEl.querySelectorAll('[data-msa-toggle]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-msa-toggle');
            const res = await callSubagents({ action: 'toggleAgent', id });
            if (res?.ok) {
              snapshot = res;
              renderModal();
            }
          });
        });
        modalEl.querySelectorAll('[data-msa-del]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-msa-del');
            const res = await callSubagents({ action: 'deleteAgent', id });
            if (res?.ok) {
              snapshot = res;
              testResults.delete(id);
              showToast(`已移除助手 ${id}`, 'ok');
              renderModal();
            }
          });
        });
        modalEl.querySelectorAll('[data-msa-test]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-msa-test');
            testingAgentId = id;
            renderModal();
            const res = await callSubagents({ action: 'testAgent', id }, 90000);
            testingAgentId = '';
            testResults.set(id, res);
            renderModal();
          });
        });

        // 编辑器事件
        modalEl.querySelectorAll('[data-msa-engine]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (!editingAgent) return;
            editingAgent.id = modalEl.querySelector('#msa-f-id')?.value || editingAgent.id;
            editingAgent.name = modalEl.querySelector('#msa-f-name')?.value || editingAgent.name;
            editingAgent.description = modalEl.querySelector('#msa-f-desc')?.value || editingAgent.description;
            editingAgent.systemPrompt = modalEl.querySelector('#msa-f-prompt')?.value || editingAgent.systemPrompt;
            editingAgent.engine = btn.getAttribute('data-msa-engine') === 'cli' ? 'cli' : 'http';
            renderModal();
          });
        });
        modalEl.querySelector('#msa-f-provider')?.addEventListener('change', (e) => {
          if (!editingAgent) return;
          editingAgent.providerId = e.target.value;
          customModelInput = false;
          renderModal();
        });
        modalEl.querySelector('[data-msa-act="toggle-manual-model"]')?.addEventListener('click', () => {
          if (!editingAgent) return;
          editingAgent.model = modalEl.querySelector('#msa-f-model')?.value || editingAgent.model;
          customModelInput = !customModelInput;
          renderModal();
        });
        modalEl.querySelector('[data-msa-act="cancel-agent"]')?.addEventListener('click', () => {
          editingAgent = null;
          customModelInput = false;
          renderModal();
        });
        modalEl.querySelector('[data-msa-act="save-agent"]')?.addEventListener('click', async () => {
          const name = (modalEl.querySelector('#msa-f-name')?.value || '').trim();
          const model = (modalEl.querySelector('#msa-f-model')?.value || '').trim();
          const rawId = (modalEl.querySelector('#msa-f-id')?.value || '').trim();
          const id = rawId || suggestAgentIdFromModelOrName(model, name);
          const payload = {
            id,
            name: name || id,
            description: modalEl.querySelector('#msa-f-desc')?.value || '',
            engine: editingAgent.engine,
            providerId: modalEl.querySelector('#msa-f-provider')?.value || editingAgent.providerId || 'magpie-local',
            cliProvider: modalEl.querySelector('#msa-f-cli')?.value || editingAgent.cliProvider || 'codex',
            model,
            permissionMode: modalEl.querySelector('#msa-f-perm')?.value || 'read-only',
            reasoningEffort: modalEl.querySelector('#msa-f-effort')?.value || '',
            timeoutSec: Number(modalEl.querySelector('#msa-f-timeout')?.value || 120),
            systemPrompt: modalEl.querySelector('#msa-f-prompt')?.value || '',
            enabled: editingAgent.enabled !== false
          };
          const res = await callSubagents({ action: 'upsertAgent', agent: payload });
          if (res?.ok) {
            snapshot = res;
            editingAgent = null;
            customModelInput = false;
            showToast('助手已保存，点「去对话用」立即召唤', 'ok');
            renderModal();
          } else {
            showToast(res?.error || '保存失败', 'warn');
          }
        });

        // 来源操作
        modalEl.querySelectorAll('[data-msa-probe]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-msa-probe');
            const res = await callSubagents({ action: 'probeProvider', id });
            if (res?.ok) {
              showToast(`连接成功：发现 ${res.models?.length || 0} 个模型`, 'ok');
              void refreshSnapshot(true);
            } else {
              showToast(res?.error || '连接失败', 'warn');
            }
          });
        });
        modalEl.querySelectorAll('[data-msa-edit-prov]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-msa-edit-prov');
            const hit = (snapshot?.providers || []).find((p) => p.id === id);
            if (hit) {
              editingProvider = Object.assign({ _isNew: false }, hit);
              renderModal();
            }
          });
        });
        modalEl.querySelectorAll('[data-msa-del-prov]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-msa-del-prov');
            const res = await callSubagents({ action: 'deleteProvider', id });
            if (res?.ok) {
              snapshot = res;
              showToast(`已移除来源 ${id}`, 'ok');
              renderModal();
            } else {
              showToast(res?.error || '移除失败', 'warn');
            }
          });
        });
        modalEl.querySelector('[data-msa-act="cancel-provider"]')?.addEventListener('click', () => {
          editingProvider = null;
          renderModal();
        });
        modalEl.querySelector('[data-msa-act="save-provider"]')?.addEventListener('click', async () => {
          const name = (modalEl.querySelector('#msa-p-name')?.value || '').trim();
          const rawId = (modalEl.querySelector('#msa-p-id')?.value || '').trim();
          const payload = {
            id: rawId || suggestAgentIdFromModelOrName('', name),
            name: name || rawId,
            baseUrl: modalEl.querySelector('#msa-p-url')?.value || '',
            authMode: modalEl.querySelector('#msa-p-auth')?.value || 'none',
            apiKey: modalEl.querySelector('#msa-p-key')?.value || '',
            enabled: true
          };
          const res = await callSubagents({ action: 'upsertProvider', provider: payload });
          if (res?.ok) {
            snapshot = res;
            editingProvider = null;
            showToast('来源已保存', 'ok');
            renderModal();
          } else {
            showToast(res?.error || '保存失败', 'warn');
          }
        });
      }

      function renderModal() {
        if (!modalEl || !isOpen) return;
        const iconSvg =
          `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
          `<rect x="3" y="4" width="18" height="12" rx="3"/><path d="M8 20h8"/><path d="M12 16v4"/><circle cx="9" cy="10" r="1"/><circle cx="15" cy="10" r="1"/>` +
          `</svg>`;
        const bodyHtml =
          activeTab === 'providers'
            ? renderProvidersTab()
            : activeTab === 'audit'
              ? renderAuditTab()
              : renderAgentsTab();

        modalEl.innerHTML =
          `<div class="msa-header">` +
          `<div class="msa-title-row"><span class="msa-title-icon">${iconSvg}</span><span class="msa-title-text">外部模型 Subagent</span><kbd>⌥⇧S</kbd></div>` +
          `<div class="msa-tabs">` +
          `<button type="button" class="msa-tab${activeTab === 'agents' ? ' is-active' : ''}" data-msa-tab="agents">我的助手</button>` +
          `<button type="button" class="msa-tab${activeTab === 'providers' ? ' is-active' : ''}" data-msa-tab="providers">模型来源</button>` +
          `<button type="button" class="msa-tab${activeTab === 'audit' ? ' is-active' : ''}" data-msa-tab="audit">调用记录</button>` +
          `</div>` +
          `<button type="button" class="msa-close" data-msa-act="close" aria-label="关闭">×</button>` +
          `</div>` +
          `<div class="msa-body">${bodyHtml}</div>`;

        wireModalEvents();
      }

      const onKeyDown = (e) => {
        if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyS') {
          e.preventDefault();
          if (isOpen) closeModal();
          else openModal();
        } else if (e.key === 'Escape' && isOpen) {
          e.preventDefault();
          closeModal();
        }
      };

      document.addEventListener('keydown', onKeyDown, true);

      window.__isdouModelSubagents = {
        open: openModal,
        close: closeModal,
        isOpen: () => isOpen
      };

      window.__ag_cleanup_fns.push(() => {
        disposed = true;
        document.removeEventListener('keydown', onKeyDown, true);
        document.getElementById(BACKDROP_ID)?.remove();
        delete window.__ag_on_subagents_response;
        delete window.__isdouModelSubagents;
      });
    })();
  }
