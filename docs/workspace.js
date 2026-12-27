/* Website product workspace. Demonstrates real module UI without host integration. */
(() => {
  'use strict';
  const $ = (q, r = document) => r.querySelector(q);
  const $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => `<i data-ws-icon="${name}" aria-hidden="true"></i>`;
  const host = $('#daylight-workspace');
  if (!host) return;
  const state = {
    lang: window.DaylightWorkspaceI18n?.lang || (document.documentElement.lang === 'zh-CN' ? 'zh' : 'en'),
    modal: '', skillTab: 'audit', skillQuery: '', skillCategory: '全部', skillSource: 'agy',
    worktree: 'orca', worktreeFilter: 'all', worktreeSource: 'all', worktreeConfirm: false,
    assetScope: 'project', assetKind: 'all', assetGroup: 'all', assetQuery: '', assetDetail: '',
    modelTab: 'orchestrator', orchestrator: true, executor: 'Codex 代码二审官', reviewer: 'Claude 架构挑刺员',
    boardMode: 'board', boardFilter: 'all', boardDetail: '', recordKind: '功能',
    theme: 'light', master: true, roaming: true, pet: '像素小豆', quotaView: 'quota',
    activity: false, feedFilter: 'all', forkCreated: false, approval: false, resume: false,
    modules: { theme:true, composerBar:true, companion:true, i18n:true, metrics:true, assetLibrary:true, filePreview:true, projectBoard:true, skillDex:true, worktreeCleaner:true, articleStudio:true, conversationFork:true, promptSuggestions:false, projectHider:true, accountSwitcher:true, folderDrop:true, approvalBar:true, modelSubagents:true, nodeScanner:true, quotaResume:true, deadlockHealer:true, zoomShortcuts:true, cdpAutoRelaunch:true, customCss:true, customJs:true },
    archived: ['legacy-web-scraper'],
    records: [{kind:'功能',text:'原生级外部模型编排与 @子Agent',done:true},{kind:'行动',text:'逐页核对真实工作区界面',done:false}]
  };
  const copy = {
    zh: { search:'搜索', assets:'UI 资产库', board:'项目看板', pinned:'Pinned', projects:'项目', hidden:'隐藏 5', more:'Show 14 More', newChat:'新建对话', input:'输入任何问题，@ 提及，/ 执行操作', model:'4 Hydrogen', quota:'5h >99% · 周 63%', context:'上下文已用 48%', speed:'极速', demo:'交互预览 · 演示数据，不连接本地客户端', close:'关闭', refresh:'刷新', library:'UI 资产库', skills:'SkillDex', cleaner:'Worktree Cleaner', models:'外部模型 Subagent', settings:'isdou 主题', nodes:'AI 节点送中体检台', insert:'填入', restore:'恢复', archive:'归档', remaining:'剩余额度', usage:'会话用量', account:'账号', otherAccount:'使用其他账号…' },
    en: { search:'Search', assets:'UI Assets', board:'Project board', pinned:'Pinned', projects:'Projects', hidden:'Hidden 5', more:'Show 14 More', newChat:'New conversation', input:'Ask anything, @ to mention, / for actions', model:'4 Hydrogen', quota:'5h >99% · 7D 63%', context:'48% context used', speed:'Fast', demo:'Interactive preview · demonstration data only', close:'Close', refresh:'Refresh', library:'UI Assets', skills:'SkillDex', cleaner:'Worktree Cleaner', models:'External Subagents', settings:'isdou Theme', nodes:'AI Node Diagnostics', insert:'Insert', restore:'Restore', archive:'Archive', remaining:'Remaining quota', usage:'Session usage', account:'Accounts', otherAccount:'Use another account…' }
  };
  const t = () => ({ ...copy[state.lang], ...(window.DaylightWorkspaceI18n?.t || {}) });
  const pets = ['像素小豆','长腿小豆','能量槽小豆','天线小豆','云朵小豆','护目镜小豆','海浪小豆','花火小豆','魔方小豆','极光框小豆','歪头团子','绳结小豆','星环小豆'];
  const petIds = ['xiaodou-claude-code','xiaodou-antigravity','xiaodou-opencode','xiaodou-cline','xiaodou-codex','xiaodou-github-copilot','xiaodou-windsurf','xiaodou-claude','xiaodou-cursor','xiaodou-gemini-cli','xiaodou-grok-bot','xiaodou-chatgpt','xiaodou-grok'];
  const pet = (index = 0) => `<img src="/images/companions/${petIds[index]}.webp" alt="${pets[index]}" loading="lazy">`;
  const skills = [
    {id:'swift',name:'swiftui-pro',source:'AGY Plugin',cat:'iOS / Swift',count:64,desc:'全面审查 SwiftUI 状态管理、现代 API 与 iOS 26 性能。',prompt:'/swiftui-pro 审查当前视图状态管理与渲染性能'},
    {id:'frontend',name:'frontend-design',source:'Shared',cat:'UI / 动效',count:49,desc:'构建有明确视觉方向、真实内容与细致交互的前端界面。',prompt:'/frontend-design 优化当前界面的视觉层级'},
    {id:'reach',name:'agent-reach',source:'AGY Plugin',cat:'社媒运营',count:37,desc:'从公开平台获取内容、讨论和参考来源，支持多种信息渠道。',prompt:'/agent-reach 调研这个主题的公开讨论'},
    {id:'release',name:'asc-release-flow',source:'Claude',cat:'开发工具',count:29,desc:'管理 iOS 构建、TestFlight 与 App Store 发布流程。',prompt:'/asc-release-flow 检查当前构建与发布状态'},
    {id:'karpathy',name:'karpathy-guidelines',source:'Codex',cat:'产品 / 商业',count:18,desc:'用清晰、克制的工程原则审视实现选择与复杂度。',prompt:'/karpathy-guidelines 检查这次实现是否过度设计'},
    {id:'legacy-web-scraper',name:'legacy-web-scraper',source:'Codex',cat:'其他',count:0,desc:'旧版内容采集技能，可以收纳到备份目录并随时恢复。',prompt:'/legacy-web-scraper 检查内容来源'}
  ];
  const worktrees = [
    {id:'baseline',name:'客栈',source:'Codex',branch:'codex/recovery-002-clean-baseline',size:'1.36 GB',status:'有未提交修改',time:'113 天前',cache:'0 B',precious:0},
    {id:'orca',name:'orca',source:'Git',branch:'fix/setup-trust-prompt-host',size:'691.1 MB',status:'未推送提交',time:'14 小时前',cache:'309.1 MB',precious:2},
    {id:'current',name:'xiaodou',source:'Codex',branch:'feature/macos-current',size:'625.9 MB',status:'有未提交修改',time:'51 天前',cache:'126.2 MB',precious:1},
    {id:'release',name:'xiaodou',source:'Codex',branch:'codex/ios-1.2-release',size:'448.2 MB',status:'有未提交修改',time:'25 天前',cache:'68.4 MB',precious:0},
    {id:'submit',name:'xiaodou',source:'Codex',branch:'codex/ios-1.2-submit',size:'98.5 MB',status:'有未提交修改',time:'25 天前',cache:'25.8 KB',precious:0},
    {id:'detached',name:'xiaodou',source:'Codex',branch:'detached@ad921e9',size:'73.3 MB',status:'有未提交修改',time:'24 天前',cache:'0 B',precious:0}
  ];
  const assets = [
    {id:'daylight',name:'daylight-workspace.html',kind:'HTML 原型',size:'18.4 KB',scope:'project',type:'landing',group:'工作区'},
    {id:'overview',name:'project-overview.html',kind:'HTML 原型',size:'24.1 KB',scope:'project',type:'dashboard',group:'工作区'},
    {id:'logo',name:'xiaodou-mascot.png',kind:'图片',size:'130.8 KB',scope:'shared',type:'logo',group:'品牌'},
    {id:'tokens',name:'00-tokens.css',kind:'代码',size:'10.7 KB',scope:'project',type:'code',group:'工作区'},
    {id:'mark',name:'workspace-mark.svg',kind:'图片',size:'3.2 KB',scope:'project',type:'mark',group:'品牌'},
    {id:'brief',name:'project-brief.md',kind:'文档',size:'8.2 KB',scope:'shared',type:'doc',group:'文档'}
  ];
  const boardProjects = [
    {name:'antigravity-isdou-theme',mark:'AI',status:'开发中',branch:'main',count:33,desc:'零改官方签名主程序 · 本地 CDP 毫秒热加载 · 可逆增强。',time:'刚刚'},
    {name:'Linny',mark:'LI',status:'想法中',branch:'main',count:4,desc:'本地优先的 Linear 上下文路由。',time:'2 天前'},
    {name:'SamePage',mark:'SP',status:'测试中',branch:'codex/macos',count:8,desc:'原生窗口与会话状态保持同步。',time:'2 天前'},
    {name:'DSHarness',mark:'DS',status:'想法中',branch:'main',count:2,desc:'设计系统、插件与真实界面的验证工具。',time:'4 天前'},
    {name:'Whiffbook · 闻香簿',mark:'WH',status:'已上线',branch:'first-launch',count:19,desc:'记录每一种香气，以及它带来的感受。',time:'10 天前'},
    {name:'1key',mark:'1K',status:'已暂停',branch:'main',count:3,desc:'集中管理本地工作区配置。',time:'9 天前'}
  ];
  const moduleInfo = [
    ['theme','极简主题与侧栏','panel-left','appearance'],['composerBar','推理档位与配额徽章','sliders','appearance'],['companion','小豆工作台伴侣','pet','appearance'],['i18n','中文界面本地化','globe','appearance'],['metrics','会话与回答统计','activity','appearance'],
    ['assetLibrary','UI 参考图资产库','grid','productivity','assets'],['filePreview','右侧文件渲染预览','file','productivity','file-preview'],['projectBoard','项目进度看板','board','productivity','board'],['skillDex','SkillDex 技能图鉴','sparkles','productivity','skills'],['worktreeCleaner','Worktree 清理工作台','branch','productivity','worktree'],['articleStudio','Article Studio 写作插件','file','productivity','article'],['conversationFork','对话分支 Fork','fork','productivity','fork'],['promptSuggestions','Tab 提示词联想','file','productivity'],['projectHider','侧栏项目隐藏','eye-off','productivity','hide-project'],['accountSwitcher','原生一键切号','users','productivity','accounts'],['folderDrop','拖放文件夹打开项目','folder','productivity','folder'],['approvalBar','后台审批悬浮条与返航','shield','productivity','approval'],['modelSubagents','外部模型 Subagent 工坊','bot','productivity','models'],['nodeScanner','AI 节点送中体检台','activity','productivity','nodes'],['quotaResume','配额恢复自动续跑','history','productivity','resume'],
    ['deadlockHealer','设置防卡死修复','shield','system'],['zoomShortcuts','缩放快捷键','zoom','system'],['cdpAutoRelaunch','CDP 守护与自动重连','refresh','system'],['customCss','自定义 CSS 样式','code','system'],['customJs','自定义 JS 脚本','code','system']
  ];
  function icons() {
    $$('[data-ws-icon]', host).forEach(el => { if (!el.textContent) el.textContent = iconChar(el.dataset.wsIcon); });
  }
  function iconChar(name) {
    return ({search:'⌕',grid:'▦',board:'▥',bell:'♪',sliders:'☷',folder:'▱',edit:'□',history:'↺',blocks:'▤',sparkles:'✧',branch:'⌘',refresh:'↻',settings:'⚙','arrow-left':'←','arrow-right':'→',chevron:'⌄',x:'×',more:'···',file:'▤',copy:'▣',up:'♧',down:'♤',fork:'⑂',bookmark:'▢',image:'▧',plus:'+',model:'✦',gauge:'◔',speed:'↯',mic:'♩',send:'↑',bot:'▣',close:'×',shield:'♢',activity:'∿',globe:'◎',lock:'▢',code:'<>',zoom:'⌕',users:'♧','eye-off':'◌','panel-left':'◫',pet:'♧',upload:'↑',trash:'♲',check:'✓'}[name] || '·');
  }
  function toast(text) { const el=$('#ws-toast');el.textContent=text;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),2800); }
  function sidebarProjects() {
    return `<div class="ws-side-heading">${t().pinned}</div>${[['Comparing T3 Code, Orca, And…','19h'],['GitHub Repository Code Review','11d'],['AI Product Manager Career Dir…','11d'],['OpenProject 交接与配置确认','2d']].map(([title,time])=>`<button class="ws-pinned-row" data-action="thread"><span>${title}</span><time>${time}</time></button>`).join('')}<div class="ws-side-heading"><span>${t().projects}</span><button data-action="hidden-projects">${icon('eye-off')}${t().hidden}</button></div><button class="ws-project-head" data-action="project-menu"><span class="ws-project-mark">AI</span><strong>antigravity-isdou-theme</strong>${icon('chevron')}</button><div class="ws-thread-group">${[['Editing Promotional Scr…','main','','running'],['Improving Agent Install…','main','12h',''],['Obsidian Virtual Pet De…','main','14h',''],['Douyin Open CLI Instal…','main','18h','active'],['Sidebar Chat Organizat…','main','21h',''],['ORCA PR Discussion An…','main','22h','']].map(([title,branch,time,status])=>`<button class="ws-thread ${status==='active'?'active':''}" data-action="thread"><span class="ws-thread-title"><strong>${title}</strong>${status==='running'?'<i></i>':''}<time>${time}</time></span><span class="ws-thread-meta">${icon('branch')}${branch}${title.startsWith('ORCA')?'<span class="pr">#56088</span>':''}<span class="ws-plus">+</span></span></button>`).join('')}</div><button class="ws-show-more" data-action="more-projects">${t().more}</button>${[['LI','Linny',4],['SP','SamePage',8],['DS','DSHarness',2],['1K','1key',3],['WH','Whiffbook · 闻香簿',19],['XI','xiaodou',46]].map(([mark,name,count])=>`<button class="ws-collapsed-project" data-action="thread"><span class="ws-project-mark">${mark}</span><span>${name}</span><small>${count}</small>${icon('arrow-right')}</button>`).join('')}`;
  }
  function activityFeed() {
    const rows=[['Editing Promotional Screen Recording Video','已完成','main','','提醒'],['Install Komako Workshop Structure','','main','5m','提醒'],['Improving Agent Installation Instructions','','main','12h','全部'],['Obsidian Virtual Pet Development','','main','14h','全部'],['Douyin Open CLI Installation Guide','','main','18h','全部'],['Sidebar Chat Organization Feature','','main','21h','全部'],['ORCA PR Discussion And Feature Review','','main','21h','提醒'],['iOS macOS 合规扫描工具','','main','23h','全部']];
    return `<div class="ws-feed-tabs">${[['all','全部'],['reminders','提醒'],['read','已读']].map(([id,label])=>`<button class="${state.feedFilter===id?'active':''}" data-feed="${id}">${label}${id==='reminders'?' <span class="ws-badge green">1</span>':''}</button>`).join('')}<span></span><button data-action="mark-read" aria-label="全部已读">${icon('check')}</button><button data-action="activity" aria-label="返回项目">${icon('folder')}</button></div>${rows.filter(r=>state.feedFilter==='all'||state.feedFilter==='reminders'&&r[4]==='提醒'||state.feedFilter==='read'&&r[4]!=='提醒').map(([title,status,branch,time,kind])=>`<div class="ws-feed-project"><span class="ws-project-mark">AI</span>antigravity-isdou-theme${status?`<span class="ws-feed-status">${icon('check')}${status}</span>`:''}</div><button class="ws-feed-item" data-action="thread"><strong>${title}</strong><small>${icon('branch')}${branch}<time>${time}</time></small></button>`).join('')}`;
  }
  function conversationContent() {
    const localized = {
      en: {
        intro:'Installed successfully. Your configured CLI is available in the current PATH.',
        detail:'The project uses the existing Antigravity runtime and permissions. The enhancement adds local project organization, quota visibility, reusable assets and independent model review without patching the signed application.',
        one:'1. Keep background work visible',
        oneBody:'See running, completed and waiting conversations across projects, with background approvals beside the current composer.',
        two:'2. Reuse the work a conversation creates',
        twoBody:'Save generated images, HTML, SVG, documents and code to the current project. Type @@ to bring an asset into the next conversation.',
        three:'3. Get a second opinion in context',
        threeBody:'Delegate a bounded review to your configured Codex, Claude Code or Gemini CLI. External token usage remains separate from the primary model quota.',
        four:'4. Preserve another direction',
        fourBody:'Fork from a historical response, preserve the original conversation and compare an alternative approach in an optional Git worktree.',
        qrBody:'Use the native authentication flow to finish signing in. The interface keeps the current project, draft and permission context visible while you verify.',
        expiry:'Valid until',
        fileHint:'Open the local preview to inspect the generated artifact safely, or continue in this conversation.',
        confirmedBody:'The sign-in result is verified in this demonstration. Your original conversation and unsent draft are preserved.'
      },
      ja: {
        intro:'インストールが完了しました。設定した CLI は現在の PATH から利用できます。',
        detail:'プロジェクトの実行と権限確認は Antigravity に残したまま、プロジェクト管理・クォータ・再利用アセット・独立レビューを追加します。署名済みアプリには手を加えません。',
        one:'1. バックグラウンドの作業を可視化',
        oneBody:'複数プロジェクトの実行中・完了・待機中の会話をまとめ、現在の入力欄の近くで承認できます。',
        two:'2. 会話で作ったものを再利用',
        twoBody:'生成した画像・HTML・SVG・ドキュメント・コードをプロジェクトに保存し、@@ で次の会話に参照できます。',
        three:'3. 同じ文脈でセカンドオピニオン',
        threeBody:'設定した Codex / Claude Code / Gemini CLI にレビューを委任できます。外部トークンは本体クォータと別に集計します。',
        four:'4. 別の方向も残す',
        fourBody:'過去の回答から分岐して元の会話を残し、必要なら Git Worktree で別案を比較できます。',
        qrBody:'ネイティブの認証フローでログインを完了します。確認中も現在のプロジェクト・下書き・権限の文脈を保持します。',
        expiry:'有効期限',
        fileHint:'生成したアセットを安全なプレビューで確認するか、この会話で続きを進められます。',
        confirmedBody:'このデモではログイン結果を確認済みです。元の会話と未送信の下書きは保持されます。'
      },
      ko: {
        intro:'설치가 완료되었습니다. 설정한 CLI를 현재 PATH에서 바로 사용할 수 있습니다.',
        detail:'실행과 권한은 Antigravity에 그대로 두고 프로젝트 관리, 쿼터, 에셋 재사용, 독립 모델 리뷰를 추가합니다. 서명된 앱은 수정하지 않습니다.',
        one:'1. 백그라운드 작업을 한눈에 확인',
        oneBody:'여러 프로젝트의 실행·완료·대기 중인 대화를 모아 보고, 현재 입력창에서 백그라운드 승인을 처리할 수 있습니다.',
        two:'2. 대화에서 만든 결과물 재사용',
        twoBody:'생성한 이미지·HTML·SVG·문서·코드를 프로젝트에 저장하고 @@ 로 다음 대화에 참조할 수 있습니다.',
        three:'3. 같은 맥락에서 세컨드 오피니언',
        threeBody:'설정한 Codex / Claude Code / Gemini CLI에 검토를 맡길 수 있습니다. 외부 토큰 사용량은 기본 쿼터와 분리됩니다.',
        four:'4. 다른 방향도 그대로 보존',
        fourBody:'이전 답변에서 대화를 분기하고 원본을 유지하며, 필요하면 Git Worktree에서 다른 방법을 비교할 수 있습니다.',
        qrBody:'네이티브 인증 흐름으로 로그인을 완료합니다. 확인하는 동안 현재 프로젝트, 초안, 권한 맥락을 유지합니다.',
        expiry:'유효 기간',
        fileHint:'생성한 에셋을 안전한 미리보기에서 확인하거나 현재 대화에서 계속할 수 있습니다.',
        confirmedBody:'이 데모에서는 로그인 결과를 확인했습니다. 원래 대화와 전송하지 않은 초안은 그대로 유지됩니다.'
      },
      zh: {
        intro:'装好啦，而且 <code>~/.local/bin</code> 已经就在你的默认 <code>PATH</code> 里，开箱即用。',
        detail:'项目仍使用 Antigravity 原生运行环境与权限。增强套件只通过本地方式补齐项目管理、额度可见性、素材复用与独立审阅，不修改签名主程序。',
        one:'1. 后台工作集中可见',
        oneBody:'把多个项目里运行中、已完成和等待确认的对话放在一起，在当前输入区处理后台审批，不必离开正在做的事。',
        two:'2. 对话生成的素材可以复用',
        twoBody:'把生成图片、HTML、SVG、文档与代码保存到当前项目，输入 @@ 就能把参考带进下一次对话。',
        three:'3. 在当前上下文里获得第二意见',
        threeBody:'把明确的审阅任务委派给你配置的 Codex、Claude Code 或 Gemini CLI；外部 Token 与主模型额度独立统计。',
        four:'4. 保留另一种方案',
        fourBody:'从历史回答分叉，保留原对话；需要时在独立 Git Worktree 中探索，再比较不同方向的结果。',
        qrBody:'请用抖音「扫一扫」扫描下方二维码完成登录。使用前请阅读 CLI 使用说明并知悉可能风险，完成后回复「已确认」，我会核对登录结果。',
        expiry:'有效期至',
        fileHint:'如果上面的本地图片没有直接渲染出来，也可以点击打开本地文件，安全预览后再继续当前对话。',
        confirmedBody:'登录已经核对通过，你的抖音账号现在已经成功连上 <code>douyin-open-cli</code> 了！当前登录凭据有效期到 <code>2026-12-05 01:31</code>，过期后支持自动续期。'
      }
    }[state.lang] || null;
    const c = localized || {
      intro:'Installed successfully. Your configured CLI is available in the current PATH.',detail:'',one:'',oneBody:'',two:'',twoBody:'',three:'',threeBody:'',four:'',fourBody:'',qrBody:'',expiry:'',fileHint:'',confirmedBody:''
    };
    const fork = state.forkCreated ? `<div class="ws-fork-lineage">${icon('fork')}<span>${t().forkParent} <button data-action="lineage-root">Douyin Open CLI Installation Guide</button></span><button data-action="rename-fork">${t().rename}</button><button data-action="compare-fork">${t().compare}</button><button data-action="fork-children">${t().children}</button></div>` : '';
    const metrics = `<div class="ws-turn-metrics"><span>${t().metrics} · In 291k · Out 1.9k · Cache 93.4% · 193 tok/s</span><button data-action="copy" aria-label="Copy">${icon('copy')}</button><button aria-label="Helpful">${icon('up')}</button><button aria-label="Not helpful">${icon('down')}</button><button data-action="fork" aria-label="Fork this response">${icon('fork')}</button><button data-action="save-asset" aria-label="Save asset">${icon('bookmark')}</button><span>${t().ago}</span></div>`;
    return `${fork}<div class="ws-worked">${t().worked} ${icon('arrow-right')}</div><section class="ws-answer"><p>${c.intro}</p><p>${c.detail}</p><h2>${c.one}</h2><p>${c.oneBody}</p><h2>${c.two}</h2><p>${c.twoBody}</p><h2>${c.three}</h2><p>${c.threeBody}</p><h2>${c.four}</h2><p>${c.fourBody}</p></section>${metrics}<div class="ws-user-turn">${t().userQr}</div><div class="ws-worked">${t().worked13} ${icon('arrow-right')}</div><section class="ws-answer"><p>${c.qrBody}</p><button class="ws-attachment" data-action="file-preview">${icon('image')}douyin-login-820989443.png</button><ul><li><strong>${c.expiry}:</strong><code>2026-12-04 19:39:41</code> <code>+08:00</code></li><li>${c.fileHint}</li></ul></section>${metrics}<div class="ws-user-turn">${t().userConfirmed}</div><div class="ws-worked">${t().worked7} ${icon('arrow-right')}</div><section class="ws-answer"><p>${c.confirmedBody}</p></section>`;
  }
  function renderShell() {
    const previousInput = $('#ws-input')?.value || '';
    const modalLayer = $('#ws-modal-backdrop');
    if (modalLayer && modalLayer.parentElement === document.body) modalLayer.remove();
    host.innerHTML=`<div class="ws-window ${state.theme==='dark'?'dark':''}">
      <header class="ws-titlebar"><div class="ws-traffic"><i></i><i></i><i></i></div><button class="ws-icon-btn ws-sidebar-toggle" data-action="toggle-sidebar" aria-label="${t().projects}">${icon('panel-left')}</button><button class="ws-icon-btn" aria-label="Back">${icon('arrow-left')}</button><button class="ws-icon-btn" aria-label="Forward">${icon('arrow-right')}</button><button class="ws-icon-btn" aria-label="${t().search}">${icon('search')}</button><div class="ws-window-title"><strong>antigravity-isdou-theme</strong><span>/</span><span>${state.forkCreated?'Douyin Open CLI · Plan B':'Douyin Open CLI Installation Guide'}</span></div><button class="ws-icon-btn" aria-label="More">${icon('more')}</button><button class="ws-icon-btn" data-action="file-preview" aria-label="${t().preview}">${icon('panel-left')}</button><button class="ws-icon-btn" aria-label="Split">${icon('board')}</button></header>
      <div class="ws-body"><aside class="ws-sidebar"><div class="ws-search"><label>${icon('search')}<input id="ws-side-search" placeholder="${t().search}" aria-label="${t().search}"></label><button class="ws-side-tool ws-bell" data-action="activity" aria-label="Activity feed">${icon('bell')}<b>1</b></button><button class="ws-side-tool" data-action="activity" aria-label="Display options">${icon('sliders')}</button><button class="ws-side-tool" data-action="new-project" aria-label="New project">${icon('folder')}</button><button class="ws-side-tool ws-new-chat" data-action="new-chat" aria-label="${t().newChat}">${icon('edit')}</button></div><nav class="ws-workbench-nav"><button data-modal="assets">${icon('grid')}<span>${t().assets}</span><small>2</small></button><button data-modal="board">${icon('board')}<span>${t().board}</span><small>55</small></button></nav><div class="ws-sidebar-scroll">${state.activity?activityFeed():sidebarProjects()}</div><footer class="ws-sidebar-footer"><button class="ws-side-tool" data-modal="settings" aria-label="${t().settings}">${icon('settings')}</button><button class="ws-side-tool" aria-label="Automations">${icon('history')}</button><button class="ws-side-tool" data-modal="skills" aria-label="Skills">${icon('blocks')}</button><button class="ws-side-tool ws-alert" data-modal="skills" aria-label="SkillDex">${icon('sparkles')}<b></b></button><button class="ws-side-tool ws-alert" data-modal="worktree" aria-label="Worktree Cleaner">${icon('branch')}<b></b></button><span></span><button class="ws-side-tool" data-action="updates" aria-label="Check for updates">${icon('refresh')}</button></footer></aside>
      <main class="ws-conversation"><div class="ws-conversation-scroll"><article class="ws-thread-content">${conversationContent()}</article></div>
      <div class="ws-composer-zone">${state.approval?`<div class="ws-approval">${icon('shield')}<div><strong>antigravity-isdou-theme <span>· ${t().approval}</span></strong><code>node --test tests/sidebar-activity-feed.test.mjs</code></div><button class="ws-btn" data-action="approval-detail">${t().view}</button><button class="ws-btn" data-action="approval-deny">${t().deny}</button><button class="ws-btn primary" data-action="approval-approve">${t().approve}</button><button class="ws-icon-btn" data-action="approval-close" aria-label="${t().close}">${icon('x')}</button></div>`:''}${state.resume?`<div class="ws-resume">${icon('gauge')}<div><strong>${t().resumeTitle}</strong><span>${t().resumeBody}</span></div><button class="ws-btn" data-action="accounts">${icon('users')}${t().switchAccount}</button><button class="ws-btn primary" data-action="confirm-resume">${icon('arrow-right')}${t().resumeAction}</button><button class="ws-icon-btn" data-action="close-resume" aria-label="${t().close}">${icon('x')}</button></div>`:''}<div class="ws-composer-wrap"><div class="ws-popover" id="ws-popover" hidden></div><form class="ws-composer" id="ws-composer"><label class="ws-sr-only" for="ws-input">${t().input}</label><textarea id="ws-input" rows="1" placeholder="${t().input}"></textarea><div class="ws-composer-tools"><div class="ws-composer-left"><button type="button" class="ws-icon-btn" data-action="new-project" aria-label="Add">${icon('plus')}</button><button type="button" class="ws-icon-btn" data-modal="assets" aria-label="${t().assets}">${icon('grid')}</button><button type="button" class="ws-icon-btn" data-modal="models" aria-label="${t().models}">${icon('bot')}</button><button type="button" class="ws-model-button" data-action="model-menu">${icon('model')}<span>${t().model}</span>${icon('chevron')}</button><div class="ws-effort">${(state.lang==='zh'?['低','中','高','极高']:[t().reasoningLow,t().reasoningMedium,t().reasoningHigh,t().reasoningMax]).map((x,i)=>`<button type="button" class="${i===2?'active':''}" data-effort="${x}">${x}</button>`).join('')}</div></div><div class="ws-composer-right"><button type="button" class="ws-quota-button" data-action="quota">${icon('gauge')}<span>${t().quota}</span></button><button type="button" class="ws-context-button" data-action="usage">${t().context}</button><button type="button" class="ws-speed-button" data-action="speed">${icon('speed')}${t().speed}${icon('chevron')}</button><button type="button" class="ws-icon-btn" aria-label="Voice input">${icon('mic')}</button><button type="submit" class="ws-send" aria-label="Demo send">${icon('send')}</button></div></div></form><button class="ws-pet" data-action="pet-menu" aria-label="Xiaodou companion">${pet(pets.indexOf(state.pet))}</button><p class="ws-demo-note">${t().demo}</p></div></div></main></div>
      <div class="ws-modal-backdrop" id="ws-modal-backdrop" hidden></div><div class="ws-toast" id="ws-toast" role="status" aria-live="polite"></div>
    </div>`;
    icons();
    const input = $('#ws-input');
    if (input) input.value = previousInput;
    const layer = $('#ws-modal-backdrop');
    if (layer.parentElement !== document.body) document.body.append(layer);
    if (!layer.firstElementChild) layer.innerHTML = '<section class="ws-modal" id="ws-modal" role="dialog" aria-modal="true" aria-labelledby="ws-modal-title" tabindex="-1"></section>';
    document.body.classList.add('ws-has-workspace');
    icons();
  }
  function closeModal() { $('#ws-modal-backdrop').hidden=true;$('#ws-modal').innerHTML='';$('#ws-modal').className='ws-modal';state.modal=''; }
  function closePopover() { const el=$('#ws-popover');if(el){el.hidden=true;el.innerHTML='';} }
  function modalTop(title, iconName, right='', center='', shortcut='') { return `<header class="ws-modal-top"><div class="ws-modal-brand" id="ws-modal-title"><span>${icon(iconName)}</span><strong>${title}</strong>${shortcut?`<kbd>${shortcut}</kbd>`:''}</div>${center?`<div class="ws-modal-center">${center}</div>`:''}<div class="ws-modal-right">${right}<button class="ws-icon-btn" data-action="close-modal" aria-label="${t().close}">${icon('x')}</button></div></header>`; }
  function tabs(items, active, attr) { return `<div class="ws-tabs">${items.map(([id,label])=>`<button class="${active===id?'active':''}" data-${attr}="${id}">${label}</button>`).join('')}</div>`; }
  function openModal(name) { closePopover();state.modal=name;const fn={skills:renderSkills,worktree:renderWorktree,assets:renderAssets,settings:renderSettings,models:renderModels,board:renderBoard,nodes:renderNodes}[name];if(fn)fn();$('#ws-modal').classList.toggle('dark',state.theme==='dark');$('#ws-modal-backdrop').hidden=false;$('#ws-modal').focus();icons(); }
  function renderSkills() {
    const modal=$('#ws-modal');modal.className='ws-modal';
    const center=tabs([['gallery',`${t().gallery} 323`],['audit',`${t().audit || 'Audit'} <span class="ws-badge amber">4</span>`],['archive',`${t().inbox} ${state.archived.length}`]],state.skillTab,'skill-tab');
    const right=`<input class="ws-modal-search" id="ws-skill-search" value="${esc(state.skillQuery)}" placeholder="${t().skillSearch}" aria-label="${t().skillSearch}"><button class="ws-icon-btn" data-action="refresh" aria-label="${t().refresh}">${icon('refresh')}</button>`;
    let body='';
    if(state.skillTab==='audit')body=skillAudit();
    else if(state.skillTab==='gallery')body=skillGallery();
    else body=skillArchive();
    modal.innerHTML=modalTop(t().skills,'sparkles',right,center)+`<div class="ws-modal-body">${body}</div>`;
  }
  function skillAudit() {
    const rules=[
      ['Google NotebookLM · AGENTS.md',`8.3 KB · ~2648 ${t().tokenRound} · ${t().plugin} antigravity-notebooklm`,t().alwaysOn,true],
      [t().ruleGlobal,`5.4 KB · ~1714 ${t().tokenRound} · ${t().globalCore}`,t().globalCore,false],
      ['Google Flow · AGENTS.md',`5.1 KB · ~1639 ${t().tokenRound} · ${t().plugin} antigravity-flow`,t().alwaysOn,true],
      ['Cloudflare · workers.md',`1.9 KB · ~609 ${t().tokenRound} · ${t().plugin} cloudflare`,t().onDemand,true],
      ['Cloudflare · workers.mdc',`1.8 KB · ~591 ${t().tokenRound} · ${t().plugin} cloudflare`,t().alwaysOn,true]
    ];
    return `<div class="ws-skill-metrics"><div class="ws-skill-metric warning"><span>${t().alwaysOnRules || t().rules}</span><strong>~6592<small>tokens</small></strong></div><div class="ws-skill-metric warning"><span>${t().mounted}</span><strong>323<small>/ ${t().ceiling}</small></strong><div class="ws-metric-bar"></div></div><div class="ws-skill-metric"><span>${t().unused}</span><strong>23<small>${t().history}</small></strong></div></div><div class="ws-scroll"><div class="ws-audit-content"><section class="ws-audit-section"><h3>${t().skillsAudit}</h3>${rules.map(([name,meta,tag,button],i)=>`<div class="ws-audit-row ${i!==1?'warning':''}"><div><strong>${name}<span class="ws-audit-badge">${tag}</span></strong><p>${meta}</p></div><div class="ws-audit-actions">${button&&i!==3?`<button class="ws-btn" data-action="rule-toggle">${t().disablePlugin}</button>`:''}<button class="ws-btn" data-action="locate">${t().locate}</button></div></div>`).join('')}</section><section class="ws-audit-section"><h3>${t().duplicates}</h3><div class="ws-audit-row warning"><div><strong>artifacts</strong><p>${t().sameSkill}</p></div><button class="ws-btn" data-action="dedup">${t().dedup}</button></div></section><section class="ws-audit-section"><h3>${t().unused} (23)<button class="ws-btn" data-action="archive-unused">${t().archiveUnused}</button></h3><div class="ws-unused-grid">${['legacy-web-scraper','old-ui-prototype','content-exporter','docs-helper'].map(x=>`<div><span>${x}</span><button data-action="archive-unused">${t().archive}</button></div>`).join('')}</div></section><section class="ws-audit-section"><h3>${t().plugins}</h3>${['antigravity-notebooklm','antigravity-flow','cloudflare'].map((x,i)=>`<div class="ws-audit-row"><div><strong>${x}<span class="ws-audit-badge">${t().rules} ${i+1}.8 KB</span></strong><p>${t().ruleDescription}</p></div><button class="ws-switch" role="switch" aria-checked="${i<2}" data-action="plugin-toggle" aria-label="${x}"><span></span></button></div>`).join('')}</section></div></div>`;
  }
  function skillGallery() {
    const list=skills.filter(s=>!state.archived.includes(s.id)&&`${s.name}${s.desc}`.toLowerCase().includes(state.skillQuery.toLowerCase())&&(state.skillCategory===t().groups||s.cat===state.skillCategory)&&(state.skillSource==='all'||['AGY Plugin','Shared'].includes(s.source)));
    return `<div class="ws-skill-filter"><div class="ws-category-chips">${[t().groups,'iOS / Swift','UI / 动效','社媒运营','开发工具','产品 / 商业','其他'].map(x=>`<button class="${state.skillCategory===x?'active':''}" data-skill-category="${x}">${x}</button>`).join('')}</div><div class="ws-filter-controls"><select id="ws-skill-source" class="ws-select" aria-label="技能来源"><option value="agy">${t().activeAgy}</option><option value="all" ${state.skillSource==='all'?'selected':''}>${t().allEngines}</option></select>${tabs([['all',t().groups],['used',t().used],['unused',t().unused]],'all','skill-usage')}<select class="ws-select" aria-label="排序"><option>${t().sortUsage}</option><option>${t().sortName}</option><option>${t().sortSize}</option></select></div></div><div class="ws-scroll"><div class="ws-skill-gallery">${list.length?list.map(s=>`<article class="ws-skill-card" data-skill="${s.id}" tabindex="0"><div class="ws-skill-card-head"><span class="ws-skill-icon">${icon('sparkles')}</span><div><h3>${s.name}</h3><p>${s.source} · ${s.cat}</p></div><span class="ws-skill-count">${s.count} ${t().skillCount}</span></div><p class="ws-skill-description">${s.desc}</p><footer><code>${s.name==='swiftui-pro'?'/swiftui-pro':`/${s.name}`}</code><div><button class="ws-btn" data-skill-archive="${s.id}">${t().archive}</button><button class="ws-btn accent" data-skill-insert="${s.id}">${t().insert}</button></div></footer></article>`).join(''):`<div class="ws-empty">${t().skillEmpty}</div>`}</div></div>`;
  }
  function skillArchive() {
    const list=skills.filter(s=>state.archived.includes(s.id));
    return `<div class="ws-skill-filter"><span class="ws-muted">${state.archived.length} ${t().archivedHint}</span><button class="ws-btn" data-action="locate">${t().backupDirectory}</button></div><div class="ws-scroll"><div class="ws-skill-gallery">${list.map(s=>`<article class="ws-skill-card"><div class="ws-skill-card-head"><span class="ws-skill-icon">${icon('sparkles')}</span><div><h3>${s.name}</h3><p>${s.source} · ${t().inbox}</p></div></div><p class="ws-skill-description">${s.desc}</p><footer><code>/${s.name}</code><button class="ws-btn accent" data-skill-restore="${s.id}">${t().restore}</button></footer></article>`).join('')}</div></div>`;
  }
  function skillDetail(id) {
    const s=skills.find(x=>x.id===id);if(!s)return;
    $('#ws-modal').innerHTML=modalTop(t().skills,'sparkles','')+`<div class="ws-skill-detail"><button class="ws-btn" data-action="skill-back">${t().skillBack}</button><header><span class="ws-skill-icon">${icon('sparkles')}</span><div><h2>${s.name}</h2><p>${t().skillUsage} ${s.count} · ~260 tok · ${s.source}</p></div></header>${tabs([['demo',t().skillDemo],['source','SKILL.md']],'demo','skill-source')}<section class="ws-audit-section"><h3>${t().skillWhat}</h3><p>${s.desc}</p></section><section class="ws-audit-section"><h3>${t().skillPrompt}</h3><div class="ws-audit-row"><code>${s.prompt}</code><button class="ws-btn accent" data-skill-insert="${s.id}">${t().skillInsert}</button><button class="ws-btn" data-action="copy">${t().copyProject}</button></div></section><section class="ws-audit-section"><h3>Demo</h3><p class="ws-muted">${t().skillNoResources}</p></section><section class="ws-audit-section"><h3>${t().skillLocalPath}</h3><code>~/.gemini/skills/${s.id}/SKILL.md</code></section><div class="ws-detail-actions"><button class="ws-btn" data-action="locate">${t().finder}</button><button class="ws-btn" data-skill-archive="${s.id}">${t().skillArchive}</button></div></div>`;icons();
  }
  function renderWorktree() {
    const modal=$('#ws-modal');modal.className='ws-modal ws-worktree-modal';
    const right=`<button class="ws-btn" data-action="safe-clean">${t().safeClean}</button><button class="ws-icon-btn" data-action="refresh" aria-label="${t().refresh}">${icon('refresh')}</button>`;
    const list=worktrees.filter(w=>(state.worktreeSource==='all'||w.source===state.worktreeSource)&&(state.worktreeFilter==='all'||state.worktreeFilter==='dirty'&&w.status==='有未提交修改'||state.worktreeFilter==='unpushed'&&w.status==='未推送提交'));
    const selected=worktrees.find(w=>w.id===state.worktree)||worktrees[1];
    modal.innerHTML=modalTop(t().cleaner,'branch',right,'','⌥⇧W')+`<div class="ws-wtc-stats">${[ [t().found,'10'],[t().diskUsage,'7.32 GB'],[t().cacheSlim,'309.1 MB'],[t().safeItems,'1'] ].map(([k,v],i)=>`<div>${k}<strong class="${i===2?'amber':i===3?'green':''}">${v}</strong></div>`).join('')}</div><div class="ws-wtc-filters"><div class="ws-filter-pills">${[['all',`${t().groups} 10`],['safe',`${t().safeItems} 1`],['dirty',`${t().boardDeveloping} 7`],['unpushed',`${t().statusUnpushed} 3`],['missing','Ghost 0']].map(([id,label])=>`<button class="${state.worktreeFilter===id?'active':''}" data-worktree-filter="${id}">${label}</button>`).join('')}</div><div class="ws-filter-pills">${[['all',t().allEngines],['Codex','Codex'],['Claude','Claude'],['Git','Git']].map(([id,label])=>`<button class="${state.worktreeSource===id?'active':''}" data-worktree-source="${id}">${label}</button>`).join('')}</div></div><div class="ws-wtc-body"><div class="ws-wtc-list">${list.length?list.map(w=>`<button class="ws-wtc-row ${w.id===selected.id?'active':''}" data-worktree="${w.id}"><div><span class="ws-wtc-source">${w.source}</span><strong>${w.name}</strong><span>${w.size}</span></div><code>${w.branch}</code><footer><span class="ws-wtc-badge ${w.status==='未推送提交'?'purple':''}">${t().statusUnpushed || w.status}</span>${w.cache!=='0 B'?`<span>${t().cache} ${w.cache}</span>`:''}${w.precious?`<span>.env (${w.precious})</span>`:''}<time>${w.time}</time></footer></button>`).join(''):'<div class="ws-empty">${t().worktreeEmpty || t().noMessages}</div>'}</div><section class="ws-wtc-detail"><header><div><h2>${selected.name}<span class="ws-wtc-badge purple">${t().statusUnpushed || selected.status}</span></h2><p>${selected.branch} · ~/.codex/worktrees/${selected.id}</p></div><button class="ws-btn" data-action="locate">${t().finder}</button></header><div class="ws-wtc-detail-scroll">${selected.precious?`<div class="ws-wtc-alert"><div>${selected.precious} ${t().precious}:<code>.cache/fixtures/server.guard.db, .cache/fixtures/start.guard.db</code></div><button class="ws-btn" data-action="backup">${t().backup}</button></div>`:''}<section><h3>${t().cache} (${selected.cache})<button class="ws-btn accent" data-action="slim-cache">${t().slim}</button></h3><div class="ws-cache-chips"><span>mobile/node_modules · 183.2 MB</span><span>node_modules · 125.6 MB</span><span>src/packages/process-host/dist · 212.9 KB</span><span>native/provider-exec/.build · 68.6 KB</span><span>native/windows-notifications/node_modules · 0 B</span><span>native/windows-registry/node_modules · 0 B</span></div></section><section><h3>${t().recent}</h3><div class="ws-commits">4572c8d0d5 15 hours ago · fix(hooks): name the actual execution host in orca.yaml trust prompts<br>c12e407dd0 16 hours ago · Refresh bot offers when a remote reservation reply is lost (#56354)<br>48ce451854 16 hours ago · fix(accounts): apply live usage to the account that ran the chat (#55198)<br>ebaa9fbc74 16 hours ago · perf(codex-history): skip rewriting the cleanup manifest on a repeat shared pass (#56365)</div></section></div><footer><div><button class="ws-btn" data-action="push">${t().push}</button><button class="ws-btn" data-action="slim-cache">${t().slim} (${selected.cache})</button></div><button class="ws-btn danger" data-action="remove-worktree">${state.worktreeConfirm?t().safeConfirm:t().trash}</button></footer></section></div>`;
  }
  function assetThumb(type) {
    if(type==='landing'||type==='dashboard')return `<div class="ws-thumb-page"><small>DAYLIGHT WORKSPACE</small><h4>${type==='landing'?'把项目留在视野里。':'每一个项目，都有上下文。'}</h4><p>一个安静、可逆的本地工作台。<br>从对话到结果，不必切换上下文。</p><b>打开工作台 →</b></div>`;
    if(type==='logo')return pet(0);
    if(type==='code')return '<div class="ws-thumb-code"><span>:root</span> {<br>&nbsp;&nbsp;--shell: <b>#F1F2F6</b>;<br>&nbsp;&nbsp;--canvas: <b>#FFFFFF</b>;<br>&nbsp;&nbsp;--accent: <b>#8855DF</b>;<br>&nbsp;&nbsp;--radius: <b>12px</b>;<br>}</div>';
    if(type==='mark')return '<svg class="ws-thumb-shape" viewBox="0 0 80 80"><rect x="10" y="10" width="25" height="60" rx="7" fill="#adc1f4"/><rect x="44" y="10" width="25" height="37" rx="7" fill="#cdb7eb"/><rect x="44" y="55" width="25" height="15" rx="7" fill="#add9c3"/></svg>';
    return '<div class="ws-thumb-page"><small>PROJECT BRIEF</small><h4>Local-first & reversible.</h4><p>保留原生项目与对话，<br>让每一步都可检查、可回退。</p><b>阅读文档 →</b></div>';
  }
  function renderAssets() {
    const modal=$('#ws-modal');modal.className='ws-modal ws-asset-modal';
    const right=`<label class="ws-asset-search">${icon('search')}<input id="ws-asset-search" value="${esc(state.assetQuery)}" placeholder="${t().assetSearch}" aria-label="${t().assetSearch}"></label><button class="ws-btn" data-action="asset-review">${t().review}</button><button class="ws-btn accent" data-action="asset-import">${icon('upload')}${t().import}</button><button class="ws-icon-btn" data-action="refresh" aria-label="${t().refresh}">${icon('refresh')}</button>`;
    const list=assets.filter(a=>!a.deleted&&(state.assetScope==='all'||a.scope===state.assetScope)&&(state.assetKind==='all'||state.assetKind==='image'&&a.kind==='图片'||state.assetKind==='code'&&a.kind!=='图片')&&(state.assetGroup==='all'||a.group===state.assetGroup)&&`${a.name}${a.kind}`.toLowerCase().includes(state.assetQuery.toLowerCase()));
    modal.innerHTML=`<header class="ws-asset-head"><div class="ws-modal-brand" id="ws-modal-title"><span>${icon('grid')}</span><strong>${t().library}</strong></div><div class="ws-modal-right">${right}<button class="ws-icon-btn" data-action="close-modal" aria-label="${t().close}">${icon('x')}</button></div></header><div class="ws-asset-scope">${tabs([['project',t().currentProject],['shared',t().shared],['all',t().allAssets]],state.assetScope,'asset-scope')}<select class="ws-select" id="ws-asset-kind" aria-label="资产类型"><option value="all">${t().allTypes}</option><option value="image" ${state.assetKind==='image'?'selected':''}>${t().images}</option><option value="code" ${state.assetKind==='code'?'selected':''}>${t().prototypes}</option></select></div><nav class="ws-asset-rail">${[['all',t().groups],['工作区',t().workspace],['品牌',t().brand],['文档',t().documents]].map(([id,label])=>`<button class="${state.assetGroup===id?'active':''}" data-asset-group="${id}">${label}</button>`).join('')}<span></span><button data-action="asset-trash">${icon('trash')}${t().trashAssets}</button><button data-action="new-group">${icon('plus')}${t().newGroup}</button></nav><main class="ws-asset-main"><div class="ws-asset-meta"><span>${list.length} ${t().demoAssets}</span><span>${t().assetHint} <button class="ws-btn" data-action="batch-assets">${t().batch}</button></span></div>${list.length?`<div class="ws-asset-gallery">${list.map(a=>`<button class="ws-asset-card" data-asset="${a.id}"><div class="ws-asset-thumb">${assetThumb(a.type)}<span class="ws-asset-card-actions"><span data-asset-preview="${a.id}" title="${t().preview}">${icon('search')}</span><span data-asset-insert="${a.id}" title="${t().assetInsert}">${icon('plus')}</span><span data-asset-delete="${a.id}" title="${t().trashAssets}">${icon('trash')}</span></span></div><div class="ws-asset-card-info"><h3>${a.name}</h3><p><span>${a.kind}</span><span>${a.size}</span></p></div></button>`).join('')}</div>`:'<div class="ws-empty"><h3>${t().assetEmpty}</h3><p>${t().assetEmptyBody}</p></div>'}</main>`;
  }
  function assetDetail(id) {
    const a=assets.find(x=>x.id===id);if(!a)return;
    $('#ws-modal').innerHTML=`<header class="ws-asset-head"><div class="ws-modal-brand" id="ws-modal-title"><button class="ws-icon-btn" data-action="asset-back">${icon('arrow-left')}</button><strong>${a.name}</strong></div><div class="ws-modal-right"><button class="ws-icon-btn" data-action="close-modal" aria-label="${t().close}">${icon('x')}</button></div></header><div class="ws-asset-main"><div class="ws-asset-detail-grid"><div>${tabs([['preview',t().preview],['source',t().source]],'preview','asset-source')}<div class="ws-asset-thumb ws-asset-detail-thumb">${assetThumb(a.type)}</div></div><aside><h2>${a.name}</h2><p class="ws-muted">${t().assetDetail}</p><button class="ws-btn accent ws-wide" data-asset-insert="${a.id}">${icon('plus')}${t().assetInsert}</button><div class="ws-form-field"><label>${t().name}</label><input class="ws-input" value="${a.name}"></div><div class="ws-form-field"><label>${t().scope}</label><select class="ws-input" data-asset-move="${a.id}"><option value="project" ${a.scope==='project'?'selected':''}>${t().currentProject}</option><option value="shared" ${a.scope==='shared'?'selected':''}>${t().shared}</option></select></div><div class="ws-form-field"><label>${t().group}</label><input class="ws-input" value="${a.group}"></div><div class="ws-detail-row"><span>${t().kind}</span><span>${a.kind}</span></div><div class="ws-detail-row"><span>${t().size}</span><span>${a.size}</span></div><div class="ws-detail-row"><span>${t().savedAt}</span></div><button class="ws-btn danger" data-asset-delete="${a.id}">${icon('trash')}${t().assetDelete}</button></aside></div></div>`;icons();
  }
  function renderSettings() {
    const modal=$('#ws-modal');modal.className='ws-modal ws-settings-modal';
    const nav=[t().settings,t().settingsNavGeneral,t().settingsNavApps,t().settingsNavAppearance,t().settingsNavShortcuts,t().settingsNavNotifications,t().settingsNavModels,t().settingsNavEnvironment,t().settingsNavBrowser,t().settings,'antigravity-isdou-theme','SamePage','DSHarness',t().settingsNavShowAll,t().settingsNavConversations];
    modal.innerHTML=`<div class="ws-settings-body"><nav class="ws-settings-nav"><div class="ws-settings-search">${icon('search')}Search settings</div>${nav.map(x=>`<button class="${x===t().settings?'active':''}" data-action="settings-nav">${x===t().settings?pet(0):''}${x}${x===t().settings?'<small>v1.1.0</small>':''}</button>`).join('')}<h3>${t().settingsOutside}</h3><div class="ws-settings-account"><span class="ws-project-mark">L</span> Linny · ${t().personalWorkspace}</div></nav><div class="ws-settings-pane"><div class="ws-settings-inner"><header class="ws-settings-header"><div>${pet(0)}<h1 id="ws-modal-title">isdou 主题</h1><span class="ws-version"><i></i>v1.1.0 · ${Object.values(state.modules).filter(Boolean).length}/${moduleInfo.length}</span></div><div class="ws-settings-actions"><span class="ws-master-pill">${t().master}${switchControl('master')}</span><span class="ws-master-pill">${t().chineseUI}${switchControl('i18n')}</span><button class="ws-btn" data-action="standard-modules">${t().standard}</button><button class="ws-btn" data-action="core-modules">${t().coreOnly}</button><button class="ws-btn" data-action="updates">${t().checkUpdate}</button><button class="ws-icon-btn" data-action="close-modal" aria-label="${t().close}">${icon('x')}</button></div></header>${!state.master?`<div class="ws-paused">${t().paused} <button class="ws-btn" data-action="master-toggle">${t().restoreMaster}</button></div>`:''}${settingsGroup('appearance',t().settingsAppearance,'sliders',true)}${settingsGroup('productivity',t().settingsProductivity,'blocks')}<h2 class="ws-settings-subtitle">${icon('activity')}${t().liveMetrics}</h2><div class="ws-settings-group"><div class="ws-settings-row"><span class="ws-settings-icon">${icon('gauge')}</span><div><strong>${t().liveMetrics}</strong><p>${t().liveMetricsDesc}</p></div><span class="ws-badge green">475 tok/s · Ctx 11% · Cache 95.7%</span></div><div class="ws-settings-row"><span class="ws-settings-icon">${icon('file')}</span><div><strong>${t().cacheMetric}</strong></div>${tabs([['session',t().session],['step',t().step]],'session','cache-metric')}</div></div>${settingsGroup('system',t().settingsSystem,'shield')}<div class="ws-settings-group"><div class="ws-settings-row"><span class="ws-settings-icon">${icon('refresh')}</span><div><strong>${t().checkUpdate}</strong><p>SHA-256 · ${t().updateCurrent}</p></div><button class="ws-switch" role="switch" aria-checked="true" data-action="auto-update" aria-label="${t().checkUpdate}"><span></span></button></div><div class="ws-settings-row"><span class="ws-settings-icon">${icon('activity')}</span><div><strong>${t().anonymous}</strong><p>${t().anonymousDesc}</p></div><button class="ws-switch" role="switch" aria-checked="false" data-action="anonymous-stats" aria-label="${t().anonymous}"><span></span></button></div><div class="ws-settings-row"><span class="ws-settings-icon">${icon('blocks')}</span><div><strong>${t().extensions}</strong><p>${t().extensionsDesc}</p></div><span class="ws-badge">${t().noExtensions}</span></div></div></div></div></div>`;
  }
  function switchControl(id) { const checked=id==='master'?state.master:state.modules[id];return `<button class="ws-switch" role="switch" aria-checked="${checked}" ${id==='master'?'data-action="master-toggle"':`data-module="${id}"`} aria-label="${id}"><span></span></button>`; }
  function themeCards() { return `<div class="ws-theme-grid">${[['light',t().lightTheme],['dark',t().darkTheme]].map(([mode,label])=>`<button class="ws-theme-card ${mode==='dark'?'dark':''} ${state.theme===mode?'active':''}" data-theme="${mode}"><div class="ws-theme-preview"><span></span><span><i></i><i></i></span></div><div class="ws-theme-title">${label}<span><i></i><i></i><i></i></span>${state.theme===mode?`<small>✓ ${t().activeTheme}</small>`:''}</div></button>`).join('')}</div>`; }
  function companionSettings() {
    return `<div class="ws-companion-settings"><div class="ws-companion-head"><span>${t().petHint}</span>${tabs([['roam',t().roaming],['fixed',t().fixed]],state.roaming?'roam':'fixed','roaming')}</div><div class="ws-companion-grid">${pets.map((name,i)=>`<button class="${state.pet===name?'active':''}" data-pet="${name}">${pet(i)}<span>${name}</span></button>`).join('')}<button data-action="custom-pet">${icon('plus')}<span>${t().customPet}</span></button></div></div>`;
  }
  function settingsGroup(group,title,iconName,withTheme=false) {
    return `<h2 class="ws-settings-subtitle">${icon(iconName)}${title}<span>${moduleInfo.filter(x=>x[3]===group&&state.modules[x[0]]).length}/${moduleInfo.filter(x=>x[3]===group).length}</span></h2><div class="ws-settings-group">${withTheme?`<div class="ws-theme-showcase">${themeCards()}</div>`:''}${moduleInfo.filter(x=>x[3]===group).map(([id,label,iconName,_,action])=>`<div class="ws-settings-row"><span class="ws-settings-icon">${icon(iconName)}</span><div><strong>${window.DaylightWorkspaceI18n?.moduleLabels?.[id] || label}</strong>${id==='promptSuggestions'?`<p>${t().moduleSuggestionsDesc}</p>`:''}</div>${action?`<button class="ws-btn" data-action="${action}">${t().open}</button>`:''}${switchControl(id)}</div>${id==='companion'&&state.modules.companion?companionSettings():''}`).join('')}</div>`;
  }
  function renderModels() {
    const modal=$('#ws-modal');modal.className='ws-modal ws-model-modal';
    const center=tabs([['orchestrator',t().orchestration],['agents',t().myAgents],['providers',t().providers],['audit',t().calls]],state.modelTab,'model-tab');
    let body='';
    if(state.modelTab==='orchestrator')body=`<div class="ws-model-notice"><div><strong>${t().orchestrator}</strong><p>${t().orchLead}</p></div><button class="ws-switch" role="switch" aria-checked="${state.orchestrator}" data-action="toggle-orchestrator" aria-label="${t().orchestration}"><span></span></button></div><div class="ws-orchestrator-card">${[[t().primaryModel,t().primaryDesc,`✦ ${t().mainModelCurrent}`,null],[t().executor,t().executorDesc,state.executor,'executor'],[t().reviewer,t().reviewerDesc,state.reviewer,'reviewer']].map(([label,desc,value,id])=>`<div class="ws-model-select-row"><div><strong>${label}</strong><p>${desc}</p></div>${id?`<select data-orchestrator="${id}" aria-label="${label}">${[t().orchestrationDisabled,'Codex 代码二审官','Claude 架构挑刺员','Magpie 外部模型顾问'].map(x=>`<option ${x===value?'selected':''}>${x}</option>`).join('')}</select>`:`<span class="ws-badge purple">${value}</span>`}</div>`).join('')}</div><p class="ws-model-footnote">${state.orchestrator?t().orchEnabled:t().orchDisabled}</p>`;
    else if(state.modelTab==='agents')body=`<div class="ws-model-toolbar">${tabs([['all',t().agentAll],['gateway',t().agentGateway],['cli',t().agentCli]],'all','agent-filter')}<button class="ws-btn accent" data-action="new-agent">${icon('plus')}${t().newAgent}</button></div><div class="ws-agent-grid">${[['Codex 代码二审官','codex-cli · CLI','检查边界条件、测试缺口与回归风险'],['Claude 架构挑刺员','claude-code · CLI','审查架构取舍与接口一致性'],['Magpie 外部模型顾问','magpie / kimi · 网关','提供独立方案、解释与第二意见']].map(([name,model,desc],i)=>`<article class="ws-agent-card"><header><span class="ws-skill-icon">${icon('bot')}</span><div><h3>@${name}</h3><p>${model}</p></div><span class="ws-badge green">${t().ready}</span></header><p>${desc}</p><footer><span class="ws-badge">${icon('lock')}${t().readOnly}</span><span><button class="ws-btn" data-action="edit-agent">${t().edit}</button><button class="ws-btn accent" data-agent-insert="${name}">${t().mention}</button></span></footer></article>`).join('')}</div>`;
    else if(state.modelTab==='providers')body=`<div class="ws-model-toolbar"><strong>${t().gatewayDiscover}</strong><button class="ws-btn" data-action="new-source">${icon('plus')}${t().gatewayAdd}</button></div><div class="ws-model-select-row"><div><strong>${t().gateway} <span class="ws-badge green">${t().gatewayOnline}</span></strong><p><code>http://127.0.0.1:11434/v1</code> · 密钥本机 0600 隔离保存</p></div><button class="ws-btn" data-action="source-test">${t().testConnection}</button><button class="ws-btn" data-action="source-models">${t().chooseModels}</button></div><div class="ws-model-select-row"><div><strong>${t().localCli}</strong><p>Codex CLI · Claude Code CLI · Gemini CLI</p></div><span class="ws-badge green">${t().readOnlyDefault}</span></div><div class="ws-model-notice"><div>${t().sourceLoopback} ${t().sourceNoRequest}</div></div>`;
    else body=`<div class="ws-skill-metrics"><div class="ws-skill-metric"><span>${t().tokenTotal}</span><strong>18.6k<small>tokens</small></strong></div><div class="ws-skill-metric"><span>${t().callCount}</span><strong>12<small>${t().skillCount}</small></strong></div><div class="ws-skill-metric"><span>${t().billing}</span><strong class="ws-small-number">${t().tokenSeparate}</strong></div></div>${[['Codex 代码二审官','8.2k','1.1k','9.3k','58 tok/s'],['Claude 架构挑刺员','6.9k','~900','~7.8k','71 tok/s'],['Magpie 外部模型顾问','1.2k','360','1.5k','86 tok/s']].map(([name,input,output,total,speed])=>`<div class="ws-model-select-row"><div><strong>${name}</strong><p>${t().readOnly}</p></div><span class="ws-badge">In ${input} · Out ${output}</span><span class="ws-badge">${total}</span><span class="ws-badge green">${speed}</span></div>`).join('')}`;
    modal.innerHTML=modalTop(t().models,'bot','',center,'⌥⇧S')+`<div class="ws-model-body">${body}</div>`;
  }
  function boardStatus(status) { return ({'开发中':t().boardDeveloping,'测试中':t().boardTesting,'已上线':t().boardLive,'已暂停':t().boardPaused,'想法中':t().boardIdeas}[status] || status); }
  function renderBoard() {
    const modal=$('#ws-modal');modal.className='ws-modal ws-board-modal';
    const right=`${tabs([['board',t().board],['list',t().list || 'List']],state.boardMode,'board-mode')}<label class="ws-asset-search">${icon('search')}<input id="ws-board-search" placeholder="${t().search}" aria-label="${t().search}"></label>${tabs([['all',t().groups],['active',t().boardDeveloping],['todo',t().boardRecords]],state.boardFilter,'board-filter')}`;
    const columns=[t().boardIdeas,t().boardDeveloping,t().boardTesting,t().boardLive,t().boardPaused];
    const visible=boardProjects.filter(p=>state.boardFilter==='all'||state.boardFilter==='active'&&[t().boardDeveloping,t().boardTesting].includes(boardStatus(p.status))||state.boardFilter==='todo'&&p.name==='antigravity-isdou-theme');
    modal.innerHTML=modalTop(`${t().board} <span class="ws-muted">55</span>`,'board',right)+`<div class="ws-board-filters"><button class="ws-btn" data-action="hidden-projects">${icon('eye-off')}${t().showHidden}</button><span></span><span class="ws-badge green">Linny · ${t().demoData}</span><button class="ws-btn" data-action="board-lanes">${t().manageLanes}</button></div><div class="ws-board-columns">${columns.map(col=>`<section class="ws-board-column ${col==='开发中'?'developing':col==='测试中'?'testing':col==='已上线'?'shipped':''}"><h2><i></i>${col}<small>${visible.filter(p=>boardStatus(p.status)===col).length}</small></h2>${visible.filter(p=>boardStatus(p.status)===col).map(p=>`<button class="ws-board-card" data-board-project="${p.name}"><h3><span class="ws-project-mark">${p.mark}</span>${p.name}</h3><p>${p.desc}</p><footer>${icon('branch')}${p.branch}${icon('file')}${p.count}<span>${p.time}</span></footer></button>`).join('')}</section>`).join('')}</div>${state.boardDetail?boardDrawer(state.boardDetail):''}`;
  }
  function boardDrawer(name) {
    return `<div class="ws-board-scrim" data-action="board-back"></div><aside class="ws-board-drawer"><header><div class="ws-drawer-title"><span class="ws-project-mark">AI</span><div><h2>${name}</h2><p>isdou/${name}</p></div><button class="ws-icon-btn" data-action="board-back" aria-label="${t().close}">${icon('x')}</button></div><div class="ws-drawer-actions"><button class="ws-btn primary" data-action="close-modal">${icon('file')}${t().enterProject}</button><button class="ws-btn" data-modal="assets">${icon('grid')}${t().library}</button><button class="ws-btn" data-action="locate">${icon('folder')}${t().openDirectory}</button></div></header><div class="ws-drawer-body"><section><h3>${t().boardRecords} <span>${state.records.filter(x=>!x.done).length} / ${state.records.length}</span></h3>${tabs([['功能',t().feature],['想法',t().idea],['行动',t().action]],state.recordKind,'record-kind')}<form id="ws-record-form"><input class="ws-input" id="ws-record-input" placeholder="${t().addRecord}" maxlength="160"><button class="ws-btn primary" type="submit">${icon('plus')}${t().add}</button></form>${state.records.map((r,i)=>`<div class="ws-record-row"><div>${r.done?'✓ ':''}${esc(r.text)}<small>${r.kind} · ${t().recordDemo}</small></div><button class="ws-btn" data-record="${i}">${r.done?t().recordCompleted:t().markComplete}</button></div>`).join('')}</section><section><h3>${t().boardProducts}</h3><div class="ws-form-field"><label>${t().name}</label><input class="ws-input" value="${name}"></div><div class="ws-form-field"><label>GitHub 仓库</label><input class="ws-input" value="isdou/${name}"></div><div class="ws-form-field"><label>${t().boardNotes}</label><textarea class="ws-textarea">${t().projectNotesDemo}</textarea></div><label class="ws-checkbox"><input type="checkbox">${t().hideBoard}</label><button class="ws-btn primary" data-action="save-project">${t().save}</button></section><section><h3>${t().boardSnapshot}</h3><div class="ws-detail-row"><span>${t().gitBranch}</span><span>main · 3 未提交</span></div><div class="ws-detail-row"><span>${t().latestCommit}</span><span>fix(project-board): keep asset library scoped</span></div><div class="ws-detail-row"><span>${t().recentConversation}</span><span>Douyin Open CLI Installation Guide</span></div><div class="ws-detail-row"><span>${t().conversationCount}</span><span>33 个对话</span></div><div class="ws-drawer-badges"><span class="ws-badge green">README</span><span class="ws-badge green">${t().checklist}</span><span class="ws-badge green">${t().tests}</span><span class="ws-badge green">CI</span></div></section><section><h3>${t().boardStatus}</h3><div class="ws-drawer-actions"><button class="ws-btn" data-action="board-status">${t().boardIdeas}</button><button class="ws-btn" data-action="board-status">${t().boardDeveloping}</button><button class="ws-btn" data-action="board-status">${t().boardTesting}</button><button class="ws-btn" data-action="board-status">${t().boardLive}</button></div></section></div></aside>`;
  }
  function renderNodes() {
    const modal=$('#ws-modal');modal.className='ws-modal';
    modal.innerHTML=modalTop(t().nodes,'activity',`<button class="ws-btn accent" data-action="scan-nodes">${icon('activity')}${t().nodeRetest}</button>`,'','⌥⇧G')+`<div class="ws-node-current"><span>${icon('globe')}</span><div><h2>${t().nodeCurrent}</h2><p>Antigravity (Google AI) · Google US · Cloudflare</p></div><span class="ws-badge green">${t().nodeHealthy}</span><button class="ws-btn" data-action="scan-nodes">${t().nodeRetest}</button></div><div class="ws-board-filters"><span class="ws-badge green">${t().nodeScanning}</span><span></span><button class="ws-btn" data-action="subscription">${icon('plus')}${t().subscription}</button><label class="ws-checkbox"><input type="checkbox" checked>${t().onlyUs}</label></div><div class="ws-node-table"><div class="ws-node-row header"><span>${t().node}</span><span>Antigravity</span><span>${t().country}</span><span>${t().latency}</span></div>${[['United States · Optimized','US',t().nodeAvailable,'186 ms'],['Japan · Low latency','JPN',t().nodeAvailable,'82 ms'],['Hong Kong · Relay','HKG',t().nodeChina,'43 ms'],['Singapore · Standard','SGP',t().nodeAvailable,'128 ms']].map(([name,code,status,time])=>`<div class="ws-node-row"><strong>${name}<small>${t().nodeTableHint}</small></strong><span class="ws-badge ${status===t().nodeAvailable?'green':'amber'}">${status}</span><code>${code}</code><span>${time}</span></div>`).join('')}</div>`;
  }
  function simpleDialog(title, content, buttons='') {
    state.modal='generic';const modal=$('#ws-modal');modal.className='ws-modal ws-simple-modal';modal.innerHTML=modalTop(title,'file','')+`<div class="ws-simple-body">${content}</div>${buttons?`<footer class="ws-simple-footer">${buttons}</footer>`:''}`;$('#ws-modal-backdrop').hidden=false;$('#ws-modal').focus();icons();
  }
  function showPopover(content, anchor, width=300) {
    const el=$('#ws-popover');el.innerHTML=content;el.style.width=`${width}px`;el.hidden=false;
    const rect=anchor.getBoundingClientRect();const wrap=$('.ws-composer-wrap').getBoundingClientRect();
    el.style.right=`${Math.max(0,wrap.right-rect.right-30)}px`;el.style.bottom=`${wrap.bottom-rect.top+8}px`;icons();
  }
  function quotaPopover() {
    const pool=(name,current,five,week)=>`<section class="ws-quota-pool"><h3>${name}${current?'<span class="ws-badge purple">当前</span>':''}</h3><div class="ws-quota-row"><span>${t().fiveHour}</span><span>${t().reset5}</span><strong>${five}</strong></div><div class="ws-quota-track"><span style="width:${parseInt(five)||100}%"></span></div><div class="ws-quota-row"><span>${t().weekly}</span><span>${t().resetWeek}</span><strong>${week}</strong></div><div class="ws-quota-track"><span style="width:${parseInt(week)}%"></span></div></section>`;
    let content='';
    if(state.quotaView==='usage')content=`<div class="ws-quota-head"><strong>${t().usage}</strong><button data-quota-view="quota">${t().remaining}</button></div><section class="ws-quota-pool"><div class="ws-quota-row"><span>${t().contextUsed}</span><strong>48%</strong></div><div class="ws-quota-track"><span style="width:48%"></span></div><small>291k / 512k</small></section><dl class="ws-usage-stats"><div><dt>${t().cacheHit}</dt><dd>93.4%</dd></div><div><dt>${t().speedGeneration}</dt><dd>193 tok/s</dd></div><div><dt>${t().firstToken}</dt><dd>0.8 s</dd></div><div><dt>${t().mainModelCurrent}</dt><dd>Gemini 4 Hydrogen</dd></div><div><dt>${t().outputTotal}</dt><dd>1.9k tokens</dd></div></dl>`;
    else if(state.quotaView==='accounts')content=`<div class="ws-quota-head"><strong>${t().account}</strong><button data-quota-view="quota">${t().backQuota}</button></div><div class="ws-account-row"><span>Linny</span><small>Ultra · ${t().current}</small></div><div class="ws-account-row"><span>${t().backupAccount}</span><small>${t().proSnapshot}</small><button class="ws-btn" data-action="switch-account">${t().switchAccount}</button></div><div class="ws-account-row"><span>${t().guestAccount}</span><small>${t().noSnapshot}</small><button class="ws-btn" data-action="switch-account">${t().switchAccount}</button></div><button class="ws-account-other" data-action="switch-account">${icon('users')}${t().otherAccount}</button>`;
    else content=`<div class="ws-quota-head"><strong>${t().remaining}</strong><button data-quota-view="usage">${t().usage}</button></div>${pool('Gemini 模型池',true,'>99%','63%')}${pool('Claude / GPT 模型池',false,'98%','99%')}<button class="ws-account-identity" data-quota-view="accounts"><span>Linny <small>Ultra</small></span>${icon('arrow-right')}</button>`;
    showPopover(`<div class="ws-quota-popover">${content}</div>`,$('[data-action="quota"]'),335);
  }
  function insertDraft(text) { closeModal();closePopover();const input=$('#ws-input');input.value=text;input.focus();input.setSelectionRange(text.length,text.length);toast(t().draftInserted); }
  function filePreview() {
    simpleDialog('右侧文件渲染预览',`<div class="ws-file-preview-head"><span class="ws-badge purple">HTML</span><strong>workspace-preview.html</strong></div>${tabs([['preview',t().preview],['source',t().source]],'preview','preview-source')}<div class="ws-preview-canvas"><small>DAYLIGHT WORKSPACE</small><h2>让项目工作<br>保持在视野里。</h2><p>可逆的本地增强，<br>从会话直达每一个工具。</p><button class="ws-btn primary" data-modal="assets">查看项目资产</button></div><div class="ws-detail-row"><span>视口</span><button data-action="preview-viewport">桌面视口 · 390px</button></div><div class="ws-detail-row"><span>渲染方式</span><span>安全沙箱</span></div><div class="ws-detail-row"><span>文件变更</span><span>热刷新 · 演示</span></div>`);
  }
  function handleClick(e) {
    if(!e.target.closest('.ws-window,.ws-modal-backdrop'))return;
    const el=e.target.closest('button,[data-modal],[data-asset],[data-skill],[data-board-project]');if(!el)return;
    const d=el.dataset;
    if(el.hasAttribute('data-board-project')){state.boardDetail=el.getAttribute('data-board-project');renderBoard();icons();return;}
    if(d.modal){openModal(d.modal);return;}
    if(d.skillTab){state.skillTab=d.skillTab;renderSkills();icons();return;}
    if(d.skillCategory){state.skillCategory=d.skillCategory;renderSkills();icons();return;}
    if(d.skill){skillDetail(d.skill);return;}
    if(d.skillInsert){insertDraft(skills.find(s=>s.id===d.skillInsert).prompt);return;}
    if(d.skillArchive){if(!state.archived.includes(d.skillArchive))state.archived.push(d.skillArchive);renderSkills();icons();toast('已${t().skillArchive} · 演示数据');return;}
    if(d.skillRestore){state.archived=state.archived.filter(id=>id!==d.skillRestore);renderSkills();icons();toast(t().skillRestored);return;}
    if(d.worktreeFilter){state.worktreeFilter=d.worktreeFilter;renderWorktree();icons();return;}
    if(d.worktreeSource){state.worktreeSource=d.worktreeSource;renderWorktree();icons();return;}
    if(d.worktree){state.worktree=d.worktree;state.worktreeConfirm=false;renderWorktree();icons();return;}
    if(d.assetScope){state.assetScope=d.assetScope;renderAssets();icons();return;}
    if(d.assetGroup){state.assetGroup=d.assetGroup;renderAssets();icons();return;}
    if(d.asset){assetDetail(d.asset);return;}
    if(d.assetPreview){assetDetail(d.assetPreview);return;}
    if(d.assetInsert){insertDraft(`请基于 @@${assets.find(a=>a.id===d.assetInsert).name} 继续优化当前页面。`);return;}
    if(d.assetDelete){assets.find(a=>a.id===d.assetDelete).deleted=true;renderAssets();icons();toast(t().trashRestore);return;}
    if(d.modelTab){state.modelTab=d.modelTab;renderModels();icons();return;}
    if(d.agentInsert){insertDraft(`@${d.agentInsert} `);return;}
    if(d.boardProject){state.boardDetail=d.boardProject;renderBoard();icons();return;}
    if(d.boardFilter){state.boardFilter=d.boardFilter;renderBoard();icons();return;}
    if(d.boardMode){state.boardMode=d.boardMode;renderBoard();icons();return;}
    if(d.record){state.records[Number(d.record)].done=!state.records[Number(d.record)].done;renderBoard();icons();return;}
    if(d.recordKind){state.recordKind=d.recordKind;renderBoard();icons();return;}
    if(d.module){state.modules[d.module]=!state.modules[d.module];renderSettings();icons();toast(t().demoSaved);return;}
    if(d.theme){state.theme=d.theme;$('.ws-window').classList.toggle('dark',state.theme==='dark');renderSettings();$('#ws-modal').classList.toggle('dark',state.theme==='dark');icons();return;}
    if(d.pet){state.pet=d.pet;renderSettings();icons();return;}
    if(d.roaming){state.roaming=d.roaming==='roam';renderSettings();icons();return;}
    if(d.quotaView){state.quotaView=d.quotaView;quotaPopover();return;}
    if(d.feed){state.feedFilter=d.feed;renderShell();return;}
    if(d.effort){$$('[data-effort]',host).forEach(b=>b.classList.toggle('active',b===el));toast(d.effort);return;}
    if(d.project){state.boardDetail=d.project;openModal('board');return;}
    const actions={
      'close-modal':closeModal,'refresh':()=>toast(t().demoRefreshed),
      'activity':()=>{state.activity=!state.activity;renderShell();},
      'toggle-sidebar':()=>{$('.ws-sidebar').classList.toggle('mobile-open');},
      'thread':()=>toast(t().threadDemo),'more-projects':()=>toast(t().moreProjectsDemo),
      'new-chat':()=>{$('#ws-input').value='';$('#ws-input').focus();toast(t().newChatDemo);},
      'new-project':()=>toast(t().newProjectDemo),
      'copy':async()=>{try{await navigator.clipboard.writeText('antigravity-isdou-theme · demo');toast(t().demoCopy);}catch{toast(t().demoCopyBlocked);}},
      'save-asset':()=>{if(!assets.some(a=>a.id==='saved'))assets.push({id:'saved',name:'conversation-summary.md',kind:'文档',size:'1.8 KB',scope:'project',type:'doc',group:'文档'});toast(t().demoSaved);},
      'fork':()=>showPopover(`<div class="ws-popover-title">${t().forkFrom}</div><div class="ws-popover-menu"><button data-fork="current">${icon('fork')}${t().forkHere}</button><button data-fork="worktree">${icon('board')}${t().forkWorktree}</button></div>`,el,286),
      'lineage-root':()=>{state.forkCreated=false;renderShell();},
      'rename-fork':()=>simpleDialog(t().rename,'<div class="ws-form-field"><label>${t().forkName}</label><input class="ws-input" id="ws-fork-name" value="Douyin Open CLI · 方案 B"></div>','<button class="ws-btn" data-action="close-modal">${t().cancel}</button><button class="ws-btn primary" data-action="confirm-rename">${t().saveRename}</button>'),
      'confirm-rename':()=>{closeModal();toast(t().forkRenamed);},
      'compare-fork':()=>simpleDialog(t().compare,'<div class="ws-compare-grid"><section><strong>${t().mainBranch}</strong><p>${t().forkKeep}</p></section><section><strong>${t().branchB}</strong><p>${t().forkAlternative}</p></section></div>'),
      'fork-children':()=>toast(t().forkNoChildren),
      'quota':quotaPopover,'usage':()=>{state.quotaView='usage';quotaPopover();},
      'pet-menu':()=>showPopover(`<div class="ws-pet-popover"><div class="ws-quota-head"><strong>${t().moduleCompanion}</strong><small>18 ${t().customPet}</small></div><div class="ws-pet-grid">${pets.slice(0,10).map((name,i)=>`<button class="${state.pet===name?'active':''}" data-pet-menu="${name}">${pet(i)}<span>${name}</span></button>`).join('')}</div><footer><button data-action="toggle-roaming">${t().roaming}：${state.roaming?'✓':'—'}</button><button data-modal="settings">${t().settings}</button><button data-action="hide-pet">${t().hideInList}</button></footer></div>`,el,272),
      'hide-pet':()=>{closePopover();$('.ws-pet').hidden=true;toast(t().petHidden);},
      'toggle-roaming':()=>{state.roaming=!state.roaming;closePopover();toast(state.roaming?t().roamingOn:t().roamingOff);},
      'file-preview':filePreview,'preview-viewport':()=>toast(t().viewport),
      'model-menu':()=>showPopover(`<div class="ws-popover-title">${t().selectModel}</div><div class="ws-popover-menu">${['4 Hydrogen','Gemini 3 Flash','Claude Sonnet','GPT · 当前可用'].map(x=>`<button data-model="${x}">${icon('model')}${x}</button>`).join('')}<button data-modal="models">${icon('bot')}${t().orchestration}</button></div>`,el,280),
      'speed':()=>toast(t().speedDemo),
      'approval-detail':()=>simpleDialog(t().approval,'<p>antigravity-isdou-theme · ${t().approval}</p><code>node --test tests/sidebar-activity-feed.test.mjs</code><p>${t().demoNoGit}</p>','<button class="ws-btn" data-action="approval-deny">${t().deny}</button><button class="ws-btn primary" data-action="approval-approve">${t().approve}</button>'),
      'approval-approve':()=>{state.approval=false;closeModal();renderShell();toast(t().approve);},
      'approval-deny':()=>{state.approval=false;closeModal();renderShell();toast(t().deny);},
      'approval-close':()=>{state.approval=false;renderShell();},
      'confirm-resume':()=>{state.resume=false;closeModal();renderShell();toast(t().noMessages);},
      'close-resume':()=>{state.resume=false;renderShell();},
      'skill-back':()=>renderSkills(),'skill-source':()=>toast(t().skillMd),
      'rule-toggle':()=>toast(t().auditToggle),'locate':()=>toast(t().demoFinder),
      'dedup':()=>toast(t().dedupGuard),
      'archive-unused':()=>{state.archived=['legacy-web-scraper'];state.skillTab='archive';renderSkills();icons();toast(t().skillArchived);},
      'plugin-toggle':()=>{el.setAttribute('aria-checked',el.getAttribute('aria-checked')!=='true');toast(t().demoSaved);},
      'backup':()=>toast(t().backupDone),
      'slim-cache':()=>simpleDialog(t().slimTitle,'<p>${t().slimBody}</p><div class="ws-detail-row"><span>${t().cacheTargets}</span><span>node_modules / dist / .build</span></div><div class="ws-detail-row"><span>${t().releaseSize}</span><span>309.1 MB · 演示</span></div><label class="ws-checkbox"><input type="checkbox" id="ws-cache-confirm">${t().slimConfirm}</label>','<button class="ws-btn" data-action="close-modal">${t().cancel}</button><button class="ws-btn primary" data-action="confirm-slim">${t().confirmSlim}</button>'),
      'confirm-slim':()=>{if(!$('#ws-cache-confirm')?.checked){toast(t().slimRequired);return;}closeModal();toast(t().slimDone);},
      'safe-clean':()=>simpleDialog(t().safeTitle,'<p>${t().safeBody}</p>','<button class="ws-btn" data-action="close-modal">${t().cancel}</button><button class="ws-btn primary" data-action="confirm-safe">${t().confirmSafe}</button>'),
      'confirm-safe':()=>{closeModal();toast(t().safeDone);},
      'remove-worktree':()=>{if(!state.worktreeConfirm){state.worktreeConfirm=true;renderWorktree();icons();return;}toast(t().worktreeBlocked);},
      'push':()=>toast(t().pushGuard),
      'asset-back':()=>renderAssets(),'asset-source':()=>toast(t().sourceSwitch),
      'asset-import':()=>toast(t().importFormats),
      'asset-trash':()=>simpleDialog(t().trashAssets,'<div class="ws-record-row"><div>old-workspace.html<small>${t().trashRestore}</small></div><button class="ws-btn" data-action="restore-asset">${t().restore}</button></div><p class="ws-muted">${t().demoNoDelete}</p>'),
      'restore-asset':()=>toast(t().trashRestore),
      'new-group':()=>simpleDialog(t().newGroupTitle,'<div class="ws-form-field"><label>${t().group}</label><input class="ws-input" id="ws-group-name" placeholder="${t().newGroupPlaceholder}" maxlength="30"></div>','<button class="ws-btn" data-action="close-modal">${t().cancel}</button><button class="ws-btn primary" data-action="confirm-group">${t().add}</button>'),
      'confirm-group':()=>{const name=$('#ws-group-name')?.value.trim();if(!name){toast(t().groupRequired);return;}closeModal();toast(t().groupCreated);},
      'batch-assets':()=>toast(t().batchHint),
      'asset-review':()=>simpleDialog(t().reviewTitle,'<p>${t().reviewLead}</p><div class="ws-record-row"><div>${t().reviewReach}<small>${t().reviewNotePending}</small></div><select class="ws-select"><option>${t().reviewPending}</option><option>${t().reviewApply}</option><option>${t().reviewApproved}</option></select></div><div class="ws-record-row"><div>${t().reviewResponsive}<small>${t().reviewNotePlanned}</small></div><select class="ws-select"><option>${t().reviewApply}</option><option>${t().reviewAdjust}</option></select></div>','<button class="ws-btn" data-action="copy">${t().reviewExport}</button><button class="ws-btn primary" data-action="insert-review">${t().reviewInsert}</button>'),
      'insert-review':()=>insertDraft('请根据界面审阅继续修改：${t().reviewReach}，并${t().reviewResponsive}。'),
      'master-toggle':()=>{state.master=!state.master;renderSettings();icons();},
      'standard-modules':()=>{Object.keys(state.modules).forEach(k=>state.modules[k]=k!=='promptSuggestions');state.master=true;renderSettings();icons();toast(t().standardEnabled);},
      'core-modules':()=>{Object.keys(state.modules).forEach(k=>state.modules[k]=['theme','i18n','deadlockHealer','zoomShortcuts','cdpAutoRelaunch','customCss','customJs'].includes(k));renderSettings();icons();},
      'updates':()=>toast(t().updated),
      'toggle-orchestrator':()=>{state.orchestrator=!state.orchestrator;renderModels();icons();},
      'new-agent':()=>simpleDialog(t().newAgent,'<div class="ws-form-field"><label>${t().newAgentName}</label><input class="ws-input" id="ws-agent-name" placeholder="${t().newAgentExample}"></div><div class="ws-form-field"><label>${t().providers}</label><select class="ws-input"><option>${t().localCli} · ${t().readOnly}</option><option>Magpie / API</option></select></div><div class="ws-form-field"><label>${t().newAgentPrompt}</label><textarea class="ws-textarea" placeholder="${t().newAgentPromptHint}"></textarea></div><p class="ws-muted">${t().agentGuard}</p>','<button class="ws-btn" data-action="close-modal">${t().cancel}</button><button class="ws-btn primary" data-action="confirm-agent">${t().agentCreate}</button>'),
      'confirm-agent':()=>{const name=$('#ws-agent-name')?.value.trim();if(!name){toast(t().agentNameRequired);return;}insertDraft(`@${name} `);},
      'agent-filter':()=>toast(t().agentFilter || t().myAgents),'edit-agent':()=>toast(t().editAgentHint),
      'new-source':()=>simpleDialog(t().gatewayAdd,'<div class="ws-form-field"><label>${t().name}</label><input class="ws-input" placeholder="${t().gatewayLocal}"></div><div class="ws-form-field"><label>Base URL（含 /v1）</label><input class="ws-input" id="ws-source-url" placeholder="http://127.0.0.1:11434/v1"></div><p class="ws-muted">${t().sourceNoRequest}</p>','<button class="ws-btn" data-action="close-modal">${t().cancel}</button><button class="ws-btn primary" data-action="confirm-source">${t().gatewaySave}</button>'),
      'confirm-source':()=>{if(!$('#ws-source-url')?.value.trim()){toast(t().sourceRequired);return;}closeModal();toast(t().sourceSaved);},
      'source-test':()=>toast(t().sourceTest),'source-models':()=>toast(t().sourceModels),
      'board-back':()=>{state.boardDetail='';renderBoard();icons();},
      'board-lanes':()=>simpleDialog(t().manageLanes,'<p>${[t().boardIdeas,t().boardDeveloping,t().boardTesting,t().boardLive,t().boardPaused].join(" · ")}</p><p class="ws-muted">${t().lanesBody}</p>'),
      'save-project':()=>toast(t().projectSaved),
      'board-status':()=>toast(t().projectStatusSaved),
      'scan-nodes':()=>toast(t().nodeScanning),
      'subscription':()=>toast(t().subscription),
      'article':()=>simpleDialog(t().article,'<p>${t().articleBody}</p><p class="ws-muted">${t().articleNote}</p>'),
      'accounts':()=>{state.quotaView='accounts';quotaPopover();},
      'switch-account':()=>toast(t().demoNoLogin),
      'folder':()=>toast(t().folder || t().newProjectDemo),
      'resume':()=>{closeModal();state.resume=true;renderShell();},
      'approval':()=>{closeModal();state.approval=true;renderShell();},
      'hide-project':()=>toast(t().hiddenProjectsBody),
      'hidden-projects':()=>simpleDialog(t().hiddenProjects,'<p>${t().hiddenProjectsBody}</p>'+boardProjects.slice(0,3).map(p=>`<div class="ws-record-row"><div>${p.name}<small>${p.branch} · ${t().projects}</small></div><button class="ws-btn" data-action="restore-project">${t().restoreProject}</button></div>`).join('')),
      'restore-project':()=>toast(t().restoreProject),
      'project-menu':()=>showPopover(`<div class="ws-popover-menu"><button data-action="pin-project">${icon('bookmark')}${t().pin}</button><button data-action="copy">${icon('copy')}${t().copyProject}</button><button data-action="project-settings">${icon('settings')}${t().projectSettings}</button><button data-action="locate">${icon('folder')}${t().showFinder}</button><button data-action="custom-icon">${icon('image')}${t().customIcon}</button><button data-action="hide-project">${icon('eye-off')}${t().hideInList}</button><button data-action="delete-project">${icon('trash')}${t().deleteProject}</button></div>`,el,250),
      'pin-project':()=>{closePopover();toast(t().projectPinned);},'project-settings':()=>toast(t().settingsNative),
      'custom-icon':()=>toast(t().iconGuard),
      'delete-project':()=>{closePopover();simpleDialog(t().deleteProject,'<p>${t().deleteProjectBody}</p>','<button class="ws-btn" data-action="close-modal">${t().goBack}</button>');},
      'mark-read':()=>toast(t().markReadDemo),
      'settings-nav':()=>toast(t().settingsGroupHint),
      'auto-update':()=>{el.setAttribute('aria-checked',el.getAttribute('aria-checked')!=='true');toast(t().autoUpdatePref);},
      'anonymous-stats':()=>{el.setAttribute('aria-checked',el.getAttribute('aria-checked')!=='true');toast(t().anonymousPref);},
      'custom-pet':()=>toast(t().customPetGuard)
    };
    if(d.fork){state.forkCreated=true;closePopover();renderShell();toast(d.fork==='worktree'?t().forkCreatedWorktree:t().forkCreated);return;}
    if(d.model){closePopover();toast(d.model);return;}
    if(d.petMenu){state.pet=d.petMenu;closePopover();renderShell();toast(t().petChanged);return;}
    if(actions[d.action]){e.preventDefault();actions[d.action]();}
  }
  function handleChange(e) {
    const t=e.target;
    if(t.id==='ws-skill-source'){state.skillSource=t.value;renderSkills();icons();}
    if(t.id==='ws-asset-kind'){state.assetKind=t.value;renderAssets();icons();}
    if(t.dataset.assetMove){const a=assets.find(x=>x.id===t.dataset.assetMove);a.scope=t.value;toast(t().demoSaved);}
    if(t.dataset.orchestrator){state[t.dataset.orchestrator]=t.value;state.orchestrator=true;renderModels();icons();toast(t().orchestration);}
  }
  function handleInput(e) {
    const t=e.target;
    if(t.id==='ws-skill-search'){state.skillQuery=t.value;clearTimeout(t._timer);t._timer=setTimeout(()=>{renderSkills();icons();const input=$('#ws-skill-search');input.focus();input.setSelectionRange(input.value.length,input.value.length);},180);}
    if(t.id==='ws-asset-search'){state.assetQuery=t.value;clearTimeout(t._timer);t._timer=setTimeout(()=>{renderAssets();icons();const input=$('#ws-asset-search');input.focus();input.setSelectionRange(input.value.length,input.value.length);},180);}
    if(t.id==='ws-side-search'){const q=t.value.toLowerCase();$$('.ws-thread,.ws-collapsed-project,.ws-pinned-row',host).forEach(el=>el.hidden=!el.textContent.toLowerCase().includes(q));}
    if(t.id==='ws-input'){
      if(t.value.endsWith('@@')){showPopover(`<div class="ws-popover-title">@@ ${t().library}</div><div class="ws-popover-menu">${assets.filter(a=>!a.deleted).map(a=>`<button data-asset-insert="${a.id}">${icon('grid')}${a.name}<small>${a.kind}</small></button>`).join('')}</div>`,t,330);}
      else if(t.value.endsWith('@')){showPopover(`<div class="ws-popover-title">@ ${t().models}</div><div class="ws-popover-menu">${['Codex 代码二审官','Claude 架构挑刺员','Magpie 外部模型顾问'].map(x=>`<button data-agent-insert="${x}">${icon('bot')}@${x}</button>`).join('')}</div>`,t,300);}
      else closePopover();
    }
  }
  function handleSubmit(e) {
    if(e.target.id==='ws-composer'){e.preventDefault();const v=$('#ws-input').value.trim();toast(v?t().noMessages:t().mentionHint);}
    if(e.target.id==='ws-record-form'){e.preventDefault();const input=$('#ws-record-input');if(!input.value.trim()){input.focus();return;}state.records.push({kind:state.recordKind,text:input.value.trim(),done:false});renderBoard();icons();toast(t().projectSaved);}
  }
  function handleKeys(e) {
    if(e.key==='Escape'){closePopover();if(state.modal)closeModal();}
    if(e.altKey&&e.shiftKey){const map={a:'assets',b:'board',w:'worktree',s:'models',g:'nodes',m:'settings'};if(map[e.key.toLowerCase()]){e.preventDefault();openModal(map[e.key.toLowerCase()]);}if(e.key.toLowerCase()==='r'){e.preventDefault();state.activity=!state.activity;renderShell();}}
    if((e.metaKey||e.ctrlKey)&&e.shiftKey&&e.key.toLowerCase()==='k'){e.preventDefault();openModal('skills');}
    if(e.key==='Tab'&&state.modal){const focusable=$$('button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex="0"]',$('#ws-modal')).filter(x=>x.getClientRects().length);if(focusable.length){const first=focusable[0],last=focusable.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}}
  }
  document.addEventListener('click',handleClick);
  document.addEventListener('change',handleChange);
  document.addEventListener('input',handleInput);
  document.addEventListener('submit',handleSubmit);
  document.addEventListener('keydown',handleKeys);
  renderShell();
})();
