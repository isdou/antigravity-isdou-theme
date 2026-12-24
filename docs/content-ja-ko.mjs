/**
 * docs/content-ja-ko.mjs — Native Japanese (ja) & Korean (ko) SEO + GEO landing pages
 *
 * Covers:
 * - Dedicated localized homepages (/ja/ and /ko/)
 * - Feature directories (/ja/features/ and /ko/features/)
 * - Top 5 highest-intent feature pages in Japanese and Korean:
 *   1. features/model-subagents (External Model Orchestrator & @Subagent)
 *   2. features/quota-hud (5h + weekly quota HUD & resume)
 *   3. features/conversation-fork (Conversation Fork & Git worktree comparison)
 *   4. features/skilldex (SkillDex catalog & Always-On Rules token audit)
 *   5. features/ui-asset-library (Project UI Asset Library & @@ mentions)
 */

export const jaKoHome = {
  ja: {
    langTag: 'ja',
    title: 'Google Antigravity ワークフロー拡張｜外部モデル Orchestrator・クォータ可視化・会話フォーク',
    description: 'Google Antigravity 向けオープンソース拡張スイート。外部モデル Orchestrator（Claude Code / Codex / Ollama / Magpie）、@Subagent 委任、5時間＋週間クォータ HUD、会話フォーク、バックグラウンド承認バーをバイナリ改変なしで追加。',
    eyebrow: 'Google Antigravity オープンソース拡張スイート',
    headline: '複数プロジェクトとマルチモデル開発を、Antigravity の中で完結させる。',
    answer: 'antigravity-isdou-theme は、Google Antigravity の公式バイナリを一切改変せず、ローカル CDP 経由で外部モデル Orchestrator、@Subagent 連携、5時間／週間クォータ HUD、バックグラウンド承認バー、会話フォーク、SkillDex、UI アセットライブラリを追加する MIT ライセンスのワークフロー拡張です。',
    ctaInstall: '1コマンドで導入',
    ctaFeatures: '主要機能を見る',
    highlightsTitle: 'Antigravity 開発者のための 5 つのコアワークフロー',
    boundariesTitle: 'できること・やらないこと（透明な設計境界）',
    boundaries: [
      ['公式バイナリ改変ゼロ・いつでも復元可能', 'ローカル CDP とネイティブ設定統合のみを使用し、署名済みバイナリは変更しません。uninstall コマンド 1 回で元の状態に戻せます。'],
      ['クォータの不正増加や制限回避は行いません', 'クライアントが取得できる 5 時間・週間クォータと復旧導線を可視化するだけで、プロバイダー制限を回避しません。'],
      ['OS 言語を尊重（強制言語切替なし）', 'v1.1.0 以降はシステムの言語設定を自動で尊重します。日本語 UI をそのまま維持しつつ、全モジュールを個別にオン／オフできます。']
    ],
    faqs: [
      ['antigravity-isdou-theme は Google 公式ツールですか？', 'いいえ。isdou（Chaselyn）が MIT ライセンスで開発している独立オープンソースプロジェクトです。実行エンジンや権限確認は引き続き Antigravity 本体が担います。'],
      ['Claude Code や Codex、Ollama を Antigravity 内で使えますか？', 'はい。External Model Orchestrator または @Subagent 経由で、ローカルの Magpie / Ollama / OpenAI 互換 API や公式 Codex / Claude Code / Gemini CLI を接続できます。外部モデルのトークン消費は本体クォータと分けて表示されます。'],
      ['導入すると Antigravity が中国語に変わってしまいませんか？', '変わりません。v1.1.0 から OS の言語設定を自動で尊重する仕様になっており、日本語環境・英語環境そのままの言語で利用できます。'],
      ['不要な機能だけをオフにしたり、完全にアンインストールできますか？', 'はい。設定画面から 24 モジュールを個別にリアルタイム切替でき、個人設定やプロジェクトデータを残したまま 1 コマンドで完全に元へ戻せます。']
    ]
  },
  ko: {
    langTag: 'ko',
    title: 'Google Antigravity 워크플로우 확장｜외부 모델 Orchestrator·쿼터 HUD·대화 포크',
    description: 'Google Antigravity용 오픈소스 파워유저 확장 스위트. 외부 모델 Orchestrator(Claude Code / Codex / Ollama / Magpie), @Subagent 호출, 5시간·주간 쿼터 HUD, 백그라운드 승인 바, 대화 포크를 바이너리 패치 없이 제공합니다.',
    eyebrow: 'Google Antigravity 오픈소스 워크플로우 스위트',
    headline: '멀티 프로젝트와 외부 모델 협업을 Antigravity 안에서 끝내세요.',
    answer: 'antigravity-isdou-theme은 Google Antigravity 공식 바이너리를 수정하지 않고 로컬 CDP를 통해 외부 모델 Orchestrator, @Subagent 라우팅, 5시간·주간 쿼터 HUD, 백그라운드 인라인 승인 바, 대화 포크, SkillDex, UI 에셋 라이브러리를 추가하는 MIT 라이선스 오픈소스 도구입니다.',
    ctaInstall: '한 줄 설치',
    ctaFeatures: '핵심 기능 보기',
    highlightsTitle: 'Antigravity 개발자를 위한 5가지 핵심 워크플로우',
    boundariesTitle: '할 수 있는 것과 하지 않는 것 (명확한 경계)',
    boundaries: [
      ['바이너리 패치 제로 · 1커맨드 원복', '로컬 CDP와 네이티브 설정 연동만 사용하며 서명된 앱 바이너리를 건드리지 않습니다. uninstall 명령 하나로 언제든 원래 상태로 복구할 수 있습니다.'],
      ['쿼터 우회나 임의 증량은 하지 않습니다', '클라이언트에서 확인 가능한 5시간/주간 쿼터와 복구 흐름만 시각화하며, 제공사의 한도나 정책을 우회하지 않습니다.'],
      ['OS 언어를 자동 존중 (강제 언어 변경 없음)', 'v1.1.0부터 시스템 언어를 자동으로 따릅니다. 한국어/영어 환경 그대로 사용할 수 있으며 24개 모듈을 개별적으로 켜고 끌 수 있습니다.']
    ],
    faqs: [
      ['antigravity-isdou-theme은 Google 공식 제품인가요?', '아니요. isdou(Chaselyn)가 MIT 라이선스로 운영하는 독립 오픈소스 프로젝트입니다. 대화 실행과 권한 승인 주체는 여전히 Antigravity 본체입니다.'],
      ['Antigravity 안에서 Claude Code, Codex, Ollama를 함께 쓸 수 있나요?', '네. External Model Orchestrator 또는 @Subagent 기능으로 로컬 Magpie / Ollama / OpenAI 호환 API와 공식 Codex / Claude Code / Gemini CLI를 연결할 수 있으며, 외부 모델 토큰 사용량은 메인 쿼터와 분리해 표시합니다.'],
      ['설치하면 UI가 중국어로 바뀌지 않나요?', '바뀌지 않습니다. v1.1.0부터 OS 및 Antigravity 언어 설정을 그대로 존중하므로 한국어·영어 환경에서 자연스럽게 사용할 수 있습니다.'],
      ['원하는 모듈만 켜거나 깔끔하게 제거할 수 있나요?', '네. 네이티브 설정에서 24개 모듈을 실시간 토글할 수 있으며, 개인 설정과 프로젝트 데이터를 유지한 채 한 줄 명령으로 원복할 수 있습니다.']
    ]
  }
};

