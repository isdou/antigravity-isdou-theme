/**
 * Part 05: 5-Locale UI Localization Engine (zh-CN / zh-TW / en / ja / ko, fallback en)
 *
 * - Automatically detects Antigravity's active language from `<html lang>`, `chrome.i18n`, or `navigator.language`.
 * - Provides `getIsdouLocale()`, `isdouT(zh, enFallback)`, and upgrades `isdouText(zh, en)` to 5 locales.
 * - Watches `<html lang>` changes and live-localizes strictly our own `#isdou-*` / `.isdou-*` UI containers
 *   without ever touching Antigravity's native UI or user chat/code content.
 */
  const ISDOU_LOCALE_INDEX = { 'zh-CN': 0, 'zh-TW': 1, en: 2, ja: 3, ko: 4 };

  function normalizeIsdouLocale(raw) {
    const s = String(raw || '').trim().replace(/_/g, '-').toLowerCase();
    if (!s) return '';
    if (s === 'zh-tw' || s === 'zh-hk' || s === 'zh-mo' || s.startsWith('zh-hant')) return 'zh-TW';
    if (s === 'zh' || s.startsWith('zh-')) return 'zh-CN';
    if (s === 'ja' || s.startsWith('ja-')) return 'ja';
    if (s === 'ko' || s.startsWith('ko-')) return 'ko';
    return 'en';
  }

  function getIsdouLocale() {
    try {
      const docLang = document.documentElement?.getAttribute?.('lang') || document.documentElement?.lang || '';
      if (String(docLang).trim()) return normalizeIsdouLocale(docLang);
    } catch {}
    try {
      const uiLang = window.chrome?.i18n?.getUILanguage?.();
      if (String(uiLang || '').trim()) return normalizeIsdouLocale(uiLang);
    } catch {}
    try {
      const navLang = typeof navigator !== 'undefined' ? navigator.language || navigator.languages?.[0] || '' : '';
      if (String(navLang).trim()) return normalizeIsdouLocale(navLang);
    } catch {}
    return 'en';
  }

  // [zh-CN, zh-TW, en, ja, ko]
  const ISDOU_UI_MESSAGES = [
    // === 54-module-manager & BUILTIN_MODULES_CATALOG ===
    ['isdou 主题', 'isdou 主題', 'isdou Theme', 'isdou テーマ', 'isdou 테마'],
    ['核心外观', '核心外觀', 'Appearance', '外観', '외관'],
    ['工作台与效率增强', '工作台與效率增強', 'Workspace & Productivity', 'ワークスペースと生産性', '워크스페이스 및 생산성'],
    ['更新、守护与扩展', '更新、守護與擴充', 'Updates, Daemon & Extensions', '更新・デーモン・拡張機能', '업데이트, 데몬 및 확장'],
    ['总开关', '總開關', 'Master Switch', 'マスタースイッチ', '마스터 스위치'],
    ['扩展总开关', '擴充總開關', 'Extension Master Switch', '拡張マスタースイッチ', '확장 마스터 스위치'],
    ['开启常规模块', '開啟常規模組', 'Enable Standard', '標準を有効化', '표준 모듈 켜기'],
    ['仅留核心', '僅留核心', 'Core Only', 'コアのみ', '코어만 유지'],
    ['检查更新', '檢查更新', 'Check Updates', '更新を確認', '업데이트 확인'],
    ['关闭', '關閉', 'Close', '閉じる', '닫기'],
    ['关闭 (Esc)', '關閉 (Esc)', 'Close (Esc)', '閉じる (Esc)', '닫기 (Esc)'],
    ['恢复', '恢復', 'Resume', '再開', '다시 켜기'],
    ['刷新', '重新整理', 'Refresh', '更新', '새로고침'],
    ['保存', '儲存', 'Save', '保存', '저장'],
    ['取消', '取消', 'Cancel', 'キャンセル', '취소'],
    ['确定', '確定', 'Confirm', '確認', '확인'],
    ['移除', '移除', 'Remove', '削除', '제거'],
    ['清空', '清空', 'Clear', 'クリア', '비우기'],
    ['设置', '設定', 'Settings', '設定', '설정'],
    ['隐藏', '隱藏', 'Hide', '非表示', '숨기기'],
    ['停止', '停止', 'Stop', '停止', '중지'],
    ['全部', '全部', 'All', 'すべて', '전체'],
    ['其他', '其他', 'Other', 'その他', '기타'],
    ['当前', '目前', 'Current', '現在', '현재'],
    ['自定义', '自訂', 'Custom', 'カスタム', '사용자 지정'],
    ['加载中…', '載入中…', 'Loading…', '読み込み中…', '불러오는 중…'],
    ['读取中...', '讀取中...', 'Loading...', '読み込み中...', '불러오는 중...'],
    ['配置已热更新', '設定已熱更新', 'Settings hot-reloaded', '設定をホットリロードしました', '설정이 핫 리로드되었습니다'],
    ['配置服务未连接', '設定服務未連線', 'Config service disconnected', '設定サービス未接続', '설정 서비스에 연결되지 않음'],
    ['操作超时', '操作逾時', 'Operation timed out', 'タイムアウトしました', '작업 시간이 초과되었습니다'],
    ['请求超时', '請求逾時', 'Request timed out', 'リクエストがタイムアウトしました', '요청 시간이 초과되었습니다'],
    ['空响应', '空回應', 'Empty response', '空の応答', '빈 응답'],
    ['调用失败', '呼叫失敗', 'Call failed', '呼び出しに失敗しました', '호출 실패'],
    ['更新失败', '更新失敗', 'Update failed', '更新に失敗しました', '업데이트 실패'],
    ['未知错误', '未知錯誤', 'Unknown error', '不明なエラー', '알 수 없는 오류'],
    ['极简主题与侧栏', '極簡主題與側欄', 'Minimal Theme & Sidebar', 'ミニマルテーマとサイドバー', '미니멀 테마 및 사이드바'],
    ['实时配额与上下文徽章', '即時配額與上下文徽章', 'Live Quota & Context HUD', 'リアルタイムクォータ・コンテキスト HUD', '실시간 할당량 및 컨텍스트 HUD'],
    ['小豆工作台伴侣', '小豆工作台伴侶', 'Xiaodou Desk Companion', 'Xiaodou デスクコンパニオン', '샤오더우 데스크 컴패니언'],
    ['会话与回答统计', '工作階段與回答統計', 'Session & Turn Telemetry', 'セッション・応答統計', '세션 및 응답 통계'],
    ['UI 参考图资产库', 'UI 參考圖資產庫', 'UI Asset Library', 'UI アセットライブラリ', 'UI 에셋 라이브러리'],
    ['项目 UI 资产库', '專案 UI 資產庫', 'Project UI Asset Library', 'プロジェクト UI アセットライブラリ', '프로젝트 UI 에셋 라이브러리'],
    ['右侧文件渲染预览', '右側檔案算繪預覽', 'Side File Preview', 'サイドファイルプレビュー', '사이드 파일 미리보기'],
    ['项目进度看板', '專案進度看板', 'Project Board', 'プロジェクトボード', '프로젝트 보드'],
    ['SkillDex 技能图鉴', 'SkillDex 技能圖鑑', 'SkillDex Catalog', 'SkillDex スキル図鑑', 'SkillDex 스킬 도감'],
    ['Worktree 清理工作台', 'Worktree 清理工作台', 'Worktree Cleaner', 'Worktree クリーナー', 'Worktree 클리너'],
    ['Article Studio 写作插件', 'Article Studio 寫作外掛', 'Article Studio', 'Article Studio', 'Article Studio'],
    ['对话分支 Fork', '對話分支 Fork', 'Conversation Fork', '会話フォーク', '대화 분기 Fork'],
    ['Tab 提示词联想', 'Tab 提示詞聯想', 'Tab Prompt Suggestions', 'Tab プロンプト補完', 'Tab 프롬프트 자동완성'],
    ['侧栏项目隐藏', '側欄專案隱藏', 'Sidebar Project Hider', 'サイドバープロジェクト非表示', '사이드바 프로젝트 숨기기'],
    ['原生一键切号', '原生一鍵切號', '1-Click Account Switcher', 'ワンクリックアカウント切替', '원클릭 계정 전환'],
    ['拖放文件夹打开项目', '拖放資料夾開啟專案', 'Folder Drop to Open', 'フォルダドロップで開く', '폴더 드롭으로 프로젝트 열기'],
    ['后台审批悬浮条与返航', '背景審批懸浮條與返航', 'Background Approval Bar', 'バックグラウンド承認バー', '백그라운드 승인 바'],
    ['外部模型 Subagent 工坊', '外部模型 Subagent 工坊', 'External Subagent Studio', '外部モデル Subagent スタジオ', '외부 모델 Subagent 스튜디오'],
    ['AI 节点送中体检台', 'AI 節點地區體檢台', 'AI Node Region Scanner', 'AI ノード地域スキャナー', 'AI 노드 지역 스캐너'],
    ['配额恢复自动续跑', '配額恢復自動續跑', 'Quota Auto-Resume', 'クォータ回復自動再開', '할당량 복구 자동 재개'],
    ['设置防卡死修复', '設定防卡死修復', 'Settings Deadlock Healer', '設定デッドロック修復', '설정 멈춤 방지'],
    ['缩放快捷键', '縮放快速鍵', 'Zoom Shortcuts', 'ズームショートカット', '확대/축소 단축키'],
    ['CDP 守护与自动重连', 'CDP 守護與自動重連', 'CDP Daemon & Auto-Reconnect', 'CDP デーモンと自動再接続', 'CDP 데몬 및 자동 재연결'],
    ['自定义 CSS 样式', '自訂 CSS 樣式', 'Custom CSS', 'カスタム CSS', '사용자 지정 CSS'],
    ['自定义 JS 脚本', '自訂 JS 腳本', 'Custom JS', 'カスタム JS', '사용자 지정 JS'],
    ['Obsidian 深色', 'Obsidian 深色', 'Obsidian Dark', 'Obsidian ダーク', 'Obsidian 다크'],
    ['Daylight 浅色', 'Daylight 淺色', 'Daylight Light', 'Daylight ライト', 'Daylight 라이트'],
    ['系统外观', '系統外觀', 'App Appearance', 'アプリの外観', '앱 외관'],
    ['侧栏布局', '側欄佈局', 'Sidebar Layout', 'サイドバー配置', '사이드바 레이아웃'],
    ['双层图标轨', '雙層圖示軌', 'Dual Icon Rail', 'アイコンレール', '듀얼 아이콘 레일'],
    ['经典单栏', '經典單欄', 'Classic Single', 'クラシック', '클래식 단일'],
    ['主页', '主頁', 'Home', 'ホーム', '홈'],
    ['更多工具', '更多工具', 'More Tools', 'その他のツール', '더 많은 도구'],
    ['自动化任务', '自動化任務', 'Automations', 'オートメーション', '자동화'],
    ['插件', '外掛', 'Plugins', 'プラグイン', '플러그인'],
    ['技能与自定义', '技能與自訂', 'Skills & Customizations', 'スキルとカスタマイズ', '스킬 및 사용자 지정'],
    ['系统设置', '系統設定', 'System Settings', 'システム設定', '시스템 설정'],
    ['主导航栏', '主導覽列', 'Primary Navigation', 'メインナビゲーション', '기본 탐색'],
    ['跟随宿主主题模式，点击可前往「外观界面」切换深浅', '跟隨宿主主題模式，點擊可前往「外觀介面」切換深淺', 'Follows Antigravity theme — click to switch light/dark in Appearance', 'ホストテーマに連動（クリックして外観設定で切替）', '호스트 테마에 연동 (클릭하여 외관 설정에서 전환)'],
    ['联想模型', '聯想模型', 'Suggestion Model', '補完モデル', '추천 모델'],
    ['开启后会将最近一轮对话片段发送到 Antigravity 模型，并使用账号配额。', '開啟後會將最近一輪對話片段傳送到 Antigravity 模型，並使用帳號配額。', 'Sends the latest turn snippet to the selected model and consumes quota.', '有効にすると直近の会話断片をモデルに送信し、クォータを消費します。', '활성화하면 최근 대화 일부를 모델에 전송하며 할당량을 사용합니다.'],
    ['伴侣活动方式', '伴侶活動方式', 'Companion Movement', 'コンパニオンの動き', '컴패니언 이동 방식'],
    ['散步', '散步', 'Roam', '散歩', '산책'],
    ['定点', '定點', 'Fixed', '固定', '고정'],
    ['输入框窗台拖拽换位 · 右键伴侣秒切形象 · 兼容', '輸入框窗台拖曳換位 · 右鍵伴侶秒切形象 · 相容', 'Drag on composer ledge · Right-click to switch · Compatible with', '入力欄上でドラッグ移動・右クリックで切替・互換:', '입력창 위에서 드래그 이동 · 우클릭 전환 · 호환:'],
    ['缓存口径', '快取口徑', 'Cache Scope', 'キャッシュ集計', '캐시 기준'],
    ['缓存命中口径', '快取命中口徑', 'Cache Hit Scope', 'キャッシュヒット集計', '캐시 적중 기준'],
    ['会话累计', '工作階段累計', 'Session', 'セッション累計', '세션 누적'],
    ['单步', '單步', 'Step', 'ステップ単位', '단일 스텝'],
    ['自动检查更新', '自動檢查更新', 'Auto-Check Updates', '自動アップデート確認', '자동 업데이트 확인'],
    ['匿名安装统计', '匿名安裝統計', 'Anonymous Install Stats', '匿名インストール統計', '익명 설치 통계'],
    ['仅上报版本与系统信息，不含账号或对话', '僅上報版本與系統資訊，不含帳號或對話', 'Reports version & OS only — no account or chat data', 'バージョンと OS のみ送信（アカウント・会話なし）', '버전 및 OS 정보만 전송 (계정/대화 없음)'],
    ['本地扩展 (user/extensions)', '本地擴充 (user/extensions)', 'Local Extensions (user/extensions)', 'ローカル拡張 (user/extensions)', '로컬 확장 (user/extensions)'],
    ['支持作者', '支持作者', 'Support the Author', '作者を応援', '제작자 응원하기'],
    ['喜欢的话，去 GitHub 点个 Star', '喜歡的話，去 GitHub 點個 Star', 'If you enjoy this theme, give it a Star on GitHub', '気に入ったら GitHub で Star をお願いします', '마음에 드신다면 GitHub에서 Star를 눌러주세요'],
    ['点个 Star', '點個 Star', 'Star on GitHub', 'Star を付ける', 'Star 누르기'],
    ['扩展总开关已关闭，所有模块当前处于暂停状态', '擴充總開關已關閉，所有模組目前處於暫停狀態', 'Master switch is off — all modules are currently paused', 'マスタースイッチがオフのため全モジュールが一時停止中です', '마스터 스위치가 꺼져 있어 모든 모듈이 일시 중지되었습니다'],
    ['提示词联想沿用单项设置', '提示詞聯想沿用單項設定', 'Prompt suggestions keeps its own toggle', 'プロンプト補完は個別設定を維持します', '프롬프트 자동완성은 개별 설정을 유지합니다'],
    ['打开工坊', '開啟工坊', 'Open Studio', 'スタジオを開く', '스튜디오 열기'],
    ['打开体检台', '開啟體檢台', 'Open Scanner', 'スキャナーを開く', '스캐너 열기'],

    // === 65-composer-bar (Quota & Context HUD) ===
    ['配额', '配額', 'Quota', 'クォータ', '할당량'],
    ['额度', '額度', 'Quota', 'クォータ', '할당량'],
    ['用量', '用量', 'Usage', '使用量', '사용량'],
    ['5 小时', '5 小時', '5-Hour', '5 時間', '5시간'],
    ['本周总计', '本週總計', 'Weekly', '週間合計', '주간 합계'],
    ['今日', '今日', 'Daily', '本日', '오늘'],
    ['模型池', '模型池', 'Model Pool', 'モデルプール', '모델 풀'],
    ['Gemini 模型池', 'Gemini 模型池', 'Gemini Pool', 'Gemini プール', 'Gemini 풀'],
    ['Claude / GPT 模型池', 'Claude / GPT 模型池', 'Claude / GPT Pool', 'Claude / GPT プール', 'Claude / GPT 풀'],
    ['登录已过期', '登入已過期', 'Session expired', 'ログイン期限切れ', '로그인 만료됨'],
    ['请求受限', '請求受限', 'Rate limited', 'レート制限中', '요청 제한됨'],
    ['Magpie 额度', 'Magpie 額度', 'Magpie Quota', 'Magpie クォータ', 'Magpie 할당량'],
    ['Magpie 接入额度', 'Magpie 接入額度', 'Magpie Connected Quotas', 'Magpie 連携クォータ', 'Magpie 연동 할당량'],
    ['等待额度更新', '等待額度更新', 'Awaiting quota update', 'クォータ更新待ち', '할당량 업데이트 대기 중'],
    ['Magpie 未连接（127.0.0.1:3425）', 'Magpie 未連線（127.0.0.1:3425）', 'Magpie not connected (127.0.0.1:3425)', 'Magpie 未接続 (127.0.0.1:3425)', 'Magpie 연결 안 됨 (127.0.0.1:3425)'],
    ['不可用', '不可用', 'Unavailable', '利用不可', '사용 불가'],
    ['已耗尽', '已耗盡', 'Depleted', '枯渇', '소진됨'],
    ['暂无配额数据', '暫無配額資料', 'No quota data', 'クォータデータなし', '할당량 데이터 없음'],
    ['暂无模型配额数据', '暫無模型配額資料', 'No model quota data', 'モデルクォータデータなし', '모델 할당량 데이터 없음'],
    ['同额度型号', '同額度型號', 'Shared-quota models', '共有クォータモデル', '동일 할당량 모델'],
    ['包含模型', '包含模型', 'Included models', '対象モデル', '포함된 모델'],
    ['正在同步 Magpie 额度…', '正在同步 Magpie 額度…', 'Syncing Magpie quotas…', 'Magpie クォータ同期中…', 'Magpie 할당량 동기화 중…'],
    ['暂无已接入模型的 Magpie 额度', '暫無已接入模型的 Magpie 額度', 'No Magpie quota for connected models', '連携モデルの Magpie クォータがありません', '연동된 모델의 Magpie 할당량 없음'],
    ['账号', '帳號', 'Account', 'アカウント', '계정'],
    ['账号管理', '帳號管理', 'Accounts', 'アカウント管理', '계정 관리'],
    ['当前账号', '目前帳號', 'Current Account', '現在のアカウント', '현재 계정'],
    ['已记录的账号', '已記錄的帳號', 'Saved Accounts', '保存済みアカウント', '저장된 계정'],
    ['使用其他账号…', '使用其他帳號…', 'Use another account…', '別のアカウントを使用…', '다른 계정 사용…'],
    ['等待验证', '等待驗證', 'Awaiting verification', '認証待ち', '인증 대기 중'],
    ['等待浏览器验证', '等待瀏覽器驗證', 'Awaiting browser verification', 'ブラウザ認証待ち', '브라우저 인증 대기 중'],
    ['重新打开', '重新開啟', 'Reopen', '再度開く', '다시 열기'],
    ['复制链接', '複製連結', 'Copy Link', 'リンクをコピー', '링크 복사'],
    ['取消验证', '取消驗證', 'Cancel Verification', '認証をキャンセル', '인증 취소'],
    ['立即刷新额度', '立即重新整理額度', 'Refresh quota now', 'クォータを今すぐ更新', '지금 할당량 새로고침'],
    ['刷新额度数据', '重新整理額度資料', 'Refresh quota data', 'クォータを更新', '할당량 새로고침'],
    ['会话用量', '工作階段用量', 'Session Usage', 'セッション使用量', '세션 사용량'],
    ['剩余额度', '剩餘額度', 'Remaining Quota', '残りクォータ', '남은 할당량'],
    ['返回额度', '返回額度', 'Back to Quota', 'クォータへ戻る', '할당량으로 돌아가기'],
    ['此会话暂无统计', '此工作階段暫無統計', 'No stats for this session yet', 'このセッションの統計はまだありません', '이 세션의 통계가 아직 없습니다'],
    ['压缩中', '壓縮中', 'Compacting', '圧縮中', '압축 중'],
    ['已压缩', '已壓縮', 'Compacted', '圧縮済み', '압축됨'],
    ['下一次调用后更新', '下一次呼叫後更新', 'Updates on next call', '次回呼び出し時に更新', '다음 호출 시 업데이트'],
    ['单步缓存命中', '單步快取命中', 'Step Cache Hit', 'ステップキャッシュ率', '스텝 캐시 적중률'],
    ['累计缓存命中', '累計快取命中', 'Session Cache Hit', '累計キャッシュ率', '누적 캐시 적중률'],
    ['生成速度', '生成速度', 'Output Speed', '生成速度', '생성 속도'],
    ['首 Token 延迟', '首 Token 延遲', 'Time to First Token', '初回トークン遅延', '첫 토큰 지연'],
    ['上下文窗口', '上下文視窗', 'Context Window', 'コンテキストウィンドウ', '컨텍스트 창'],
    ['上下文已用', '上下文已用', 'Context Used', 'コンテキスト使用率', '컨텍스트 사용'],
    ['上下文', '上下文', 'Context', 'コンテキスト', '컨텍스트'],
    ['会话', '工作階段', 'Session', 'セッション', '세션'],
    ['模型剩余额度', '模型剩餘額度', 'Model Remaining Quota', 'モデル残りクォータ', '모델 남은 할당량'],
    ['重置时间已过', '重設時間已過', 'Reset time passed', 'リセット時刻経過', '초기화 시간 경과'],
    ['暂无配额快照', '暫無配額快照', 'No quota snapshot', 'クォータスナップショットなし', '할당량 스냅샷 없음'],

    // === 50-telemetry-ui ===
    ['连接异常', '連線異常', 'Connection Error', '接続エラー', '연결 오류'],
    ['等待响应...', '等待回應...', 'Waiting...', '応答待ち...', '응답 대기 중...'],
    ['生成中...', '生成中...', 'Generating...', '生成中...', '생성 중...'],
    ['就绪', '就緒', 'Ready', '準備完了', '준비됨'],
    ['当前上下文', '目前上下文', 'Current Context', '現在のコンテキスト', '현재 컨텍스트'],
    ['本轮输出', '本輪輸出', 'Turn Output', 'このターンの出力', '이번 턴 출력'],
    ['本轮累计输入', '本輪累計輸入', 'Turn Input', 'このターンの入力', '이번 턴 입력'],
    ['速度与耗时', '速度與耗時', 'Speed & Duration', '速度と所要時間', '속도 및 소요 시간'],

    // === 52-t3-sidebar ===
    ['新对话', '新對話', 'New Thread', '新しいスレッド', '새 대화'],
    ['待确认', '待確認', 'Needs Approval', '承認待ち', '승인 대기'],
    ['待输入', '待輸入', 'Needs Input', '入力待ち', '입력 대기'],
    ['运行中', '執行中', 'Running', '実行中', '실행 중'],
    ['已完成', '已完成', 'Completed', '完了', '완료'],
    ['检查主题更新', '檢查主題更新', 'Check Theme Updates', 'テーマ更新を確認', '테마 업데이트 확인'],
    ['正在检查主题更新…', '正在檢查主題更新…', 'Checking for updates…', '更新を確認中…', '업데이트 확인 중…'],
    ['当前已是最新版', '目前已是最新版', 'Already up to date', '最新バージョンです', '이미 최신 버전입니다'],
    ['暂无正式发布版本', '暫無正式發布版本', 'No release available yet', '公開リリースがありません', '공개된 릴리스가 없습니다'],
    ['检查更新失败，请稍后重试', '檢查更新失敗，請稍後重試', 'Update check failed, please retry', '更新の確認に失敗しました', '업데이트 확인 실패, 다시 시도하세요'],
    ['当前为源码开发目录，请直接 git pull 更新', '目前為原始碼開發目錄，請直接 git pull 更新', 'Development tree — run git pull to update', '開発ディレクトリです。git pull で更新してください', '개발 디렉토리입니다. git pull로 업데이트하세요'],

    // === 55-project-hider & 56-project-board ===
    ['在列表中隐藏', '在清單中隱藏', 'Hide from list', 'リストから非表示', '목록에서 숨기기'],
    ['全部恢复', '全部恢復', 'Restore All', 'すべて復元', '모두 복원'],
    ['暂无隐藏的文件夹', '暫無隱藏的資料夾', 'No hidden folders', '非表示のフォルダはありません', '숨겨진 폴더 없음'],
    ['恢复显示', '恢復顯示', 'Show', '表示する', '다시 표시'],
    ['项目看板', '專案看板', 'Project Board', 'プロジェクトボード', '프로젝트 보드'],

    // === 66-companion ===
    ['小豆伴侣', '小豆伴侶', 'Xiaodou Companion', 'Xiaodou コンパニオン', '샤오더우 컴패니언'],
    ['小豆', '小豆', 'Xiaodou', 'Xiaodou', '샤오더우'],
    ['待确认 · 点击展开', '待確認 · 點擊展開', 'Pending approval · Click to open', '承認待ち・クリックで開く', '승인 대기 · 클릭하여 열기'],
    ['小豆救火中 · 连接或执行异常', '小豆救火中 · 連線或執行異常', 'Error detected · Connection or run issue', 'エラー検知・接続または実行異常', '오류 감지 · 연결 또는 실행 이상'],
    ['连接或执行异常', '連線或執行異常', 'Connection or execution error', '接続または実行エラー', '연결 또는 실행 오류'],
    ['等待响应中…', '等待回應中…', 'Waiting for response…', '応答待機中…', '응답 대기 중…'],
    ['戴眼镜深度思考中', '戴眼鏡深度思考中', 'Deep thinking…', '深く思考中…', '깊이 생각 중…'],
    ['闪电加速干活中', '閃電加速幹活中', 'Working fast…', '高速処理中…', '빠르게 작업 중…'],
    ['正在干活中…', '正在幹活中…', 'Working…', '作業中…', '작업 중…'],
    ['散步：开', '散步：開', 'Roam: On', '散歩: オン', '산책: 켜짐'],
    ['散步：关', '散步：關', 'Roam: Off', '散歩: オフ', '산책: 꺼짐'],

    // === 67-approval-bar ===
    ['批准', '核准', 'Approve', '承認', '승인'],
    ['拒绝', '拒絕', 'Reject', '拒否', '거부'],
    ['查看', '查看', 'View', '表示', '보기'],
    ['去处理 ↗', '去處理 ↗', 'Open ↗', '開く ↗', '열기 ↗'],
    ['← 返航', '← 返航', '← Return', '← 戻る', '← 돌아가기'],
    ['← 回到刚才对话', '← 回到剛才對話', '← Back to previous thread', '← 前の会話へ戻る', '← 이전 대화로 돌아가기'],
    ['上一条', '上一則', 'Previous', '前へ', '이전'],
    ['下一条', '下一則', 'Next', '次へ', '다음'],
    ['暂时收起', '暫時收起', 'Dismiss', '一時的に隠す', '잠시 숨기기'],
    ['命令确认', '指令確認', 'Command Approval', 'コマンド承認', '명령 승인'],
    ['工具确认', '工具確認', 'Tool Approval', 'ツール承認', '도구 승인'],
    ['操作确认', '操作確認', 'Action Approval', '操作承認', '작업 승인'],
    ['有操作等待确认', '有操作等待確認', 'Action waiting for approval', '承認待ちの操作があります', '승인 대기 중인 작업이 있습니다'],
    ['等待你的选择或补充回复', '等待你的選擇或補充回覆', 'Waiting for your input', '入力または選択を待っています', '입력 또는 선택을 기다리는 중'],
    ['刚才的对话', '剛才的對話', 'Previous thread', '前の会話', '이전 대화'],
    ['后台待审批与返航', '背景待審批與返航', 'Background Approvals', 'バックグラウンド承認', '백그라운드 승인'],

    // === 63-model-subagents ===
    ['助手', '助手', 'Assistant', 'アシスタント', '어시스턴트'],
    ['选择 @子Agent', '選擇 @子Agent', 'Pick @Subagent', '@サブエージェントを選択', '@서브에이전트 선택'],
    ['@ 外部模型子 Agent', '@ 外部模型子 Agent', '@ External Subagents', '@ 外部サブエージェント', '@ 외부 서브에이전트'],
    ['执行器', '執行器', 'Executor', '実行モデル', '실행기'],
    ['审核', '審核', 'Reviewer', 'レビュー', '검토기'],
    ['编排', '編排', 'Orch', '編成', '오케스트레이터'],
    ['外部模型编排', '外部模型編排', 'External Orchestrator', '外部モデル編成', '외부 모델 오케스트레이터'],
    ['外部模型编排（Magpie / CLI / 自定义网关）', '外部模型編排（Magpie / CLI / 自訂閘道）', 'External Model Orchestration (Magpie / CLI / API)', '外部モデル編成（Magpie / CLI / API）', '외부 모델 오케스트레이터 (Magpie / CLI / API)'],
    ['外部执行器模型', '外部執行器模型', 'External Executor Model', '外部実行モデル', '외부 실행기 모델'],
    ['审核模型（可选）', '審核模型（可選）', 'Reviewer Model (Optional)', 'レビューモデル（任意）', '검토 모델 (선택)'],
    ['模型来源与完整工坊…', '模型來源與完整工坊…', 'Providers & Full Studio…', 'プロバイダーとスタジオ…', '모델 소스 및 전체 스튜디오…'],
    ['外部模型 Token 消耗明细', '外部模型 Token 消耗明細', 'External Model Token Usage', '外部モデル トークン使用内訳', '외부 모델 토큰 사용 내역'],
    ['输入', '輸入', 'Input', '入力', '입력'],
    ['输出', '輸出', 'Output', '出力', '출력'],
    ['缓存', '快取', 'Cache', 'キャッシュ', '캐시'],
    ['最近一次', '最近一次', 'Latest Call', '直近の呼び出し', '최근 호출'],
    ['编排设置', '編排設定', 'Orchestrator Settings', '編成設定', '오케스트레이터 설정'],
    ['完整记录', '完整記錄', 'Full History', '全履歴', '전체 기록'],
    ['切回单模型模式', '切回單模型模式', 'Switch to single model', '単一モデルに戻す', '단일 모델로 전환'],
    ['退出外部模型编排', '退出外部模型編排', 'Exit External Orchestrator', '外部モデル編成を終了', '외부 모델 오케스트레이터 종료'],
    ['新建子 Agent', '新建子 Agent', 'New Subagent', '新規サブエージェント', '새 서브에이전트'],
    ['启用', '啟用', 'Enabled', '有効', '활성화'],
    ['(离线)', '(離線)', '(Offline)', '(オフライン)', '(오프라인)'],
    ['(未安装)', '(未安裝)', '(Not Installed)', '(未インストール)', '(미설치)'],
    ['暂无外部执行器消耗记录', '暫無外部執行器消耗記錄', 'No external model usage recorded yet', '外部モデルの使用記録はまだありません', '외부 모델 사용 기록이 아직 없습니다'],

    // === 69-node-scanner ===
    ['超时', '逾時', 'Timeout', 'タイムアウト', '시간 초과'],
    ['美区原生', '美區原生', 'US Native', '米国ネイティブ', '미국 네이티브'],
    ['可用', '可用', 'Available', '利用可能', '사용 가능'],
    ['高倍率', '高倍率', 'High Cost', '高倍率', '고배율'],
    ['疑似送中', '疑似受限', 'Region Restricted', '地域制限の疑い', '지역 제한 의심'],
    ['立即秒测', '立即秒測', 'Check Now', '今すぐ診断', '지금 진단'],
    ['检测中…', '檢測中…', 'Checking…', '診断中…', '진단 중…'],
    ['重测出口', '重測出口', 'Recheck Exit', '再診断', '다시 진단'],
    ['扫描节点', '掃描節點', 'Scan Nodes', 'ノードをスキャン', '노드 스캔'],
    ['仅测美区', '僅測美區', 'US Only', '米国のみ', '미국만'],
    ['订阅节点', '訂閱節點', 'Subscription Nodes', '購読ノード', '구독 노드'],
    ['+ 订阅', '+ 訂閱', '+ Subscription', '+ 購読追加', '+ 구독 추가'],
    ['移除订阅', '移除訂閱', 'Remove Sub', '購読を削除', '구독 삭제'],
    ['送中', '受限', 'Restricted', '制限', '제한됨'],
    ['节点', '節點', 'Node', 'ノード', '노드'],
    ['国码', '國碼', 'Region', '地域', '지역'],
    ['延迟', '延遲', 'Latency', '遅延', '지연'],
    ['检测送中 / 找可用节点', '檢測地區 / 找可用節點', 'Check Region / Find Node', '地域診断・ノード検索', '지역 진단 / 노드 찾기'],
    ['检测节点', '檢測節點', 'Check Nodes', 'ノード診断', '노드 진단'],

    // === 62-account-switcher & 85-quota-resume ===
    ['🌐 打开验证页', '🌐 開啟驗證頁', '🌐 Open Auth Page', '🌐 認証ページを開く', '🌐 인증 페이지 열기'],
    ['📋 复制链接', '📋 複製連結', '📋 Copy Link', '📋 リンクをコピー', '📋 링크 복사'],
    ['粘贴授权码', '貼上授權碼', 'Paste auth code', '認証コードを貼り付け', '인증 코드 붙여넣기'],
    ['提交', '提交', 'Submit', '送信', '제출'],
    ['账号套餐额度', '帳號方案額度', 'Account Quota', 'アカウント枠', '계정 할당량'],
    ['API 密钥计费', 'API 金鑰計費', 'API Key Billing', 'API キー従量課金', 'API 키 과금'],
    ['计费模式', '計費模式', 'Billing Mode', '課金モード', '과금 모드'],
    ['已暂存密钥', '已暫存金鑰', 'Key Stashed', 'キー一時保存済み', '키 임시 보관됨'],
    ['切回账号额度', '切回帳號額度', 'Use Account Quota', 'アカウント枠に切替', '계정 할당량으로 전환'],
    ['恢复 API 密钥', '恢復 API 金鑰', 'Restore API Key', 'API キーを復元', 'API 키 복원'],
    ['⇄ 切换账号', '⇄ 切換帳號', '⇄ Switch Account', '⇄ アカウント切替', '⇄ 계정 전환'],
    ['▶ 继续执行', '▶ 繼續執行', '▶ Resume', '▶ 再開', '▶ 계속 실행'],
    ['↻ 继续执行', '↻ 繼續執行', '↻ Resume', '↻ 再開', '↻ 계속 실행'],
    ['取消自动', '取消自動', 'Cancel Auto', '自動をキャンセル', '자동 취소'],
    ['切号后自动继续', '切號後自動繼續', 'Auto-resume after switch', '切替後に自動再開', '전환 후 자동 재개'],
    ['已开启切号自动继续', '已開啟切號自動繼續', 'Auto-resume enabled', '自動再開オン', '자동 재개 켜짐'],
    ['恢复中…', '恢復中…', 'Resuming…', '再開中…', '재개 중…'],
    ['关闭提示', '關閉提示', 'Dismiss', '閉じる', '닫기'],

    // === 64-file-preview, 68-conversation-fork, 80-folder-drop ===
    ['预览', '預覽', 'Preview', 'プレビュー', '미리보기'],
    ['源码', '原始碼', 'Source', 'ソース', '소스'],
    ['正在渲染预览…', '正在算繪預覽…', 'Rendering preview…', 'プレビューを生成中…', '미리보기 렌더링 중…'],
    ['仍然渲染', '仍然算繪', 'Render Anyway', 'このまま表示', '그래도 렌더링'],
    ['浏览器打开', '瀏覽器開啟', 'Open in Browser', 'ブラウザで開く', '브라우저에서 열기'],
    ['切换到源码', '切換到原始碼', 'Switch to Source', 'ソースへ切替', '소스로 전환'],
    ['桌面视口', '桌面視窗', 'Desktop Viewport', 'デスクトップ表示', '데스크톱 뷰포트'],
    ['手机视口 (390px)', '手機視窗 (390px)', 'Mobile Viewport (390px)', 'モバイル表示 (390px)', '모바일 뷰포트 (390px)'],
    ['缩小', '縮小', 'Zoom Out', '縮小', '축소'],
    ['重置缩放', '重設縮放', 'Reset Zoom', 'ズームをリセット', '확대/축소 초기화'],
    ['放大', '放大', 'Zoom In', '拡大', '확대'],
    ['Fork 对话', 'Fork 對話', 'Fork Thread', '会話をフォーク', '대화 Fork'],
    ['分叉此对话', '分叉此對話', 'Fork this thread', 'この会話をフォーク', '이 대화 분기'],
    ['从当前回答开分支', '從目前回答開分支', 'Fork from this reply', 'この応答から分岐', '이 응답에서 분기'],
    ['从此历史回答开分支', '從此歷史回答開分支', 'Fork from this message', 'この履歴から分岐', '이 기록에서 분기'],
    ['在当前目录开分支', '在目前目錄開分支', 'Fork in current workspace', '現在のフォルダで分岐', '현재 폴더에서 분기'],
    ['在新建 Git Worktree 中开分支', '在新建 Git Worktree 中開分支', 'Fork in new Git Worktree', '新規 Git Worktree で分岐', '새 Git Worktree에서 분기'],
    ['左右双栏对比', '左右雙欄對比', 'Side-by-side Compare', '左右並べて比較', '좌우 비교'],
    ['主线对话', '主線對話', 'Main Thread', 'メイン会話', '메인 대화'],
    ['派生自', '派生自', 'Forked from', '分岐元', '분기 출처'],
    ['改名', '改名', 'Rename', '名前変更', '이름 변경'],
    ['对比', '對比', 'Compare', '比較', '비교'],
    ['当前分支', '目前分支', 'Current Branch', '現在のブランチ', '현재 브랜치'],
    ['刚刚', '剛剛', 'Just now', 'たった今', '방금'],
    ['未命名对话', '未命名對話', 'Untitled Thread', '無題の会話', '제목 없는 대화'],
    ['松开即可创建 / 打开项目', '放開即可建立 / 開啟專案', 'Drop to create or open project', 'ドロップしてプロジェクトを開く', '놓아서 프로젝트 열기 / 생성'],
    ['将文件夹直接变为 Antigravity 项目并切换至此目录', '將資料夾直接變為 Antigravity 專案並切換至此目錄', 'Open this folder directly as an Antigravity project', 'このフォルダを Antigravity プロジェクトとして開きます', '이 폴더를 Antigravity 프로젝트로 바로 엽니다'],

    // === 57-asset-library, 58-skilldex, 59-worktree-cleaner ===
    ['UI 资产库', 'UI 資產庫', 'UI Asset Library', 'UI アセットライブラリ', 'UI 에셋 라이브러리'],
    ['跨项目资产库', '跨專案資產庫', 'Global Asset Library', '共有アセットライブラリ', '공유 에셋 라이브러리'],
    ['全局', '全域', 'Global', 'グローバル', '전체'],
    ['项目范围', '專案範圍', 'Project Scope', 'プロジェクト範囲', '프로젝트 범위'],
    ['资产类型', '資產類型', 'Asset Type', 'アセット種別', '에셋 유형'],
    ['跨项目共用', '跨專案共用', 'Shared Globally', '全プロジェクト共有', '전체 프로젝트 공유'],
    ['移到回收站', '移到回收站', 'Move to Trash', 'ゴミ箱へ移動', '휴지통으로 이동'],
    ['加入当前对话', '加入目前對話', 'Attach to Chat', '現在の会話に追加', '현재 대화에 첨부'],
    ['插入当前对话', '插入目前對話', 'Insert into Chat', '現在の会話に挿入', '현재 대화에 삽입'],
    ['放大预览', '放大預覽', 'Zoom Preview', '拡大プレビュー', '확대 미리보기'],
    ['复制源码', '複製原始碼', 'Copy Source', 'ソースをコピー', '소스 복사'],
    ['全选当前页', '全選目前頁', 'Select Page', 'ページを全選択', '현재 페이지 전체 선택'],
    ['取消全选', '取消全選', 'Deselect All', '選択解除', '선택 해제'],
    ['搜索名称、标签、项目…', '搜尋名稱、標籤、專案…', 'Search name, tags, project…', '名前・タグ・プロジェクトを検索…', '이름, 태그, 프로젝트 검색…'],
    ['搜索技能、用途或插件…', '搜尋技能、用途或外掛…', 'Search skills, uses, or plugins…', 'スキル・用途・プラグインを検索…', '스킬, 용도 또는 플러그인 검색…'],
    ['当前生效 (AGY)', '目前生效 (AGY)', 'Active (AGY)', '有効 (AGY)', '활성 (AGY)'],
    ['全部端 (含 Codex/Claude)', '全部端 (含 Codex/Claude)', 'All Agents (incl. Codex/Claude)', 'すべて (Codex/Claude 含む)', '전체 (Codex/Claude 포함)'],
    ['安全移入收纳箱', '安全移入收納箱', 'Archive Safely', 'アーカイブへ移動', '안전하게 보관함으로 이동'],
    ['重新扫描', '重新掃描', 'Rescan', '再スキャン', '다시 스캔'],
    ['Worktree Cleaner 清理工作台', 'Worktree Cleaner 清理工作台', 'Worktree Cleaner', 'Worktree クリーナー', 'Worktree 클리너'],
    ['已发现', '已發現', 'Found', '検出数', '발견됨'],
    ['总占盘', '總佔碟', 'Total Size', '合計サイズ', '총 용량'],
    ['可瘦身缓存', '可瘦身快取', 'Reclaimable Cache', '削減可能キャッシュ', '정리 가능한 캐시'],
    ['全部来源', '全部來源', 'All Sources', 'すべてのソース', '전체 소스'],
    ['可安全清理', '可安全清理', 'Safe to Clean', '安全に削除可能', '안전하게 정리 가능'],
    ['有未提交修改', '有未提交修改', 'Uncommitted Changes', '未コミットの変更', '커밋되지 않은 변경'],
    ['未推送提交', '未推送提交', 'Unpushed Commits', '未プッシュのコミット', '푸시되지 않은 커밋'],
    ['幽灵记录', '幽靈記錄', 'Stale Entry', 'ゴースト記録', '유령 항목'],
    ['需人工核验', '需人工核驗', 'Needs Review', '要確認', '수동 확인 필요'],
    ['一键瘦身缓存', '一鍵瘦身快取', 'Slim Caches', 'キャッシュを削減', '캐시 일괄 정리'],
    ['备份到主仓库', '備份到主倉庫', 'Backup to Main Repo', 'メインリポへ退避', '메인 저장소로 백업'],
    ['安全移入废纸篓', '安全移入廢紙簍', 'Move to Trash', 'ゴミ箱へ移動', '휴지통으로 이동'],
    ['移除幽灵记录', '移除幽靈記錄', 'Prune Stale Entry', 'ゴースト記録を削除', '유령 항목 제거'],
    ['Finder 打开', 'Finder 開啟', 'Reveal in Finder', 'Finder で表示', 'Finder에서 열기']
  ];

  const ISDOU_UI_DICT = new Map();
  for (let i = 0; i < ISDOU_UI_MESSAGES.length; i++) {
    ISDOU_UI_DICT.set(ISDOU_UI_MESSAGES[i][0], ISDOU_UI_MESSAGES[i]);
  }

  // Pattern-based translations for dynamic interpolated UI strings
  const ISDOU_UI_PATTERNS = [
    {
      re: /^(\d+)\s*分钟后重置$/,
      fn: (m, loc) =>
        loc === 'zh-TW' ? `${m[1]} 分鐘後重設` :
        loc === 'ja' ? `${m[1]}分後にリセット` :
        loc === 'ko' ? `${m[1]}분 후 초기화` :
        `Resets in ${m[1]}m`
    },
    {
      re: /^(\d+)\s*小时\s*(\d+)\s*分后重置$/,
      fn: (m, loc) =>
        loc === 'zh-TW' ? `${m[1]} 小時 ${m[2]} 分後重設` :
        loc === 'ja' ? `${m[1]}時間${m[2]}分後にリセット` :
        loc === 'ko' ? `${m[1]}시간 ${m[2]}분 후 초기화` :
        `Resets in ${m[1]}h ${m[2]}m`
    },
    {
      re: /^其余\s*(\d+)\s*个账号$/,
      fn: (m, loc) =>
        loc === 'zh-TW' ? `其餘 ${m[1]} 個帳號` :
        loc === 'ja' ? `他の ${m[1]} アカウント` :
        loc === 'ko' ? `기타 계정 ${m[1]}개` :
        `${m[1]} more account${m[1] === '1' ? '' : 's'}`
    },
    {
      re: /^上次剩余\s*(\d+%)$/,
      fn: (m, loc) =>
        loc === 'zh-TW' ? `上次剩餘 ${m[1]}` :
        loc === 'ja' ? `前回残り ${m[1]}` :
        loc === 'ko' ? `이전 잔여 ${m[1]}` :
        `Last ${m[1]} left`
    },
    {
      re: /^切换到\s+(.+)$/,
      fn: (m, loc) =>
        loc === 'zh-TW' ? `切換到 ${m[1]}` :
        loc === 'ja' ? `${m[1]} に切り替え` :
        loc === 'ko' ? `${m[1]}(으)로 전환` :
        `Switch to ${m[1]}`
    },
    {
      re: /^检查主题更新\s*\(([^)]+)\)$/,
      fn: (m, loc) =>
        loc === 'zh-TW' ? `檢查主題更新 (${m[1]})` :
        loc === 'ja' ? `テーマ更新を確認 (${m[1]})` :
        loc === 'ko' ? `테마 업데이트 확인 (${m[1]})` :
        `Check Theme Updates (${m[1]})`
    },
    {
      re: /^升级主题至\s*(.+)$/,
      fn: (m, loc) =>
        loc === 'zh-TW' ? `升級主題至 ${m[1]}` :
        loc === 'ja' ? `${m[1]} へアップグレード` :
        loc === 'ko' ? `${m[1]}(으)로 업그레이드` :
        `Upgrade Theme to ${m[1]}`
    },
    {
      re: /^当前已是最新版\s*(.+)$/,
      fn: (m, loc) =>
        loc === 'zh-TW' ? `目前已是最新版 ${m[1]}` :
        loc === 'ja' ? `最新バージョンです (${m[1]})` :
        loc === 'ko' ? `이미 최신 버전입니다 (${m[1]})` :
        `Up to date (${m[1]})`
    },
    {
      re: /^子分支\s*\((\d+)\)$/,
      fn: (m, loc) =>
        loc === 'zh-TW' ? `子分支 (${m[1]})` :
        loc === 'ja' ? `子ブランチ (${m[1]})` :
        loc === 'ko' ? `하위 분기 (${m[1]})` :
        `Child Branches (${m[1]})`
    },
    {
      re: /^兄弟分支\s*\((\d+)\)$/,
      fn: (m, loc) =>
        loc === 'zh-TW' ? `兄弟分支 (${m[1]})` :
        loc === 'ja' ? `兄弟ブランチ (${m[1]})` :
        loc === 'ko' ? `형제 분기 (${m[1]})` :
        `Sibling Branches (${m[1]})`
    },
    {
      re: /^分支树\s*·\s*已分出\s*(\d+)\s*条分支$/,
      fn: (m, loc) =>
        loc === 'zh-TW' ? `分支樹 · 已分出 ${m[1]} 條分支` :
        loc === 'ja' ? `ブランチツリー · ${m[1]} 件の分岐` :
        loc === 'ko' ? `분기 트리 · ${m[1]}개 분기` :
        `Branch Tree · ${m[1]} fork${m[1] === '1' ? '' : 's'}`
    },
    {
      re: /^缓存\s+(.+)$/,
      fn: (m, loc) =>
        loc === 'zh-TW' ? `快取 ${m[1]}` :
        loc === 'ja' ? `キャッシュ ${m[1]}` :
        loc === 'ko' ? `캐시 ${m[1]}` :
        `Cache ${m[1]}`
    }
  ];

  function isdouTranslateString(raw, fallbackEn, forceLocale) {
    if (typeof raw !== 'string' || !raw) return raw || '';
    const loc = forceLocale || getIsdouLocale();
    if (loc === 'zh-CN') return raw;
    const trimmed = raw.trim();
    if (!trimmed) return raw;

    const lead = raw.slice(0, raw.indexOf(trimmed));
    const trail = raw.slice(raw.indexOf(trimmed) + trimmed.length);
    const idx = ISDOU_LOCALE_INDEX[loc] ?? 2;

    const entry = ISDOU_UI_DICT.get(trimmed);
    if (entry && entry[idx]) {
      return lead + entry[idx] + trail;
    }

    for (let i = 0; i < ISDOU_UI_PATTERNS.length; i++) {
      const p = ISDOU_UI_PATTERNS[i];
      const m = trimmed.match(p.re);
      if (m) {
        return lead + p.fn(m, loc) + trail;
      }
    }

    if (typeof fallbackEn === 'string' && fallbackEn) {
      return fallbackEn;
    }
    return raw;
  }

  function isdouT(zh, enFallback) {
    return isdouTranslateString(zh, enFallback);
  }

  // Upgrade global isdouText helper from 2-locale to 5-locale
  isdouText = function isdouTextMulti(zh, en) {
    return isdouTranslateString(zh, en);
  };

  // Strict allowlist of OUR OWN theme UI containers (never touches Antigravity native UI or user content)
  const ISDOU_OWN_UI_SELECTOR = [
    '#isdou-settings-pane',
    '#isdou-settings-nav-wrap',
    '#isdou-modmgr-modal',
    '#isdou-modmgr-fallback-btn',
    '#isdou-usage-popover',
    '.isdou-usage-controls',
    '#isdou-t3-icon-rail',
    '#isdou-t3-rail-more-pop',
    '#isdou-t3-sidebar-header',
    '#isdou-t3-feed-panel',
    '#isdou-t3-sidebar-footer',
    '#isdou-companion-menu',
    '#isdou-companion-layer',
    '#isdou-approval-bar',
    '#isdou-subagents-modal',
    '#isdou-subagents-picker',
    '#isdou-subagents-mention',
    '#isdou-orch-composer-pill',
    '#isdou-orch-usage-pop',
    '#isdou-orchestrator-model-row',
    '#isdou-nodescan-modal',
    '#isdou-nodescan-bar',
    '#isdou-assetlib-sidebar-row',
    '#isdou-assetlib-modal',
    '#isdou-skilldex-modal',
    '#isdou-wtc-modal',
    '#isdou-as-modal',
    '#isdou-fp-overlay',
    '#isdou-fork-popover',
    '#isdou-branch-bar',
    '#isdou-branch-menu',
    '#isdou-hidden-projects-btn',
    '#isdou-hidden-projects-popover',
    '#isdou-drop-overlay',
    '#isdou-drop-toast',
    '#isdou-resume-bar',
    '#isdou-auth-banner-actions',
    '.ag-turn-metrics',
    '#ag-turn-metrics-tooltip',
    '[data-testid^="isdou-"]'
  ].join(', ');

  const ISDOU_ORIG_TEXT_MAP = window.__isdou_ui_orig_text || (window.__isdou_ui_orig_text = new WeakMap());
  const ISDOU_ORIG_ATTR_MAP = window.__isdou_ui_orig_attr || (window.__isdou_ui_orig_attr = new WeakMap());
  const ISDOU_LOCALIZED_ATTRS = ['title', 'placeholder', 'aria-label'];

  function localizeIsdouElement(rootEl, loc) {
    if (!rootEl || rootEl.nodeType !== 1) return;
    const locale = loc || getIsdouLocale();

    const localizeAttrs = (el) => {
      let rec = ISDOU_ORIG_ATTR_MAP.get(el);
      for (let i = 0; i < ISDOU_LOCALIZED_ATTRS.length; i++) {
        const attr = ISDOU_LOCALIZED_ATTRS[i];
        const cur = el.getAttribute(attr);
        if (cur === null) continue;
        if (!rec) {
          rec = {};
          ISDOU_ORIG_ATTR_MAP.set(el, rec);
        }
        let entry = rec[attr];
        if (!entry || (cur !== entry.last && cur !== entry.orig)) {
          entry = { orig: cur, last: cur };
          rec[attr] = entry;
        }
        const next = locale === 'zh-CN' ? entry.orig : isdouTranslateString(entry.orig, null, locale);
        if (next !== cur) {
          el.setAttribute(attr, next);
        }
        entry.last = next;
      }
    };

    localizeAttrs(rootEl);
    const descendants = rootEl.querySelectorAll ? rootEl.querySelectorAll('*') : [];
    for (let i = 0; i < descendants.length; i++) {
      localizeAttrs(descendants[i]);
    }

    if (typeof document.createTreeWalker !== 'function') return;
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const tn = walker.currentNode;
      const parentTag = tn.parentElement?.tagName;
      if (parentTag === 'STYLE' || parentTag === 'SCRIPT' || parentTag === 'CODE' || parentTag === 'PRE') continue;
      const cur = tn.nodeValue || '';
      if (!cur.trim()) continue;
      let rec = ISDOU_ORIG_TEXT_MAP.get(tn);
      if (!rec || (cur !== rec.last && cur !== rec.orig)) {
        rec = { orig: cur, last: cur };
        ISDOU_ORIG_TEXT_MAP.set(tn, rec);
      }
      const next = locale === 'zh-CN' ? rec.orig : isdouTranslateString(rec.orig, null, locale);
      if (next !== cur) {
        tn.nodeValue = next;
      }
      rec.last = next;
    }
  }

  function localizeIsdouOwnDom(forceLocale) {
    if (!document.body || typeof document.querySelectorAll !== 'function') return;
    const loc = forceLocale || getIsdouLocale();
    const roots = document.querySelectorAll(ISDOU_OWN_UI_SELECTOR);
    for (let i = 0; i < roots.length; i++) {
      localizeIsdouElement(roots[i], loc);
    }
  }

  window.__isdouI18n = {
    getLocale: getIsdouLocale,
    t: isdouT,
    translate: isdouTranslateString,
    localizeDom: localizeIsdouOwnDom,
    supportedLocales: ['zh-CN', 'zh-TW', 'en', 'ja', 'ko']
  };

  if (!IS_SWARM_PLUGIN_FRAME && ENABLED) {
    (function initIsdouUiLocaleSync() {
      let lastLocale = getIsdouLocale();
      let locTimer = null;

      function scheduleLocalize(delay = 40) {
        if (locTimer) return;
        locTimer = setTimeout(() => {
          locTimer = null;
          localizeIsdouOwnDom();
        }, delay);
      }

      function checkLocaleChange() {
        const next = getIsdouLocale();
        if (next === lastLocale) return;
        lastLocale = next;
        try {
          window.dispatchEvent(new CustomEvent('isdou:locale-changed', { detail: { locale: next } }));
        } catch {}
        localizeIsdouOwnDom(next);
        setTimeout(() => localizeIsdouOwnDom(next), 120);
      }

      const htmlObs =
        typeof MutationObserver !== 'undefined' && document.documentElement
          ? new MutationObserver(checkLocaleChange)
          : null;
      if (htmlObs) {
        htmlObs.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
      }

      const bodyObs =
        typeof MutationObserver !== 'undefined' && document.body
          ? new MutationObserver((mutations) => {
              if (getIsdouLocale() === 'zh-CN') return;
              for (let i = 0; i < mutations.length; i++) {
                const m = mutations[i];
                const t = m.target;
                if (t && t.nodeType === 1 && (t.matches?.(ISDOU_OWN_UI_SELECTOR) || t.closest?.(ISDOU_OWN_UI_SELECTOR))) {
                  scheduleLocalize(30);
                  return;
                }
                if (m.addedNodes && m.addedNodes.length > 0) {
                  for (let j = 0; j < m.addedNodes.length; j++) {
                    const n = m.addedNodes[j];
                    if (n && n.nodeType === 1 && (n.matches?.(ISDOU_OWN_UI_SELECTOR) || n.querySelector?.(ISDOU_OWN_UI_SELECTOR))) {
                      scheduleLocalize(30);
                      return;
                    }
                  }
                }
              }
            })
          : null;
      if (bodyObs) {
        bodyObs.observe(document.body, { childList: true, subtree: true });
      }

      scheduleLocalize(120);

      window.__ag_cleanup_fns.push(() => {
        if (locTimer) clearTimeout(locTimer);
        if (htmlObs) htmlObs.disconnect();
        if (bodyObs) bodyObs.disconnect();
      });
    })();
  }
