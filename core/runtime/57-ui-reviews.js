function parseAssetReviewFile(text, filename) {
  if (!/\.html?$/i.test(filename)) return JSON.parse(text);
  // Read only generator-emitted JSON literals; never load the document as executable HTML.
  function literal(name) {
    const line = text.split('\n').find((row) => row.trimStart().startsWith('const ' + name + ' = {'));
    if (!line) return null;
    return JSON.parse(
      line
        .trim()
        .slice(('const ' + name + ' = ').length)
        .replace(/;$/, ''),
    );
  }
  const board = literal('data');
  if (!board?.boardId || !Array.isArray(board.pages))
    throw Error('请选择 ui-audit-board 生成的 HTML 或便携 JSON');
  const notes = literal('reviewNotes'),
    images = literal('referenceImages');
  for (const page of board.pages) {
    const ref = notes?.[page.id];
    if (!page.reference && ref && typeof images?.[ref.ref] === 'string')
      page.reference = { src: images[ref.ref], label: ref.area, url: ref.src };
  }
  return { ...board, kind: 'ui-audit-board', schemaVersion: 1 };
}

// UI Audit Board is rendered with trusted theme code. Imported content is data only.
function createAssetReviewPanel({ callAsset, context, openLibrary, back, closeLibrary, insert, toast, esc }) {
  const decisions = { apply: '按方案改', keep: '保留现状', revise: '另改' };
  const resumeKey = 'isdou.review.return.v1';
  let active = false,
    project = '',
    board = null,
    origin = '',
    boards = [],
    pageId = '',
    issueId = '',
    view = 'proposal',
    epoch = 0;
  let msg = '',
    busy = false,
    evidenceReady = false;
  const images = new Map();
  const panel = () => document.getElementById('isdou-assetlib-modal');
  const currentPage = () => board?.pages.find((p) => p.id === pageId);
  const currentIssue = () => currentPage()?.issues.find((i) => i.id === issueId);
  const selectedCount = () =>
    board?.pages.reduce(
      (n, p) =>
        n + p.issues.filter((i) => ['apply', 'revise'].includes(i.decision) && i.verdict !== 'pass').length,
      0,
    ) || 0;
  function stop() {
    active = false;
    epoch++;
    board = null;
    boards = [];
    images.clear();
    busy = false;
    msg = '';
  }
  async function api(action, fields = {}) {
    if (!project || context().projectId !== project) throw Error('项目已切换，请重新打开审阅');
    const version = epoch;
    const res = await callAsset({
      action: 'review.' + action,
      projectId: project,
      boardId: board?.id,
      ...fields,
    });
    if (!active || version !== epoch || context().projectId !== project) throw Error('审阅已切换');
    if (!res?.ok) throw Error(res?.error || '审阅服务未连接');
    return res;
  }
  function setBoard(res) {
    board = res.board;
    origin = res.sourceCid;
    const p = currentPage() || board.pages[0];
    pageId = p.id;
    issueId = (p.issues.find((i) => i.id === issueId) || p.issues[0])?.id || '';
  }
  async function act(fn) {
    if (busy) return;
    const v = epoch;
    busy = true;
    try {
      await fn();
    } catch (e) {
      if (active && v === epoch) {
        msg = e.message;
        const m = panel()?.querySelector('[data-review-message]');
        if (m) m.textContent = msg;
        else render();
      }
    } finally {
      if (v === epoch) busy = false;
    }
  }
  async function open(id) {
    stop();
    active = true;
    project = context().projectId;
    msg = project ? '正在读取审阅…' : '请打开项目对话，再导入审阅。';
    render();
    if (!project) return;
    await act(async () => {
      boards = (await api('list')).boards;
      if (id) setBoard(await api('get', { boardId: id }));
      msg = '';
      render();
    });
  }
  async function paintImage(img, hash) {
    const version = epoch;
    try {
      let src = images.get(hash);
      if (!src) {
        src = (await api('image', { hash })).src;
        if (images.size >= 12) images.delete(images.keys().next().value);
        images.set(hash, src);
      }
      if (version !== epoch || !img.isConnected) return;
      img.src = src;
      await img.decode();
      if (img.isConnected && img.dataset.verifyImage === '1') {
        evidenceReady = true;
        for (const b of panel().querySelectorAll('[data-verdict]')) b.disabled = false;
      }
    } catch {
      if (img.isConnected) img.alt = '截图加载失败，请重新打开此页';
    }
  }
  function btn(attr, text, on = false) {
    return (
      '<button type="button" class="al-btn' +
      (on ? ' rv-on' : '') +
      '" ' +
      attr +
      '>' +
      esc(text) +
      '</button>'
    );
  }
  function figure(label, hash, markers, verify = false) {
    if (!hash) return '<figure><figcaption>' + esc(label) + '</figcaption><p>尚未提供图片</p></figure>';
    return (
      '<figure><figcaption>' +
      esc(label) +
      ' <button type="button" class="al-btn" data-enlarge="' +
      esc(hash) +
      '">放大</button></figcaption><div class="rv-image"><img alt="' +
      esc(label) +
      '" data-hash="' +
      esc(hash) +
      '" data-verify-image="' +
      Number(verify) +
      '">' +
      (markers || [])
        .map((i, n) =>
          Number.isFinite(i.x) && Number.isFinite(i.y)
            ? '<button class="rv-pin" data-issue="' +
              esc(i.id) +
              '" aria-label="' +
              esc(i.title) +
              '" style="left:' +
              i.x * 100 +
              '%;top:' +
              i.y * 100 +
              '%">' +
              (n + 1) +
              '</button>'
            : '',
        )
        .join('') +
      '</div></figure>'
    );
  }
  function render() {
    if (!active || !panel()) return;
    const p = currentPage(),
      i = currentIssue();
    evidenceReady = false;
    const controls =
      '<header class="rv-head">' +
      btn('data-back', '资产库') +
      '<b>界面审阅</b><span class="rv-spacer"></span>' +
      btn('data-import', '导入并关联当前对话') +
      btn('data-close-review', '关闭') +
      '</header>';
    const list = boards.map((b) => btn('data-board="' + esc(b.id) + '"', b.title)).join('');
    let body =
      '<main class="rv-list"><h2>当前项目的审阅</h2>' +
      (list || '<p>导入 .ui-audit.json，继续审阅这个项目。</p>') +
      '</main>';
    if (board && p) {
      const tabs = ['proposal', 'reference', 'after'].filter(
        (k) => k === 'proposal' || (k === 'reference' ? p.reference : i?.evidence),
      );
      if (!tabs.includes(view)) view = 'proposal';
      const choice =
        view === 'reference' ? p.reference?.hash : view === 'after' ? i?.evidence?.hash : p.proposal;
      body =
        '<div class="rv-body"><nav>' +
        btn('data-all', '‹ 全部审阅') +
        '<h3>' +
        esc(board.title) +
        '</h3>' +
        board.pages.map((a) => btn('data-page="' + esc(a.id) + '"', a.title, a.id === pageId)).join('') +
        '</nav><main><div class="rv-tools"><h2>' +
        esc(p.title) +
        '</h2>' +
        tabs
          .map((k) =>
            btn(
              'data-view="' + k + '"',
              { proposal: '改进稿', reference: '参考图', after: '修后实拍' }[k],
              view === k,
            ),
          )
          .join('') +
        '</div><div class="rv-compare">' +
        figure('现状', p.before, p.issues) +
        figure(
          view === 'reference' ? p.reference.label : view === 'after' ? '修后实拍' : '改进稿',
          choice,
          null,
          view === 'after',
        ) +
        '</div>' +
        (view === 'reference'
          ? '<a href="' +
            esc(p.reference.url) +
            '" target="_blank" rel="noopener noreferrer">查看参考来源</a>'
          : '') +
        p.issues
          .map((a, n) =>
            btn(
              'data-issue="' + esc(a.id) + '"',
              n +
                1 +
                '. ' +
                a.title +
                ' · ' +
                (a.verdict === 'pass'
                  ? '已通过'
                  : a.verdict === 'rework'
                    ? '继续调整'
                    : decisions[a.decision] || '待决定'),
              a.id === issueId,
            ),
          )
          .join('') +
        (i
          ? '<section class="rv-issue"><h3>' +
            esc(i.title) +
            '</h3><p>' +
            esc(i.detail) +
            '</p><p><strong>拟改</strong>　' +
            esc(i.proposal || '请填写备注') +
            '</p><label>备注（点处理方式保存）<textarea data-note rows="2" maxlength="4000">' +
            esc(i.note || '') +
            '</textarea></label><div class="rv-tools">' +
            Object.entries(decisions)
              .map(([k, t]) => btn('data-decide="' + k + '"', t, i.decision === k))
              .join('') +
            '</div>' +
            (['apply', 'revise'].includes(i.decision)
              ? '<label>修后说明<input data-evidence-note maxlength="4000" placeholder="实拍验证了什么，或还需要调整什么？"></label><div class="rv-tools">' +
                btn('data-evidence', '补充修后实拍') +
                (view === 'after' && i.evidence
                  ? btn('data-verdict="pass" disabled', '验收通过', i.verdict === 'pass') +
                    btn('data-verdict="rework" disabled', '继续调整', i.verdict === 'rework')
                  : '') +
                '</div>'
              : '') +
            (i.evidence && view === 'after'
              ? '<p>' + esc(i.evidence.result) + (i.reason ? ' · ' + esc(i.reason) : '') + '</p>'
              : '') +
            '</section>'
          : '') +
        '</main></div>' +
        '<footer class="rv-foot">' +
        btn(
          'data-fill ' + (selectedCount() ? '' : 'disabled'),
          '将 ' + selectedCount() + ' 项改动填入原对话',
        ) +
        btn('data-export', '导出反馈') +
        '</footer>';
    }
    panel().innerHTML =
      '<div class="rv-root">' +
      controls +
      '<p role="status" data-review-message>' +
      esc(msg) +
      '</p>' +
      body +
      '</div>';
    const root = panel().querySelector('.rv-root');
    root.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b || busy) return;
      const d = b.dataset;
      if ('enlarge' in d) {
        const img = root.querySelector('img[data-hash="' + d.enlarge + '"]');
        if (!img?.complete || !img.naturalWidth) return;
        const dlg = document.createElement('dialog');
        dlg.className = 'rv-zoom';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = '关闭';
        btn.className = 'al-btn';
        btn.onclick = () => dlg.close();
        const full = new Image();
        full.src = img.src;
        full.alt = img.alt;
        dlg.append(btn, full);
        root.append(dlg);
        dlg.onclose = () => dlg.remove();
        dlg.showModal();
        return;
      }
      if ('back' in d) {
        stop();
        back();
        return;
      }
      if ('closeReview' in d) {
        closeLibrary();
        return;
      }
      if ('all' in d) {
        void open();
        return;
      }
      if ('import' in d) {
        chooseFile(false);
        return;
      }
      if ('evidence' in d) {
        chooseFile(true);
        return;
      }
      if ('page' in d) {
        pageId = d.page;
        issueId = currentPage().issues[0]?.id || '';
        view = 'proposal';
        msg = '';
        render();
        return;
      }
      if ('issue' in d) {
        issueId = d.issue;
        msg = '';
        render();
        return;
      }
      if ('view' in d) {
        view = d.view;
        render();
        return;
      }
      void act(async () => {
        if (d.board) {
          pageId = '';
          issueId = '';
          setBoard(await api('get', { boardId: d.board }));
        }
        if (d.decide)
          setBoard(
            await api('decide', {
              pageId,
              issueId,
              decision: d.decide,
              note: root.querySelector('[data-note]').value,
            }),
          );
        if (d.verdict && evidenceReady)
          setBoard(
            await api('verify', {
              pageId,
              issueId,
              hash: currentIssue().evidence.hash,
              verdict: d.verdict,
              reason: root.querySelector('[data-evidence-note]')?.value,
            }),
          );
        if ('fill' in d) {
          await handoff();
          return;
        }
        if ('export' in d) {
          const { feedback } = await api('feedback');
          const url = URL.createObjectURL(
            new Blob([JSON.stringify(feedback, null, 2)], { type: 'application/json' }),
          );
          const link = document.createElement('a');
          link.href = url;
          link.download = board.id + '-feedback.json';
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          return;
        }
        msg = '';
        render();
      });
    };
    root.querySelectorAll('img[data-hash]').forEach((el) => void paintImage(el, el.dataset.hash));
  }
  function chooseFile(after) {
    if (after && !panel().querySelector('[data-evidence-note]')?.value.trim()) {
      panel().querySelector('[data-review-message]').textContent = '请先填写修后说明';
      panel().querySelector('[data-evidence-note]')?.focus();
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = after ? 'image/png,image/jpeg,image/webp' : '.json,.html';
    const version = epoch,
      target = { pageId, issueId };
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file || version !== epoch) return;
      void act(async () => {
        if (file.size > (after ? 10 : 32) * 1024 * 1024) throw Error('文件过大，请压缩截图');
        if (after) {
          const result = panel().querySelector('[data-evidence-note]')?.value.trim();
          if (!result) throw Error('请先填写修后说明，再选择截图');
          const src = await new Promise((ok, no) => {
            const r = new FileReader();
            r.onload = () => ok(r.result);
            r.onerror = no;
            r.readAsDataURL(file);
          });
          setBoard(await api('evidence', { ...target, image: { src }, result }));
          view = 'after';
        } else {
          const raw = parseAssetReviewFile(await file.text(), file.name);
          await importBoard(raw);
        }
        msg = '已保存到当前项目';
        render();
      });
    };
    input.click();
  }
  async function importBoard(raw) {
    const res = await api('import', { boardId: raw.boardId, sourceCid: context().cascadeId, board: raw });
    setBoard(res);
    view = 'proposal';
  }
  async function handoff(fromReturn = false) {
    const note = panel()?.querySelector('[data-note]');
    if (note && note.value.trim() !== (currentIssue()?.note || ''))
      throw Error('请先点击处理方式保存当前备注');
    const res = await api('handoff');
    const hasDraft = (editor) =>
      !!editor &&
      (editor.textContent.replace(/[\u200b-\u200d\ufeff\s]/g, '') ||
        editor.querySelector('img,[contenteditable="false"]') ||
        editor.closest('.surface-composer')?.querySelector('[data-testid*="attachment-chip"]') ||
        [...(editor.closest('.surface-composer')?.querySelectorAll('input[type="file"]') || [])].some(
          (input) => input.files?.length,
        ));
    const editors = [...document.querySelectorAll('.surface-composer [data-lexical-editor="true"]')].filter(
      (e) => e.getClientRects().length && !e.closest('[data-testid*="side-question"]'),
    );
    if (context().cascadeId !== res.sourceCid) {
      if (fromReturn) throw Error('来源对话尚未就绪');
      if (editors.some(hasDraft)) throw Error('当前有草稿，请先保存，再返回来源对话');
      const url = new URL('/c/' + encodeURIComponent(origin), location.origin);
      url.searchParams.set('project', project);
      sessionStorage.setItem(
        resumeKey,
        JSON.stringify({ id: board.id, cid: origin, project, at: Date.now() }),
      );
      location.assign(url.href);
      return;
    }
    const editor =
      editors.find((e) => e.closest('[data-cascade-id]')?.dataset.cascadeId === res.sourceCid) ||
      (editors.length === 1 && !editors[0].closest('[data-cascade-id]') ? editors[0] : null);
    if (!editor) throw Error('尚未找到来源对话的主输入框，请重试');
    if (hasDraft(editor)) throw Error('来源对话已有草稿或附件，请先处理');
    if (!insert(editor, res.text) || !editor.textContent.includes(board.title))
      throw Error('未能确认写入，请检查输入框');
    closeLibrary();
    toast('审阅决定已填入原对话，请检查后发送', 'ok');
  }
  let resumeTimer = 0;
  function resume() {
    let data;
    try {
      data = JSON.parse(sessionStorage.getItem(resumeKey));
    } catch {
      return;
    }
    if (!data) return;
    if (context().cascadeId !== data.cid || Date.now() - data.at > 15000) {
      sessionStorage.removeItem(resumeKey);
      return;
    }
    if (
      context().projectId !== data.project ||
      !document.querySelector('.surface-composer [data-lexical-editor="true"]')
    ) {
      resumeTimer = setTimeout(resume, 200);
      return;
    }
    sessionStorage.removeItem(resumeKey);
    openLibrary();
    void open(data.id).then(() => {
      if (active && board?.id === data.id) void act(() => handoff(true));
    });
  }
  function discover(root) {
    if (!root?.querySelectorAll) return;
    const nodes = [...(root.matches?.('pre,a[href]') ? [root] : []), ...root.querySelectorAll('pre,a[href]')];
    for (const node of nodes) {
      if (
        node.dataset.reviewCard ||
        !node.closest('[data-markdown-root]') ||
        node.closest('[data-testid*="side-question"]')
      )
        continue;
      let raw = null,
        knownId = '';
      if (node.tagName === 'A') {
        const file = (node.getAttribute('href') || '').split(/[?#]/)[0];
        const match = file.match(/(?:^|\/)([\w-]+)\.ui-audit\.json$/i);
        if (!match) continue;
        knownId = match[1];
      } else {
        const text = node.querySelector('code')?.textContent || node.textContent;
        if (!text.slice(0, 1500).includes('"ui-audit-board"') || text.length > 32 * 1024 * 1024) continue;
        try {
          raw = JSON.parse(text);
        } catch {
          continue;
        }
        if (raw.kind !== 'ui-audit-board' || !Array.isArray(raw.pages)) continue;
        knownId = raw.boardId;
      }
      node.dataset.reviewCard = '1';
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'al-btn rv-card';
      card.textContent = '打开审阅 · ' + (raw?.title || knownId);
      card.onclick = async () => {
        openLibrary();
        await open();
        if (!raw && boards.some((b) => b.id === knownId)) {
          await open(knownId);
          return;
        }
        if (!raw) {
          msg = '首次打开，请选择这份审阅包。';
          render();
          chooseFile(false);
          return;
        }
        await act(async () => {
          await importBoard(raw);
          msg = '';
          render();
        });
      };
      node.after(card);
    }
  }
  function destroy() {
    clearTimeout(resumeTimer);
    stop();
    for (const card of document.querySelectorAll('.rv-card')) card.remove();
    for (const source of document.querySelectorAll('[data-review-card]')) delete source.dataset.reviewCard;
  }
  return {
    open,
    stop,
    destroy,
    resume,
    discover,
    get active() {
      return active;
    },
  };
}