export const jaKoDirectory = {
  ja: {
    title: 'Google Antigravity 拡張機能一覧｜外部モデル・クォータ・会話フォーク・SkillDex',
    headline: '日々の開発ボトルネックを解消する、実戦向けワークフロー機能。',
    description: 'Google Antigravity 向けオープンソース拡張の主要機能ガイド：外部モデル Orchestrator、クォータ HUD、会話フォーク、SkillDex、UI アセットライブラリ。'
  },
  ko: {
    title: 'Google Antigravity 확장 기능 목록｜외부 모델·쿼터·대화 포크·SkillDex',
    headline: '실제 프로젝트 작업의 병목을 줄이는 핵심 워크플로우 기능.',
    description: 'Google Antigravity 오픈소스 확장 기능 가이드: 외부 모델 Orchestrator, 쿼터 HUD, 대화 포크, SkillDex, UI 에셋 라이브러리.'
  }
};

export const jaKoFeaturePages = {
  'features/model-subagents': {
    ja: {
      title: 'Google Antigravity で外部モデル Orchestrator と Claude Code / Codex を連携する方法',
      description: 'Google Antigravity のモデルメニューから外部モデル Orchestrator をワンクリック切替。Magpie・Ollama・OpenAI 互換 API や公式 Codex / Claude Code / Gemini CLI を @Subagent として呼び出し、外部トークン消費を別集計。',
      eyebrow: 'External Model Orchestrator & @Subagent',
      headline: 'Antigravity を離れずに、外部モデルを指揮・セカンドオピニオンに使う。',
      answer: 'antigravity-isdou-theme は Google Antigravity に「External Model Orchestrator」と「@Subagent Studio」を追加します。現在のメインモデルが設計・統合を担い、Magpie・Ollama・OpenAI 互換 API やローカルの公式 Codex / Claude Code / Gemini CLI を実行モデル・レビューモデルとして連携可能。モデルメニューからワンクリックでオン／オフでき、外部モデルのトークン消費も本体クォータと明確に分離表示されます。',
      problem: '別タブや別ターミナルで他の LLM に聞き直すと、プロジェクト文脈のコピペが手間になり、変更の検証も分断されます。Antigravity 内部で外部モデルを編排・@呼び出しできれば、メインモデルのクォータを節約しながら複数モデルの視点を安全に取り込めます。',
      imageAlt: 'Google Antigravity 向け外部モデル Orchestrator と Subagent 設定画面',
      steps: [
        ['実行モデル／レビューモデルを設定', 'macOS は ⌥⇧S（Windows/Linux は Alt+Shift+S）またはモデルメニュー内の歯車から設定画面を開き、ローカルの Magpie / Ollama モデルや公式 Codex / Claude Code / Gemini CLI を選択します。'],
        ['モデルメニューからワンクリックでモード切替', 'ネイティブの Orchestrator 行のすぐ下にある「External Orchestrator」をクリックするとチェック（✓）が付き即座に有効化。入力欄横に稼働ピルが表示され、× でいつでも単一モデルへ戻せます。'],
        ['チャット内で @名前 を付けて直接委任', '入力欄で @ を入力（またはロボットアイコンをクリック）してカスタムサブエージェントを選択・新規作成し、コードレビューや原因調査、並列セカンドオピニオンを実行できます。'],
        ['外部トークン消費とソースコードを検証', '各呼び出しの入力／出力／キャッシュトークンと tok/s が本体クォータとは別に集計されます。重要な提案は必ずリポジトリのソースとテストで裏付けを取ってから適用してください。']
      ],
      facts: [
        ['オーケストレーション構成', 'メインチャットモデル＋外部 Executor ＆ 任意 Reviewer'],
        ['対応エンジン', 'Magpie / Ollama / OpenAI 互換 API ＋ Codex / Claude / Gemini CLI'],
        ['トークン可視化', '呼び出しごとの入出力トークン・キャッシュ・tok/s を独立表示'],
        ['安全ガードレール', 'antigravity/* ループバック自動遮断・0600 秘密鍵隔離・CLI 標準読み取り専用']
      ],
      faqs: [
        ['External Model Orchestrator のオン／オフはどう切り替えますか？', '入力欄左下のモデルメニューを開き、ネイティブ Orchestrator の直下にある External Orchestrator をクリックするだけで切り替えられます。稼働中はモデル横のピルの × からもワンクリックで解除できます。'],
        ['外部サブエージェントの利用は Antigravity 本体のクォータを消費しますか？', 'いいえ。外部実行モデルの推論はユーザーが設定した外部ゲートウェイや CLI アカウント側で計上され、Antigravity 本体のモデルプールとは分離されます。'],
        ['すべての CLI をインストールしておく必要がありますか？', '不要です。普段使っているローカルゲートウェイや CLI だけを設定できます。'],
        ['API キーは安全に保管されますか？', 'はい。対応環境では 0600 パーミッションのローカルファイルに隔離保存され、フロントエンド UI に平文キーは露出しません。']
      ]
    },
    ko: {
      title: 'Google Antigravity에서 외부 모델 Orchestrator 및 Claude Code / Codex 서브에이전트 연결하기',
      description: 'Google Antigravity 모델 메뉴에서 External Model Orchestrator를 원클릭 토글하고, Magpie·Ollama·OpenAI 호환 API 및 공식 Codex / Claude Code / Gemini CLI를 @Subagent로 호출하며 외부 토큰 사용량을 분리 집계합니다.',
      eyebrow: 'External Model Orchestrator & @Subagent',
      headline: 'Antigravity를 떠나지 않고 외부 모델과 협업·교차 리뷰하세요.',
      answer: 'antigravity-isdou-theme은 Google Antigravity에 External Model Orchestrator와 @Subagent Studio를 추가합니다. 현재 메인 모델이 설계와 통합을 맡고, Magpie·Ollama·OpenAI 호환 API 또는 로컬 공식 Codex / Claude Code / Gemini CLI를 실행기(Executor) 및 선택적 리뷰어(Reviewer)로 연결할 수 있습니다. 모델 메뉴에서 클릭 한 번으로 켜고 끌 수 있으며, 외부 모델 토큰 소모량은 메인 쿼터와 분리해 투명하게 보여줍니다.',
      problem: '다른 LLM에 검토를 맡기려고 별도 창에 코드를 복사해 옮기면 프로젝트 맥락이 끊기고 검증도 번거로워집니다. Antigravity 안에서 직접 외부 모델을 오케스트레이션하고 @호출하면 메인 쿼터를 아끼면서도 독립적인 세컨드 오피니언을 빠르게 얻을 수 있습니다.',
      imageAlt: 'Google Antigravity 외부 모델 Orchestrator 및 Subagent 설정 화면',
      steps: [
        ['실행기(Executor) / 리뷰어 모델 선택', 'macOS ⌥⇧S(Windows/Linux Alt+Shift+S) 또는 모델 메뉴의 톱니바퀴를 열어 로컬 Magpie / Ollama 모델이나 설치된 Codex / Claude Code / Gemini CLI를 선택합니다.'],
        ['모델 메뉴에서 원클릭 모드 전환', '네이티브 Orchestrator 바로 아래의 External Orchestrator 행을 클릭해 활성화(✓)합니다. 입력창 하단 모델 버튼 옆에 상태 배지가 표시되며 × 클릭으로 즉시 단일 모델로 복귀합니다.'],
        ['채팅에서 @이름으로 직접 위임 또는 병렬 리뷰', '입력창에 @를 입력하거나 로봇 아이콘을 눌러 서브에이전트를 선택·생성하고, 코드 리뷰·버그 추적·병렬 비교를 워크스페이스 파일 경계 안에서 실행합니다.'],
        ['외부 토큰 내역 확인 및 코드 검증', '매 호출마다 입력/출력/캐시 토큰과 tok/s가 메인 쿼터와 별도로 집계됩니다. 중요한 제안은 반드시 실제 소스와 테스트로 확인한 뒤 반영하세요.']
      ],
      facts: [
        ['오케스트레이션 구조', '메인 채팅 모델 + 외부 Executor 및 선택적 Reviewer'],
        ['지원 엔진', 'Magpie / Ollama / OpenAI 호환 API + Codex / Claude / Gemini CLI'],
        ['토큰 투명성', '호출별 입력·출력·캐시 토큰 및 tok/s를 메인 쿼터와 분리 집계'],
        ['보안 가드레일', 'antigravity/* 루프백 자동 차단, 0600 로컬 키 격리, CLI 기본 읽기 전용']
      ],
      faqs: [
        ['External Model Orchestrator는 어떻게 켜고 끄나요?', '입력창 왼쪽 아래 모델 드롭다운을 열고 네이티브 Orchestrator 바로 아래의 External Orchestrator를 클릭하면 체크(✓)와 함께 전환됩니다. 활성 배지의 × 버튼으로도 바로 끌 수 있습니다.'],
        ['외부 서브에이전트를 쓰면 Antigravity 메인 쿼터가 줄어드나요?', '외부 모델 추론은 사용자가 연결한 외부 게이트웨이 또는 CLI 계정에서 별도로 과금/집계되며, Antigravity 메인 모델 풀을 소모하지 않습니다.'],
        ['모든 외부 CLI를 다 설치해야 하나요?', '아니요. 실제로 사용하는 게이트웨이나 CLI만 선택해 연결하면 됩니다.'],
        ['API 키나 인증 정보는 어디에 저장되나요?', '지원 OS에서 0600 권한의 로컬 파일에 격리 저장되며, 프런트엔드 UI에는 평문 키가 노출되지 않습니다.']
      ]
    }
  },
  'features/quota-hud': {
    ja: {
      title: 'Google Antigravity クォータ確認 HUD｜5時間・週間残量、アカウント切替、自動再開',
      description: 'Google Antigravity の入力欄で 5時間・週間クォータ残量、リセット時刻、アカウント別スナップショットを一目で確認。制限解除後やアカウント切替後に下書きを保ったまま作業を再開できます。',
      eyebrow: 'クォータ可視化・アカウント切替・再開',
      headline: 'クォータが尽きる前に残量を把握し、中断した作業をスムーズに再開。',
      answer: 'antigravity-isdou-theme は Google Antigravity の入力欄横に 5時間・週間デュアルクォータ HUD を表示します。同一モデルプールの残量、リセット時刻、推論レベル、tok/s、キャッシュヒット率をまとめて確認でき、クォータ回復後やアカウント切替後も下書きと添付を可能な限り保持して作業を再開できます。',
      problem: '別画面に残量パーセンテージがあるだけでは、長いタスクを始める前にどのアカウントを選ぶべきか判断しにくく、中断時に書きかけのプロンプトも失われがちです。',
      imageAlt: 'Google Antigravity の 5時間・週間クォータ HUD と自動再開バー',
      steps: [
        ['入力欄横で 5時間＋週間残量を確認', '別ウィンドウを開かずに、共有モデルプールの残量とリセット予定時刻をリアルタイムに把握できます。'],
        ['推論レベルと生成メトリクスを同時に確認', 'Low / Medium / High / Max の切替や tok/s、コンテキスト使用率を同じバーで操作できます。'],
        ['アカウント切替前に残量スナップショットを比較', '各アカウントの前回記録スナップショットを確認し、勘に頼る切替を減らします。'],
        ['回復バナーから中断タスクを再開', 'クォータ回復やアカウント切替を検知すると再開バナーが表示され、下書きを確認してから続行できます。']
      ],
      facts: [
        ['表示位置', 'Antigravity ネイティブ入力欄の横'],
        ['対象ウィンドウ', '5 時間プール ＋ 週間プール'],
        ['同時表示', '推論レベル・tok/s・コンテキスト使用率・キャッシュ率'],
        ['復旧支援', '下書きと添付を保持した再開バナー（ユーザー確認後に送信）']
      ],
      faqs: [
        ['Antigravity のクォータ上限を増やせますか？', 'いいえ。クライアントが取得可能な残量情報と再開導線を可視化するのみで、クォータの増加や制限回避は行いません。'],
        ['アカウントの残量スナップショットはリアルタイムですか？', '前回記録時のスナップショットです。切替後に最新の状態をご確認ください。']
      ]
    },
    ko: {
      title: 'Google Antigravity 쿼터 확인 HUD｜5시간·주간 잔량, 계정 전환, 작업 자동 재개',
      description: 'Google Antigravity 입력창에서 5시간 및 주간 모델 쿼터 잔량, 리셋 시간, 계정별 스냅샷을 바로 확인하고, 한도 복구 또는 계정 전환 후 초안을 유지한 채 중단된 작업을 이어서 진행하세요.',
      eyebrow: '쿼터 HUD·계정 전환·작업 복구',
      headline: '쿼터가 바닥나기 전에 확인하고, 끊긴 작업은 초안 그대로 이어가세요.',
      answer: 'antigravity-isdou-theme은 Google Antigravity 입력창 옆에 5시간·주간 듀얼 쿼터 HUD를 표시합니다. 동일 모델 풀의 잔량과 리셋 시간, 추론 강도, tok/s, 캐시 적중률을 한눈에 확인할 수 있으며, 쿼터 복구 또는 계정 전환 후에도 초안과 첨부 파일을 최대한 유지한 채 작업을 재개할 수 있습니다.',
      problem: '별도 창에서 남은 비율만 보는 것으로는 긴 작업을 시작하기 전에 어떤 계정을 쓸지 결정하기 어렵고, 한도에 걸렸을 때 작성하던 맥락도 쉽게 끊깁니다.',
      imageAlt: 'Google Antigravity 5시간·주간 쿼터 HUD 및 자동 재개 바',
      steps: [
        ['입력창 옆에서 5시간·주간 잔량 확인', '별도 모니터 창 없이 공유 모델 풀의 잔여 비율과 리셋 시각을 즉시 확인합니다.'],
        ['추론 강도와 실시간 지표 동시 제어', 'Low / Medium / High / Max 토글과 tok/s, 컨텍스트 점유율을 한 줄에서 확인합니다.'],
        ['계정 전환 전 저장된 스냅샷 비교', '각 계정의 마지막 기록 스냅샷을 미리 보고 맹목적인 전환을 줄입니다.'],
        ['복구 배너로 중단된 작업 이어가기', '쿼터 복구 또는 계정 전환 시 나타나는 재개 배너에서 초안과 첨부를 확인한 뒤 전송합니다.']
      ],
      facts: [
        ['표시 위치', '네이티브 입력창 하단 바'],
        ['쿼터 윈도우', '5시간 풀 + 주간 풀'],
        ['함께 표시', '추론 강도, tok/s, 컨텍스트 비율, 캐시 적중률'],
        ['복구 방식', '사용자 확인 기반 인라인 재개 배너']
      ],
      faqs: [
        ['Antigravity 쿼터 한도를 늘려주나요?', '아니요. 클라이언트에서 확인 가능한 잔량과 복구 흐름만 표시하며, 한도를 늘리거나 제공사 제한을 우회하지 않습니다.'],
        ['계정별 쿼터 스냅샷은 실시간인가요?', '마지막으로 기록된 스냅샷이며, 전환 후 실제 상태를 확인하는 것이 좋습니다.']
      ]
    }
  },
  'features/conversation-fork': {
    ja: {
      title: 'Google Antigravity 会話フォーク（Conversation Fork）｜任意のターンから分岐・比較',
      description: 'Google Antigravity の過去の AI 応答から新しい会話を分岐。元の方向性を保持したまま別アプローチを試し、任意で独立 Git Worktree 隔離や並列比較が行えます。',
      eyebrow: 'Conversation Fork & 系統ナビゲーション',
      headline: 'うまくいっている方針を壊さずに、別のアプローチを試す。',
      answer: 'antigravity-isdou-theme は Google Antigravity に会話フォーク機能を追加します。過去の任意の AI 応答から実際の新しい Antigravity 会話を作成でき、元のスレッドを保持したまま別案を検証可能。必要に応じて独立した Git Worktree で実装を分離し、系統バーから分岐同士を比較できます。',
      problem: '新しいチャットを作り直すと文脈が失われ、同じチャットでやり直すと良かった案が上書きされます。フォークなら判断ポイントのターンを起点に安全に枝分かれできます。',
      imageAlt: 'Antigravity の会話フォークと系統比較画面',
      steps: [
        ['分岐したい過去の応答を選ぶ', '会話全体をコピーする代わりに、任意の AI 応答の下にある Fork ボタンをクリックします。'],
        ['作業ディレクトリまたは Git Worktree を選ぶ', '同じディレクトリで続けるか、コード変更を分離するための新しい Git Worktree を作成します。'],
        ['別の設計方針や指示を与える', '元の会話を残したまま、新しいブランチ側で異なる実装アプローチを探索します。'],
        ['系統バーと分割ビューで比較する', '3 世代の系統ナビゲーションから分岐を行き来し、結果を見比べて採用案を決めます。']
      ],
      facts: [
        ['分岐起点', '過去の任意の AI 応答ターン'],
        ['実行実体', '通常の Antigravity 会話（ネイティブ権限を維持）'],
        ['コード分離', '任意で独立 Git Worktree を自動作成'],
        ['比較導線', '上部系統ツリー ＋ 分割比較']
      ],
      faqs: [
        ['Git ブランチと同じ機能ですか？', 'いいえ。会話フォークは AI との対話文脈を分岐する機能です。コード変更も分離したい場合のみオプションで Git Worktree を併用できます。'],
        ['フォークすると元の会話は消えますか？', '消えません。元の会話を保持したまま別案を検証するための機能です。']
      ]
    },
    ko: {
      title: 'Google Antigravity 대화 포크(Conversation Fork)｜이전 응답에서 분기 및 비교',
      description: 'Google Antigravity의 이전 AI 응답에서 새 대화를 분기해 기존 방향을 보존한 채 대안을 탐색하고, 필요 시 독립 Git Worktree로 코드 변경까지 격리 비교하세요.',
      eyebrow: 'Conversation Fork & 계보 탐색',
      headline: '잘 되던 방향을 덮어쓰지 않고 다른 해법을 실험하세요.',
      answer: 'antigravity-isdou-theme은 Google Antigravity에 대화 포크(Conversation Fork) 기능을 추가합니다. 과거의 특정 AI 응답에서 실제 새 Antigravity 대화를 분기해 기존 스레드를 유지한 채 다른 접근을 시도할 수 있으며, 원하면 별도 Git Worktree에서 구현을 격리하고 상단 계보 바에서 나란히 비교할 수 있습니다.',
      problem: '새 채팅을 열면 맥락이 사라지고, 같은 채팅에서 방향을 틀면 잘 진행되던 흐름이 덮어씌워집니다. 대화 포크는 결정 시점의 턴을 기준으로 안전하게 갈래를 나눕니다.',
      imageAlt: 'Antigravity 대화 포크 계보 탐색 및 비교 화면',
      steps: [
        ['분기할 이전 AI 응답 선택', '전체 대화를 복사할 필요 없이 원하는 AI 응답 아래의 Fork 버튼을 클릭합니다.'],
        ['작업 위치 선택', '현재 디렉터리에서 이어가거나, 코드 수정이 섞이지 않도록 새 Git Worktree를 생성합니다.'],
        ['대안 지시 입력', '원본 대화를 그대로 둔 상태에서 새 분기에 다른 설계나 구현 지시를 내립니다.'],
        ['계보 바와 분할 비교로 검증', '상단 3세대 계보 트리에서 분기를 오가며 결과를 비교해 최적안을 선택합니다.']
      ],
      facts: [
        ['분기 기준점', '과거의 모든 AI 응답 턴'],
        ['실행 방식', '네이티브 Antigravity 대화(권한 모델 그대로 유지)'],
        ['코드 격리', '선택적 독립 Git Worktree 생성'],
        ['비교 도구', '상단 계보 내비게이션 + 분할 비교']
      ],
      faqs: [
        ['Git 브랜치와 같은 기능인가요?', '아니요. 대화 포크는 AI 논의 맥락을 분기하는 기능이며, 코드 변경까지 분리하고 싶을 때 Git Worktree를 선택적으로 함께 쓸 수 있습니다.'],
        ['포크하면 기존 대화가 삭제되나요?', '아니요. 원본 대화를 안전하게 보존한 채 새 분기를 만듭니다.']
      ]
    }
  },
  'features/skilldex': {
    ja: {
      title: 'SkillDex for Google Antigravity｜スキル検索と常駐ルール（Always-On Rules）監査',
      description: 'ローカルの Antigravity スキルを実利用頻度順に表示しワンクリック挿入。毎ターンコンテキストを消費する常駐ルールや重複スキルを検出し、復元可能な保管領域へ整理できます。',
      eyebrow: 'SkillDex & コンテキスト監査',
      headline: '増えすぎたスキルと常駐ルールを整理し、無駄なトークン消費を見直す。',
      answer: 'SkillDex（⌘⇧K / Ctrl+Shift+K）はローカルに蓄積したスキルを実際の呼び出し頻度順に並べてワンクリック挿入でき、さらに毎ターン読み込まれる always_on ルールや重複スキル定義を監査して復元可能な領域へ退避できます。',
      problem: 'スキルや常駐ルールが増えるほど、必要なスキルを探すのに時間がかかり、重複ルールが毎ターンのコンテキストを静かに圧迫します。',
      imageAlt: 'SkillDex スキルカタログと常駐ルール監査画面',
      steps: [
        ['⌘⇧K（Ctrl+Shift+K）で SkillDex を開く', 'カテゴリやローカル利用頻度順にスキルを素早く検索できます。'],
        ['ワンクリックでトリガーを挿入', 'スキル名やスラッシュコマンドを暗記せずに呼び出せます。'],
        ['常駐ルールと重複定義を監査', '毎ターン読み込まれるルールや内容が重複したスキルを一覧で確認します。'],
        ['復元可能な保管庫へ整理', 'いきなり完全削除せず、いつでも戻せる形でアーカイブできます。']
      ],
      facts: [
        ['ショートカット', '⌘⇧K / Ctrl+Shift+K'],
        ['並び順', '実際のローカル利用頻度順・カテゴリ別'],
        ['監査対象', 'always_on ルールおよび重複スキル定義'],
        ['安全性', '完全削除ではなく復元可能な保管へ移動']
      ],
      faqs: [
        ['正確な削減トークン数を保証しますか？', 'いいえ。常駐ルールや重複定義を可視化して見直しやすくするツールであり、プロバイダーの正確な課金額を保証するものではありません。']
      ]
    },
    ko: {
      title: 'SkillDex for Google Antigravity｜로컬 스킬 탐색 및 Always-On 규칙 컨텍스트 감사',
      description: '로컬 Antigravity 스킬을 실제 사용 빈도순으로 정렬해 원클릭 삽입하고, 매 턴 컨텍스트를 차지하는 always_on 규칙과 중복 스킬을 찾아 복구 가능한 보관함으로 정리합니다.',
      eyebrow: 'SkillDex & 컨텍스트 감사',
      headline: '쌓여가는 스킬과 상시 규칙을 정리해 컨텍스트 낭비를 줄이세요.',
      answer: 'SkillDex(⌘⇧K / Ctrl+Shift+K)는 로컬에 설치된 수백 개의 스킬을 실제 호출 빈도순으로 정렬해 클릭 한 번으로 삽입하게 해주고, 매 턴 컨텍스트를 점유하는 always_on 규칙과 중복 스킬을 점검해 복구 가능한 보관함으로 옮길 수 있게 돕습니다.',
      problem: '스킬과 규칙 파일이 늘어날수록 원하는 스킬을 찾기 어려워지고, 중복된 상시 규칙이 매 대화 턴마다 컨텍스트를 조용히 소비합니다.',
      imageAlt: 'SkillDex 스킬 목록 및 Always-On 규칙 감사 화면',
      steps: [
        ['⌘⇧K(Ctrl+Shift+K)로 SkillDex 열기', '카테고리와 실제 로컬 사용 빈도순으로 스킬을 빠르게 탐색합니다.'],
        ['클릭 한 번으로 트리거 삽입', '명령어를 외우지 않아도 입력창에 바로 스킬 호출 구문을 넣을 수 있습니다.'],
        ['Always-On 규칙과 중복 스킬 감사', '매 턴 로드되는 규칙과 중복된 스킬 복사본을 한눈에 확인합니다.'],
        ['복구 가능한 보관함으로 안전하게 정리', '무조건 영구 삭제하지 않고 언제든 되돌릴 수 있게 정리합니다.']
      ],
      facts: [
        ['단축키', '⌘⇧K / Ctrl+Shift+K'],
        ['정렬 기준', '실제 로컬 호출 빈도 및 카테고리'],
        ['감사 범위', 'always_on 규칙 및 중복 스킬 정의'],
        ['안전성', '영구 삭제 대신 복구 가능한 아카이브 이동']
      ],
      faqs: [
        ['정확한 토큰 절감량을 보장하나요?', '아니요. 상시 규칙과 중복 정의를 가시화해 정리하도록 돕는 감사 도구이며, 제공사의 정확한 과금 수치를 보장하지 않습니다.']
      ]
    }
  },
  'features/ui-asset-library': {
    ja: {
      title: 'Antigravity プロジェクト UI アセットライブラリ｜@@ 参照とビジュアル検証',
      description: '会話内で生成した画像・SVG・HTML プロトタイプ・コードスニペットをプロジェクト別に保存し、入力欄で @@ と打つだけで即座に参照添付できるローカル素材庫。',
      eyebrow: 'Project UI Asset Library & @@ 参照',
      headline: '過去のチャットを掘り起こさず、@@ で UI 素材を即呼び出し。',
      answer: 'Project UI Asset Library（⌥⇧A）は、Antigravity 上で生成した画像・SVG・HTML モックアップ・ドキュメント・コード片をプロジェクト単位でブックマークし、入力欄で @@ を入力するだけで素早く参照添付できるゼロトークン型ローカル素材庫です。',
      problem: 'デザイン案やスクリーンショットが長いチャット履歴に埋もれると、毎回スクロールして探し直す羽目になります。',
      imageAlt: 'Antigravity プロジェクト UI アセットライブラリと @@ 参照',
      steps: [
        ['ホバーしてワンクリック保存', 'チャット内の画像や HTML/SVG 出力をプロジェクト別の素材庫へブックマークします。'],
        ['⌥⇧A でライブラリを整理', 'コレクションやタグで画面案・コンポーネントごとに分類します。'],
        ['入力欄で @@ から即添付', '@@ と入力して候補から選ぶだけで、次の指示に参考画像やモックアップを添付できます。'],
        ['修正前後のビジュアル検収にも活用', 'ui-audit-board レポートを取り込み、指摘事項と修正後スクリーンショットを紐づけて確認できます。']
      ],
      facts: [
        ['ショートカット', '⌥⇧A / Alt+Shift+A または入力欄で @@'],
        ['対応素材', '画像・SVG・HTML プロトタイプ・ドキュメント・コード片'],
        ['スコープ', 'プロジェクト別に自動分離・重複排除'],
        ['コスト', 'ゼロ MCP コンテキスト消費のローカル動作']
      ],
      faqs: [
        ['別のプロジェクトの素材が混ざりませんか？', 'プロジェクト単位でスコープ分離されているため、作業中プロジェクトの素材だけをすぐに見つけられます。']
      ]
    },
    ko: {
      title: 'Antigravity 프로젝트 UI 에셋 라이브러리｜@@ 즉시 참조 및 비주얼 검수',
      description: '대화에서 생성된 이미지·SVG·HTML 프로토타입·코드 스니펫을 프로젝트별로 저장하고, 입력창에 @@만 입력해 바로 참고 자료로 첨부하는 로컬 에셋 라이브러리.',
      eyebrow: 'Project UI Asset Library & @@ 멘션',
      headline: '예전 채팅을 뒤지지 말고 @@로 UI 참고 자료를 바로 불러오세요.',
      answer: 'Project UI Asset Library(⌥⇧A)는 Antigravity 대화에서 나온 이미지, SVG, HTML 목업, 문서, 코드 스니펫을 프로젝트별로 북마크해 두고 입력창에서 @@를 입력해 즉시 첨부할 수 있는 로컬 우선 에셋 라이브러리입니다.',
      problem: '생성된 시안과 스크린샷이 긴 대화 기록 속에 파묻히면 수정 요청을 할 때마다 스크롤을 올려 다시 찾아야 합니다.',
      imageAlt: 'Antigravity 프로젝트 UI 에셋 라이브러리 및 @@ 참조 화면',
      steps: [
        ['마우스 오버로 원클릭 북마크', '대화 속 이미지나 HTML/SVG 결과를 프로젝트 전용 라이브러리에 바로 저장합니다.'],
        ['⌥⇧A로 컬렉션 정리', '화면 시안과 컴포넌트를 컬렉션·태그로 깔끔하게 분류합니다.'],
        ['입력창에서 @@로 즉시 첨부', '@@를 입력해 원하는 에셋을 고르면 다음 프롬프트에 바로 참고 자료로 붙습니다.'],
        ['수정 전후 비주얼 검수 연동', 'ui-audit-board 리포트를 가져와 이슈 판단과 수정 후 스크린샷을 함께 검증할 수 있습니다.']
      ],
      facts: [
        ['단축키', '⌥⇧A / Alt+Shift+A 또는 입력창 @@'],
        ['지원 형식', '이미지, SVG, HTML 프로토타입, 문서, 코드 스니펫'],
        ['격리 범위', '프로젝트별 스코프 분리 및 중복 제거'],
        ['컨텍스트 비용', 'MCP 컨텍스트 오버헤드 제로']
      ],
      faqs: [
        ['다른 프로젝트의 에셋과 섞이지 않나요?', '프로젝트별로 스코프가 분리되어 있어 현재 작업 중인 프로젝트의 에셋만 깔끔하게 탐색할 수 있습니다.']
      ]
    }
  }
};
