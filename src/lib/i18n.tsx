import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { MultiplierRules } from '../../shared/types.ts';
import type { GameSlug } from './gamesCatalog.ts';
import type { ThemeId } from './themes.ts';

export type Lang = 'zh' | 'en';

export interface Translations {
  docTitle: string;
  appTitle: string;
  // Hub
  hubTitle: string;
  hubSubtitle: string;
  backToHub: string;
  backToHubTitle: string;
  playableBadge: string;
  comingSoonBadge: string;
  openTable: string;
  openSpinWheel: string;
  recentTablesTitle: string;
  resumeTable: string;
  catalog: Record<GameSlug, { name: string; subtitle: string; tags: string[] }>;
  storageUpstash: string;
  storageMemory: string;
  storageLocal: string;
  localTablesTitle: string;
  localTableBadge: string;
  localModeBanner: string;
  localModeBannerCta: string;
  localTableNotFoundTitle: string;
  localTableNotFoundHint: string;
  guestHubHint: string;
  deleteLocalTableAria: string;
  deleteTableBtn: string;
  confirmDeleteTable: string;
  confirmDeleteTableShort: string;
  removeSavedTableAria: string;
  confirmRemoveSaved: string;
  noticeTableDeleted: (title: string) => string;
  startNewLocalTable: string;
  headerMeta: (title: string, rulesLabel: string, players: number, rounds: number) => string;
  switchGameAria: string;
  gameOption: (title: string, rounds: number, players: number) => string;
  share: string;
  copied: string;
  shareTitle: string;
  refreshTitle: string;
  newGame: string;
  themeTitle: (count: number) => string;
  switchThemeTitle: string;
  themes: Record<ThemeId, { name: string; tagline: string }>;
  formatRules: (rules: MultiplierRules) => string;
  rulePresets: Array<{ label: string; sublabel: string; rules: MultiplierRules }>;
  loading: string;
  dismiss: string;
  undoLast: string;
  resetRounds: string;
  confirmResetPrompt: string;
  yes: string;
  no: string;
  close: string;
  cancel: string;
  done: string;
  clear: string;
  save: string;
  saving: string;
  // Notices
  noticeCreated: (title: string) => string;
  noticeSwapped: (inName: string, outName: string) => string;
  noticeAdded: (name: string) => string;
  noticeSettled: (pts: number, name: string) => string;
  noticeSettledAll: (pts: number, name: string) => string;
  noticeCleared: string;
  // Scoreboard Table
  seatLabel: (n: number) => string;
  lead: string;
  actions: string;
  swapInTitle: string;
  swapTooltip: (name: string) => string;
  playerNameTooltip: (name: string) => string;
  showEarlierRounds: (count: number, endRound: number) => string;
  showLatestRounds: (max: number) => string;
  noRoundsYet: string;
  addRoundRow: (roundNumber: number) => string;
  editRound: string;
  deleteRound: string;
  saveRound: string;
  cancelEdit: string;
  total: string;
  settledShort: (pts: number) => string;
  // Bench Panel
  benchTitle: string;
  benchSubtitle: string;
  benchEmpty: string;
  minimizeBench: string;
  expandBench: string;
  roundsPlayed: (n: number) => string;
  swapIn: string;
  settleAllShort: string;
  settleAllTooltip: string;
  history: string;
  replaceSeatPrompt: string;
  settleAction: string;
  undoAction: string;
  addPlayerPlaceholder: string;
  addBtn: string;
  benchTag: string;
  // Add Round Modal
  dealRoundTitle: (roundNumber: number) => string;
  dealRoundSubtitle: string;
  selectPlaceholder: string;
  noWinnerHint: string;
  multiWinnerHint: (count: number) => string;
  stillCanConfirm: string;
  confirmRound: (roundNumber: number) => string;
  cardsAria: (name: string, cards: number) => string;
  // Settle Player Modal
  renamePlayer: string;
  unpaidBalance: string;
  grossTotal: (pts: number) => string;
  settleAmountLabel: string;
  allBtn: (amount: number) => string;
  allSettledMessage: (name: string) => string;
  invalidPositiveInt: string;
  oldestFirstHint: string;
  confirmSettle: string;
  crossOutByRound: string;
  roundHash: (n: number) => string;
  // New Game Modal
  newGameTitle: string;
  newGameSubtitle: string;
  defaultGameTitle: string;
  defaultPlayerName: (n: number) => string;
  tableNameLabel: string;
  tableNamePlaceholder: string;
  scoringModeSection: string;
  scoringModePlaceWinning: string;
  scoringModePlaceWinningDesc: string;
  scoringModeLastMan: string;
  scoringModeLastManDesc: string;
  lastManTieRuleSection: string;
  lastManTieDraw: string;
  lastManTieDrawDesc: string;
  lastManTieAll: string;
  lastManTieAllDesc: string;
  tieDrawBtnLabel: (roundNumber: number) => string;
  tieDrawPendingTag: string;
  tieDrawTitle: string;
  tieDrawSubtitle: (count: number, cards: number) => string;
  tieDrawTapCard: string;
  tieDrawRevealAll: string;
  tieDrawRedraw: string;
  tieDrawLoserBadge: string;
  tieDrawManualLabel: string;
  tieDrawConfirm: string;
  safeCellTag: string;
  lastManTag: string;
  multiplierSection: string;
  enableMultipliers: string;
  doubleAtLabel: string;
  tripleAtLabel: string;
  tripleOn: string;
  tripleDisabledHint: string;
  playersSection: (count: number) => string;
  addPlayerBtn: string;
  benchNote: string;
  starting: string;
  startGame: string;
  removePlayerAria: (n: number) => string;
  // Auth
  signIn: string;
  signUp: string;
  signOut: string;
  usernameLabel: string;
  usernamePlaceholder: string;
  displayNameLabel: string;
  displayNamePlaceholder: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  authPromptSubtitle: string;
  authHaveAccount: string;
  authNeedAccount: string;
  authSubmitting: string;
  // Ownership, Saved, Invite
  hostedTablesTitle: string;
  savedTablesTitle: string;
  noHostedTables: string;
  roleHostBadge: string;
  roleViewerBadge: string;
  hostLabel: (name: string) => string;
  saveTableBtn: string;
  savedTableBtn: string;
  noticeSaved: string;
  noticeUnsaved: string;
  copyInviteLink: string;
  rotateInviteLink: string;
  inviteRotatedNotice: string;
  privateTableTitle: string;
  privateTableHint: string;
  // Session Status & Time
  statusLive: string;
  statusEnded: string;
  endSessionBtn: string;
  confirmEndSession: string;
  reopenSessionBtn: string;
  startedAtLabel: string;
  endedAtLabel: string;
  durationLabel: string;
  sessionEndedBanner: string;
  sessionEndedHint: string;
  noticeSessionEnded: string;
  noticeSessionReopened: string;
  // Friends
  friendsBtn: string;
  friendsTitle: string;
  addFriendPlaceholder: string;
  addFriendBtn: string;
  friendReqSentNotice: string;
  friendAutoAcceptedNotice: string;
  incomingRequestsTitle: string;
  outgoingRequestsTitle: string;
  acceptBtn: string;
  declineBtn: string;
  removeFriendBtn: string;
  noFriendsYet: string;
  liveGamesCount: (n: number) => string;
  totalGamesCount: (n: number) => string;
  friendCurrentGames: string;
  friendPastRecords: string;
  noFriendGames: string;
  backToFriends: string;
  // Admin
  adminBtn: string;
  adminTitle: string;
  adminSearchPlaceholder: string;
  adminBadge: string;
  adminResetPwBtn: string;
  adminNewPwPlaceholder: string;
  adminGeneratePw: string;
  adminCopyPw: string;
  adminPwResetSuccess: (username: string) => string;
  adminPromoteBtn: string;
  adminDemoteBtn: string;
  adminHostedCount: (n: number) => string;
  adminJoinedAt: (date: string) => string;
  adminNoUsers: string;
  // Nuke Explosion FX
  nukeTitle2x: string;
  nukeTitle3x: string;
  nukeBadge2x: string;
  nukeBadge3x: string;
  nukeDamage: (cards: number, mult: number, pts: number) => string;
  nukeDismissHint: string;
  sfxOnTitle: string;
  sfxOffTitle: string;
  // Mahjong
  mj: {
    title: string;
    defaultTableName: string;
    setupTitle: string;
    setupSubtitle: string;
    presetLabel: string;
    halfSpicy: string;
    halfSpicyDesc: string;
    fullSpicy: string;
    fullSpicyDesc: string;
    shooterLabel: string;
    fullShooter: string;
    fullShooterDesc: string;
    halfShooter: string;
    halfShooterDesc: string;
    minFanLabel: string;
    maxFanLabel: string;
    startingScoreLabel: string;
    startingScoreHint: (
      minFan: number,
      discard: number,
      selfDrawEach: number,
      selfDrawWin: number,
    ) => string;
    customScorePlaceholder: string;
    payoutPreviewTitle: string;
    payoutTableBtn: string;
    colFan: string;
    colDiscard: string;
    colSelfDraw: string;
    startBadge: string;
    halfShooterBreakdown: (shooter: number, other: number) => string;
    stakeLabel: string;
    drawKeepsDealer: string;
    seatsLabel: string;
    startTable: string;
    windCircle: (wind: string) => string;
    dealerTag: string;
    streakTag: (n: number) => string;
    handCountMeta: (n: number) => string;
    addHandBtn: (next: number) => string;
    recordHandTitle: (n: number) => string;
    winTypes: {
      discard: string;
      self_draw: string;
      bao_self_draw: string;
      draw: string;
      false_win: string;
    };
    winnerLabel: string;
    loserDiscardLabel: string;
    loserBaoLabel: string;
    loserFalseWinLabel: string;
    fanLabel: string;
    fanUnit: (n: number) => string;
    limitBadge: string;
    fanHelperToggle: string;
    clearFanHelper: string;
    previewLabel: string;
    notePlaceholder: string;
    confirmHand: string;
    noHandsYet: string;
    resetHands: string;
    confirmResetHands: string;
    transfersTitle: string;
    allEven: string;
    limitAlert: (name: string, fan: number) => string;
    seatActionsTitle: string;
    setAsDealer: string;
    winsShort: (n: number) => string;
    selfDrawShort: (n: number) => string;
    drawHandShort: string;
    falseWinShort: string;
    deleteHand: string;
    formatSummary: (preset: string, shooter: string, minFan: number, maxFan: number) => string;
    benchSubtitle: string;
    benchEmpty: string;
    benchNote: string;
  };
  records: {
    navBtn: string;
    manageAllLink: string;
    pageTitle: string;
    pageSubtitle: string;
    statTotal: string;
    statHosted: string;
    statLiveEnded: string;
    statLocal: string;
    scopeAll: string;
    scopeHosted: string;
    scopeSaved: string;
    scopeLocal: string;
    gameAll: string;
    statusAll: string;
    sortNewest: string;
    sortOldest: string;
    sortMostRounds: string;
    searchPlaceholder: string;
    bulkManageBtn: string;
    doneManagingBtn: string;
    selectAllFiltered: string;
    selectEndedHosted: string;
    clearSelection: string;
    selectedSummary: (total: number, deleteCount: number, unsaveCount: number) => string;
    removeSelectedBtn: (count: number) => string;
    confirmBulkPrompt: (deleteCount: number, unsaveCount: number) => string;
    bulkSuccessNotice: (count: number) => string;
    bulkPartialError: (succeeded: number, failed: number) => string;
    guestBanner: string;
    emptyAll: string;
    emptyFiltered: string;
    resetFilters: string;
    openBtn: string;
    playersPreviewMore: (n: number) => string;
  };
  tx: {
    title: string;
    defaultTableName: string;
    setupTitle: string;
    setupSubtitle: string;
    blindsLabel: string;
    smallBlindLabel: string;
    bigBlindLabel: string;
    buyInLabel: string;
    buyInChipsLabel: string;
    buyInCashLabel: string;
    currencyLabel: string;
    chipValueHint: (chips: number, cash: number, currency: string, perChip: string) => string;
    initialBuyInToggle: string;
    startTable: string;
    formatSummary: (sb: number, bb: number, chips: number, cash: number, currency: string) => string;
    buyInCountMeta: (n: number) => string;
    potTotalLabel: string;
    chipsInPlayLabel: string;
    countedChipsLabel: string;
    balanceLabel: string;
    balancedBadge: string;
    uncountedBadge: (n: number) => string;
    discrepancyBadge: (chips: number) => string;
    statusPlaying: string;
    statusCashedOut: string;
    plusOneRebuy: string;
    rebuyAddedNotice: (name: string, cash: number, currency: string) => string;
    buyInsShort: (count: number, chips: number, cash: number, currency: string) => string;
    finalChipsLabel: string;
    cashOutBtn: string;
    reenterBtn: string;
    reenterWithBuyIn: string;
    reenterNoBuyIn: string;
    netLabel: string;
    playerModalTitle: string;
    customRebuyTitle: string;
    rebuyChipsLabel: string;
    rebuyCashLabel: string;
    rebuyNotePlaceholder: string;
    addRebuyBtn: string;
    clearChipsBtn: string;
    ledgerTitle: string;
    noEntriesYet: string;
    entryBuyIn: string;
    entryRebuy: string;
    deleteEntry: string;
    transfersTitle: string;
    transfersWarningUncounted: (n: number) => string;
    transfersWarningMismatch: (chips: number, cash: number, currency: string) => string;
    allEven: string;
    noCountedPlayers: string;
    addPlayerInitialBuyIn: string;
    viewPlayTable: string;
    viewLedger: string;
    playTableToggleAria: string;
    handLabel: (n: number) => string;
    nextHandBtn: string;
    prevHandBtn: string;
    swapSeatsBtn: string;
    cancelSwapBtn: string;
    shuffleSeatsBtn: string;
    confirmShuffle: string;
    seatNumber: (n: number) => string;
    dealerBadge: string;
    sbBadge: string;
    bbBadge: string;
    utgBadge: string;
    setDealerBtn: string;
    swapWithOtherBtn: string;
    managePlayerBtn: string;
    swapPickFirst: string;
    swapPickSecond: (name: string) => string;
    swappedNotice: (a: string, b: string) => string;
    shuffledNotice: string;
    dealerMovedNotice: (name: string) => string;
    tapSeatHint: string;
    headsUpNote: string;
  };
}

const ZH: Translations = {
  docTitle: 'EA Playgound',
  appTitle: 'EA Playgound',
  hubTitle: 'EA Playgound',
  hubSubtitle: '揀一款遊戲開枱記分，之後可以陸續加更多遊戲。',
  backToHub: '大廳',
  backToHubTitle: '返回遊戲大廳',
  playableBadge: '可開枱',
  comingSoonBadge: '即將推出',
  openTable: '入枱記分',
  openSpinWheel: '開啟輪盤',
  recentTablesTitle: '最近開過嘅枱',
  resumeTable: '繼續',
  catalog: {
    'big-two': {
      name: '鋤大Dee',
      subtitle: '4人入座 + 後備輪換 · 自訂雙炒 / 三炒 · 隨時找數',
      tags: ['4+ 玩家', '雙炒 / 三炒', '找數劃數'],
    },
    mahjong: {
      name: '廣東麻雀',
      subtitle: '4人入座 + 後備輪換 · 半辣上 / 辣辣上 · 全銃 / 半銃 · 埋單過數',
      tags: ['4+ 玩家', '半辣上/辣辣上', '自動過數'],
    },
    'texas-holdem': {
      name: '德州撲克',
      subtitle: '籌碼買入、補碼 (Rebuy)、籌碼核對同埋單自動過數',
      tags: ['2–12 玩家', '買入 / 補碼', '自動過數'],
    },
    'spin-wheel': {
      name: '抽獎輪盤',
      subtitle: 'CSPRNG 公平轉盤 · 輪流抽籤防自抽 · 多人摺紙抽籤模式',
      tags: ['自由轉盤', '輪流抽籤', '摺紙派對'],
    },
  },
  storageUpstash: 'Upstash Redis',
  storageMemory: '本地暫存',
  storageLocal: '只存本地',
  localTablesTitle: '本地牌枱（只存此裝置）',
  localTableBadge: '本地',
  localModeBanner: '本地模式：此牌枱只會儲存在呢部裝置，唔會同步雲端或分享連結。',
  localModeBannerCta: '登入開雲端枱',
  localTableNotFoundTitle: '搵唔到呢個本地牌枱',
  localTableNotFoundHint: '本地牌枱只儲存在原本開枱嘅瀏覽器裝置，請返回大廳或重新開本地枱。',
  guestHubHint: '未登入亦可直接開本地枱（只存於此裝置）；登入後可雲端同步、分享連結及加好友。',
  deleteLocalTableAria: '刪除本地牌枱',
  deleteTableBtn: '刪除記錄',
  confirmDeleteTable: '確定永久刪除此記錄？',
  confirmDeleteTableShort: '確定刪除？',
  removeSavedTableAria: '移除收藏',
  confirmRemoveSaved: '移除收藏？',
  noticeTableDeleted: (title) => `已刪除記錄「${title}」`,
  startNewLocalTable: '開新本地枱',
  headerMeta: (title, rulesLabel, players, rounds) =>
    `${title} · ${rulesLabel} · ${players}人 (${rounds}鋪)`,
  switchGameAria: '轉枱',
  gameOption: (title, rounds, players) => `${title} (${rounds}鋪 · ${players}人)`,
  share: '分享',
  copied: '已複製',
  shareTitle: '複製分享連結',
  refreshTitle: '更新',
  newGame: '開新枱',
  themeTitle: (count) => `主題樣式 (${count})`,
  switchThemeTitle: '轉主題樣式',
  themes: {
    poker: { name: '啤牌', tagline: '墨綠啤牌枱・金邊' },
    relax: { name: '悠閒', tagline: '暖米色・抹茶綠' },
    punk: { name: '龐克', tagline: '霓虹青・桃紅' },
    classic: { name: '經典', tagline: '格仔紙簿・深藍墨' },
    neon: { name: '霓虹', tagline: '鐳射綠・紫光' },
    sunset: { name: '日落', tagline: '暮紫・珊瑚橙' },
    ocean: { name: '海洋', tagline: '晴空藍・海青' },
    mahjong: { name: '麻雀', tagline: '玉石綠・硃砂紅' },
  },
  formatRules: (rules) => {
    const modeSuffix =
      rules.scoringMode === 'last_man_losing'
        ? rules.lastManTieRule === 'draw_card'
          ? ' · 包尾獨輸(抽牌)'
          : ' · 包尾獨輸'
        : '';
    if (!rules.enabled) return `唔計炒 (1×)${modeSuffix}`;
    const dbl = `雙炒 ≥${rules.doubleAt}隻 (2×)`;
    if (rules.tripleAt === null) return `${dbl}${modeSuffix}`;
    return `${dbl} · 三炒 ≥${rules.tripleAt}隻 (3×)${modeSuffix}`;
  },
  rulePresets: [
    {
      label: '10+ 雙炒 / 13 三炒',
      sublabel: '10–12隻 2× · 13隻 3×',
      rules: { enabled: true, doubleAt: 10, tripleAt: 13 },
    },
    {
      label: '8+ 雙炒 / 10+ 三炒',
      sublabel: '8–9隻 2× · 10–13隻 3×',
      rules: { enabled: true, doubleAt: 8, tripleAt: 10 },
    },
    {
      label: '唔計炒 (1×)',
      sublabel: '只計原隻數',
      rules: { enabled: false, doubleAt: 10, tripleAt: 13 },
    },
  ],
  loading: '載入緊…',
  dismiss: '關閉',
  undoLast: '撤銷上鋪',
  resetRounds: '清空鋪數',
  confirmResetPrompt: '確定清空全部鋪數？',
  yes: '確定',
  no: '取消',
  close: '關閉',
  cancel: '取消',
  done: '完成',
  clear: '清除',
  save: '儲存',
  saving: '儲存緊…',
  noticeCreated: (title) => `開咗「${title}」`,
  noticeSwapped: (inName, outName) => `換人：${inName} 入座，${outName} 離座`,
  noticeAdded: (name) => `加咗 ${name} 入後備`,
  noticeSettled: (pts, name) => `幫 ${name} 找咗 ${pts} 分`,
  noticeSettledAll: (pts, name) => `幫 ${name} 全找 (${pts} 分)`,
  noticeCleared: '已清空全部鋪數',
  seatLabel: (n) => `位 ${n}`,
  lead: '領先',
  actions: '操作',
  swapInTitle: '換入：',
  swapTooltip: (name) => `將 ${name} 同後備對調`,
  playerNameTooltip: (name) => `撳落去幫 ${name} 找數或者改名`,
  showEarlierRounds: (count, endRound) => `睇番之前 ${count} 鋪 (第 1–${endRound} 鋪)`,
  showLatestRounds: (max) => `只睇最近 ${max} 鋪`,
  noRoundsYet: '未有記分。',
  addRoundRow: (roundNumber) => `記第 ${roundNumber} 鋪`,
  editRound: '改呢鋪',
  deleteRound: '刪呢鋪',
  saveRound: '儲存',
  cancelEdit: '取消',
  total: '總數',
  settledShort: (pts) => `已找 ${pts}`,
  benchTitle: '離座 / 後備',
  benchSubtitle: '離座玩家唔會計入新鋪隻數。',
  benchEmpty: '四個位坐滿晒，喺下面加多個人就可以輪住打。',
  minimizeBench: '收起後備區',
  expandBench: '展開離座 / 後備區',
  roundsPlayed: (n) => `${n} 鋪`,
  swapIn: '換人入座',
  settleAllShort: '全找',
  settleAllTooltip: '幫呢位後備玩家全找數',
  history: '記錄',
  replaceSeatPrompt: '要頂替邊位在座玩家？',
  settleAction: '找數',
  undoAction: '還原',
  addPlayerPlaceholder: '加人…',
  addBtn: '加人',
  benchTag: '後備',
  dealRoundTitle: (roundNumber) => `記第 ${roundNumber} 鋪`,
  dealRoundSubtitle: '撳返每位在座玩家剩幾多隻牌 (0–13)。',
  selectPlaceholder: '揀隻數',
  noWinnerHint: '提提你：仲未有人揀 0 (贏家)。',
  multiWinnerHint: (count) => `提提你：有 ${count} 個人揀咗 0。`,
  stillCanConfirm: '你都可以照常確認呢鋪。',
  confirmRound: (roundNumber) => `確認第 ${roundNumber} 鋪`,
  cardsAria: (name, cards) => `${name} 剩 ${cards} 隻`,
  renamePlayer: '改名',
  unpaidBalance: '未找數',
  grossTotal: (pts) => `總共 ${pts}`,
  settleAmountLabel: '找幾多數 (劃數)',
  allBtn: (amount) => `全找 (${amount})`,
  allSettledMessage: (name) => `${name} 已經找清晒數。`,
  invalidPositiveInt: '請輸入正整數。',
  oldestFirstHint: '會由最舊未找嘅鋪數開始劃起。',
  confirmSettle: '確認找數',
  crossOutByRound: '逐鋪找數 / 還原',
  roundHash: (n) => `第 ${n} 鋪`,
  newGameTitle: '鋤大Dee 開新枱',
  newGameSubtitle: '先 set 好雙炒 / 三炒同玩家（前 4 個人入座，多出會擺喺後備區）。',
  defaultGameTitle: '鋤大Dee 開枱',
  defaultPlayerName: (n) => `玩家 ${n}`,
  tableNameLabel: '枱名',
  tableNamePlaceholder: '例如：星期五 鋤大Dee',
  scoringModeSection: '計分模式',
  scoringModePlaceWinning: '計全部輸家 (Place Winning)',
  scoringModePlaceWinningDesc: '有人走晒牌後，其餘所有玩家都會計剩牌分數。',
  scoringModeLastMan: '包尾獨輸 (Last Man Losing)',
  scoringModeLastManDesc: '每鋪只計剩最多牌嘅玩家（同分一齊計），其餘免計。',
  lastManTieRuleSection: '同最多牌時點計？',
  lastManTieDraw: '抽啤牌定包尾 (Draw Card)',
  lastManTieDrawDesc: '同最多牌嘅玩家抽啤牌，抽到最細牌嗰位獨輸（3♦ 最細 → 2♠ 最大）。',
  lastManTieAll: '同分一齊計 (All Tied Count)',
  lastManTieAllDesc: '所有同最多牌嘅玩家都會計分。',
  tieDrawBtnLabel: (roundNumber) => `抽牌定包尾 · 第 ${roundNumber} 鋪`,
  tieDrawPendingTag: '同分抽牌',
  tieDrawTitle: '抽啤牌定包尾',
  tieDrawSubtitle: (count, cards) => `${count} 位玩家同剩 ${cards} 隻牌 · 細牌包尾 (3♦ → 2♠)`,
  tieDrawTapCard: '撳牌開牌',
  tieDrawRevealAll: '一鍵開牌',
  tieDrawRedraw: '重抽',
  tieDrawLoserBadge: '包尾',
  tieDrawManualLabel: '或者手動揀包尾（如用實體牌抽）：',
  tieDrawConfirm: '確認結果並記分',
  safeCellTag: '免計',
  lastManTag: '包尾',
  multiplierSection: '雙炒 / 三炒 規則',
  enableMultipliers: '計炒倍數',
  doubleAtLabel: '雙炒 (2×) 幾多隻起',
  tripleAtLabel: '三炒 (3×) 幾多隻起',
  tripleOn: '計',
  tripleDisabledHint: '唔計三炒（只計 2×）',
  playersSection: (count) => `玩家 (${count})`,
  addPlayerBtn: '加人',
  benchNote: '前 4 個人入座計分；多出嘅人會擺喺側邊後備區，隨時可以換人。',
  starting: '開緊枱…',
  startGame: '開枱',
  removePlayerAria: (n) => `移除玩家 ${n}`,
  // Auth
  signIn: '登入',
  signUp: '註冊',
  signOut: '登出',
  usernameLabel: '用戶名 / Email',
  usernamePlaceholder: '例如：user 或 user@example.com',
  displayNameLabel: '顯示名稱（選填）',
  displayNamePlaceholder: '例如：user',
  passwordLabel: '密碼',
  passwordPlaceholder: '最少 6 個字元',
  authPromptSubtitle: '登入後先可以開枱、收藏牌局同睇好友記錄。',
  authHaveAccount: '已經有戶口？去登入',
  authNeedAccount: '未有戶口？免費註冊',
  authSubmitting: '處理緊…',
  // Ownership, Saved, Invite
  hostedTablesTitle: '我開嘅枱',
  savedTablesTitle: '已收藏嘅枱',
  noHostedTables: '暫時未開過枱，撳上面入去開第一枱啦。',
  roleHostBadge: '枱主',
  roleViewerBadge: '唯讀',
  hostLabel: (name) => `枱主：${name}`,
  saveTableBtn: '收藏呢張枱',
  savedTableBtn: '已收藏',
  noticeSaved: '已收藏到你嘅大廳',
  noticeUnsaved: '已取消收藏',
  copyInviteLink: '複製邀請連結',
  rotateInviteLink: '更新邀請連結（舊連結失效）',
  inviteRotatedNotice: '已更新邀請連結，舊連結已經失效',
  privateTableTitle: '私人牌局',
  privateTableHint: '需要登入為枱主、好友，或者使用有效嘅邀請連結先可以查看。',
  // Session Status & Time
  statusLive: '開緊枱',
  statusEnded: '已完枱',
  endSessionBtn: '完枱',
  confirmEndSession: '確定完枱？',
  reopenSessionBtn: '重開牌局',
  startedAtLabel: '開枱',
  endedAtLabel: '完枱',
  durationLabel: '歷時',
  sessionEndedBanner: '此枱已經完枱',
  sessionEndedHint: '鋪數已鎖定，枱主仍然可以繼續找數或重開牌局。',
  noticeSessionEnded: '已完枱，時間已記錄',
  noticeSessionReopened: '已重開牌局',
  // Friends
  friendsBtn: '好友',
  friendsTitle: '好友名單',
  addFriendPlaceholder: '輸入好友用戶名…',
  addFriendBtn: '加好友',
  friendReqSentNotice: '已發出好友邀請',
  friendAutoAcceptedNotice: '已互相成為好友！',
  incomingRequestsTitle: '收到的邀請',
  outgoingRequestsTitle: '已發出的邀請',
  acceptBtn: '接受',
  declineBtn: '拒絕',
  removeFriendBtn: '移除',
  noFriendsYet: '暫時未有好友，輸入用戶名加朋友啦。',
  liveGamesCount: (n) => `${n} 枱開緊`,
  totalGamesCount: (n) => `${n} 條記錄`,
  friendCurrentGames: '開緊嘅枱',
  friendPastRecords: '歷史記錄',
  noFriendGames: '呢位好友暫時未有任何牌局記錄。',
  backToFriends: '返回好友',
  // Admin
  adminBtn: '管理員',
  adminTitle: '用戶管理',
  adminSearchPlaceholder: '搜尋用戶名或名稱…',
  adminBadge: '管理員',
  adminResetPwBtn: '重設密碼',
  adminNewPwPlaceholder: '輸入新密碼（最少 6 位）',
  adminGeneratePw: '隨機產生',
  adminCopyPw: '複製密碼',
  adminPwResetSuccess: (username) => `已重設 ${username} 嘅密碼（舊登入已登出）`,
  adminPromoteBtn: '設為管理員',
  adminDemoteBtn: '取消管理員',
  adminHostedCount: (n) => `${n} 枱`,
  adminJoinedAt: (date) => `註冊於 ${date}`,
  adminNoUsers: '搵唔到符合條件嘅用戶。',
  // Nuke Explosion FX
  nukeTitle2x: '💥 雙炒核爆 2×！',
  nukeTitle3x: '☢️ 三炒超新星核爆 3×！！',
  nukeBadge2x: '雙炒 2×',
  nukeBadge3x: '三炒 3×',
  nukeDamage: (cards, mult, pts) => `${cards} 隻 × ${mult} = ${pts} 分`,
  nukeDismissHint: '撳任何位置跳過',
  sfxOnTitle: '核爆音效：開（撳一下靜音）',
  sfxOffTitle: '核爆音效：靜音（撳一下開啟）',
  mj: {
    title: '廣東麻雀',
    defaultTableName: '廣東麻雀開枱',
    setupTitle: '廣東麻雀 開新枱',
    setupSubtitle: '先 set 好半辣上/辣辣上、全銃/半銃、起糊封頂同玩家（前 4 位入座，多出擺喺後備區）。',
    presetLabel: '計分制式',
    halfSpicy: '半辣上',
    halfSpicyDesc: '3番 8/16 · 4番 16/32 · 5番 24/48 · 6番 32/64',
    fullSpicy: '辣辣上',
    fullSpicyDesc: '每加 1 番就雙倍（2 的次方）',
    shooterLabel: '出銃計法',
    fullShooter: '全銃',
    fullShooterDesc: '出銃者獨自賠全數（2×半份）',
    halfShooter: '半銃',
    halfShooterDesc: '出銃者賠一半，另外兩家夾一半',
    minFanLabel: '起糊番數',
    maxFanLabel: '封頂番數 (爆棚)',
    startingScoreLabel: '起糊分數 (出銃)',
    startingScoreHint: (minFan, discard, selfDrawEach, selfDrawWin) =>
      `${minFan} 番：出銃 ${discard} · 自摸每家 ${selfDrawEach} (總收 ${selfDrawWin})`,
    customScorePlaceholder: '自訂',
    payoutPreviewTitle: '分數預覽表',
    payoutTableBtn: '分數表',
    colFan: '番數',
    colDiscard: '出銃',
    colSelfDraw: '自摸 (每家 → 總收)',
    startBadge: '起糊',
    halfShooterBreakdown: (shooter, other) => `銃${shooter} / 閒${other}`,
    stakeLabel: '倍數',
    drawKeepsDealer: '流局連莊',
    seatsLabel: '東南西北四位',
    startTable: '開枱打牌',
    windCircle: (wind) => `${wind}圈`,
    dealerTag: '莊',
    streakTag: (n) => `連${n}`,
    handCountMeta: (n) => `${n} 局`,
    addHandBtn: (next) => `記第 ${next} 局`,
    recordHandTitle: (n) => `記第 ${n} 局`,
    winTypes: {
      discard: '出銃',
      self_draw: '自摸',
      bao_self_draw: '包自摸',
      draw: '流局',
      false_win: '詐糊',
    },
    winnerLabel: '邊位食糊？',
    loserDiscardLabel: '邊位出銃？',
    loserBaoLabel: '邊位包自摸？',
    loserFalseWinLabel: '邊位詐糊？',
    fanLabel: '番數',
    fanUnit: (n) => `${n} 番`,
    limitBadge: '爆棚',
    fanHelperToggle: '計番幫手',
    clearFanHelper: '清零',
    previewLabel: '本局各家上落',
    notePlaceholder: '備註（可留空，例如：清一色）',
    confirmHand: '確認記分',
    noHandsYet: '未開局，撳下面掣記第一局。',
    resetHands: '重設局數',
    confirmResetHands: '確定清空所有局數？',
    transfersTitle: '埋單過數表',
    allEven: '各家打和，唔使過數。',
    limitAlert: (name, fan) => `爆棚！${name} 食出 ${fan} 番！`,
    seatActionsTitle: '座位設定',
    setAsDealer: '設為莊家',
    winsShort: (n) => `食${n}`,
    selfDrawShort: (n) => `摸${n}`,
    drawHandShort: '流',
    falseWinShort: '詐',
    deleteHand: '刪除呢局',
    formatSummary: (preset, shooter, minFan, maxFan) =>
      `${preset} · ${shooter} · ${minFan}–${maxFan}番`,
    benchSubtitle: '離座玩家唔會計入新局，埋單會一齊計數。',
    benchEmpty: '四個位坐滿晒，喺下面加多個人就可以輪住打。',
    benchNote: '前 4 個人入座東南西北；多出嘅人會擺喺側邊後備區，隨時可以換人。',
  },
  records: {
    navBtn: '記錄',
    manageAllLink: '管理全部記錄',
    pageTitle: '我的記錄',
    pageSubtitle: '查看所有開過、收藏同本地牌局，隨時管理或刪除你開嘅枱。',
    statTotal: '全部記錄',
    statHosted: '我開嘅雲端枱',
    statLiveEnded: '開緊 / 已完',
    statLocal: '本地牌枱',
    scopeAll: '全部',
    scopeHosted: '我開嘅枱',
    scopeSaved: '已收藏',
    scopeLocal: '本地枱',
    gameAll: '全部遊戲',
    statusAll: '全部狀態',
    sortNewest: '最新更新',
    sortOldest: '最舊優先',
    sortMostRounds: '最多鋪/局',
    searchPlaceholder: '搜尋枱名、玩家或枱主…',
    bulkManageBtn: '批次管理',
    doneManagingBtn: '完成管理',
    selectAllFiltered: '全選顯示中',
    selectEndedHosted: '只選已完嘅枱',
    clearSelection: '取消全選',
    selectedSummary: (total, deleteCount, unsaveCount) => {
      const parts: string[] = [];
      if (deleteCount > 0) parts.push(`永久刪除 ${deleteCount} 枱`);
      if (unsaveCount > 0) parts.push(`移除收藏 ${unsaveCount} 枱`);
      return `已選 ${total} 條記錄${parts.length > 0 ? `（${parts.join('・')}）` : ''}`;
    },
    removeSelectedBtn: (count) => `移除所選 (${count})`,
    confirmBulkPrompt: (deleteCount, unsaveCount) => {
      if (deleteCount > 0 && unsaveCount > 0) {
        return `確定永久刪除 ${deleteCount} 枱及移除收藏 ${unsaveCount} 枱？`;
      }
      if (deleteCount > 0) {
        return `確定永久刪除 ${deleteCount} 枱？（無法復原）`;
      }
      return `確定移除 ${unsaveCount} 枱收藏？`;
    },
    bulkSuccessNotice: (count) => `已處理 ${count} 條記錄`,
    bulkPartialError: (succeeded, failed) => `成功 ${succeeded} 條，失敗 ${failed} 條（已保留選取）`,
    guestBanner: '未登入：目前只顯示此裝置嘅本地記錄。登入後可查看及刪除你喺雲端開過嘅枱。',
    emptyAll: '暫時未有任何牌局記錄，返大廳開第一張枱啦。',
    emptyFiltered: '搵唔到符合篩選條件嘅記錄。',
    resetFilters: '重設篩選',
    openBtn: '入枱',
    playersPreviewMore: (n) => `+${n}人`,
  },
  tx: {
    title: '德州撲克',
    defaultTableName: '德州撲克開枱',
    setupTitle: '德州撲克 開新枱',
    setupSubtitle: '先 set 好盲注、每手買入碼數同金額，自動幫你計補碼同埋單過數。',
    blindsLabel: '盲注 (SB / BB)',
    smallBlindLabel: '細盲 (SB)',
    bigBlindLabel: '大盲 (BB)',
    buyInLabel: '買入設定',
    buyInChipsLabel: '每手碼數',
    buyInCashLabel: '每手金額',
    currencyLabel: '單位',
    chipValueHint: (chips, cash, currency, perChip) =>
      `1 手 = ${chips} 碼 / ${currency}${cash}（每 1 碼 ≈ ${currency}${perChip}）`,
    initialBuyInToggle: '開枱時自動幫每位玩家計 1 手買入',
    startTable: '開枱記帳',
    formatSummary: (sb, bb, chips, cash, currency) =>
      `盲注 ${sb}/${bb} · 1手 ${chips}碼/${currency}${cash}`,
    buyInCountMeta: (n) => `${n} 手買入`,
    potTotalLabel: '總彩池',
    chipsInPlayLabel: '總發出籌碼',
    countedChipsLabel: '已點算籌碼',
    balanceLabel: '籌碼核對',
    balancedBadge: '✓ 吻合',
    uncountedBadge: (n) => `欠 ${n} 人點碼`,
    discrepancyBadge: (chips) => `${chips > 0 ? '+' : ''}${chips} 碼誤差`,
    statusPlaying: '打緊',
    statusCashedOut: '已離枱',
    plusOneRebuy: '+1 補碼',
    rebuyAddedNotice: (name, cash, currency) => `幫 ${name} 補碼 ${currency}${cash}`,
    buyInsShort: (count, chips, cash, currency) => `${count}手 · ${chips}碼 (${currency}${cash})`,
    finalChipsLabel: '剩餘籌碼',
    cashOutBtn: '離枱',
    reenterBtn: '重入',
    reenterWithBuyIn: '重入並 +1 買入',
    reenterNoBuyIn: '只重返牌枱',
    netLabel: '盈虧',
    playerModalTitle: '玩家籌碼 / 補碼',
    customRebuyTitle: '自訂補碼',
    rebuyChipsLabel: '籌碼',
    rebuyCashLabel: '金額',
    rebuyNotePlaceholder: '備註（可留空）',
    addRebuyBtn: '加入補碼',
    clearChipsBtn: '清除點碼',
    ledgerTitle: '買入 / 補碼記錄',
    noEntriesYet: '暫時未有買入記錄。',
    entryBuyIn: '買入',
    entryRebuy: '補碼',
    deleteEntry: '刪除此記錄',
    transfersTitle: '埋單過數表',
    transfersWarningUncounted: (n) => `仲有 ${n} 位玩家未輸入剩餘籌碼，過數表只會計已點碼玩家。`,
    transfersWarningMismatch: (chips, cash, currency) =>
      `注意：已點算籌碼同總發出籌碼相差 ${chips > 0 ? '+' : ''}${chips} 碼（${cash > 0 ? '+' : ''}${currency}${cash}），請先覆核點碼。`,
    allEven: '已點碼玩家打和，唔使過數。',
    noCountedPlayers: '輸入玩家剩餘籌碼後會自動計算過數表。',
    addPlayerInitialBuyIn: '自動計 1 手買入',
    viewPlayTable: '牌枱座位',
    viewLedger: '帳目列表',
    playTableToggleAria: '切換牌枱座位模式',
    handLabel: (n) => `第 ${n} 手`,
    nextHandBtn: '下一手',
    prevHandBtn: '上一手',
    swapSeatsBtn: '換位',
    cancelSwapBtn: '取消換位',
    shuffleSeatsBtn: '隨機抽位',
    confirmShuffle: '隨機重排所有座位？',
    seatNumber: (n) => `#${n}`,
    dealerBadge: 'D',
    sbBadge: 'SB',
    bbBadge: 'BB',
    utgBadge: 'UTG',
    setDealerBtn: '設為莊家 (D)',
    swapWithOtherBtn: '換位',
    managePlayerBtn: '詳細 / 離枱',
    swapPickFirst: '點擊第一位要換位嘅玩家',
    swapPickSecond: (name) => `點擊要同「${name}」交換座位嘅玩家`,
    swappedNotice: (a, b) => `已交換 ${a} 同 ${b} 嘅座位`,
    shuffledNotice: '已隨機重新安排座位',
    dealerMovedNotice: (name) => `莊家 (D) 轉去 ${name}`,
    tapSeatHint: '點擊任何座位可快速補碼、設莊家或管理籌碼',
    headsUpNote: '單挑規則：莊家 = 細盲 (D·SB)',
  },
};

const EN: Translations = {
  docTitle: 'Big Two Scoreboard',
  appTitle: 'Big Two Scoreboard',
  hubTitle: 'Card Table Hub',
  hubSubtitle: 'Pick a game to open a table. More games coming soon.',
  backToHub: 'Hub',
  backToHubTitle: 'Back to Game Hub',
  playableBadge: 'Playable',
  comingSoonBadge: 'Coming Soon',
  openTable: 'Open Table',
  openSpinWheel: 'Open Wheel',
  recentTablesTitle: 'Recent Tables',
  resumeTable: 'Resume',
  catalog: {
    'big-two': {
      name: 'Big Two',
      subtitle: '4 active seats + bench rotation · Custom 2× / 3× · Settle anytime',
      tags: ['4+ Players', '2× / 3×', 'Settle'],
    },
    mahjong: {
      name: 'HK Mahjong',
      subtitle: '4 active seats + bench rotation · Half/Full-spicy · Fan helper · Auto settle',
      tags: ['4+ Players', 'Fan Calc', 'Auto Settle'],
    },
    'texas-holdem': {
      name: "Texas Hold'em",
      subtitle: 'Buy-ins, rebuys, chip reconciliation & cash-out settlement',
      tags: ['2–12 Players', 'Buy-in / Rebuy', 'Auto Settle'],
    },
    'spin-wheel': {
      name: 'Spin Wheel',
      subtitle: 'CSPRNG fair wheel · Turn-by-turn anti-self-draw · Multiplayer folded paper draw',
      tags: ['Free Spin', 'Turn Draw', 'Folded Paper'],
    },
  },
  storageUpstash: 'Upstash Redis',
  storageMemory: 'Local Memory',
  storageLocal: 'Local Only',
  localTablesTitle: 'Local Tables (This Device)',
  localTableBadge: 'Local',
  localModeBanner: 'Local mode: Stored on this device only — no cloud sync or share link.',
  localModeBannerCta: 'Sign in for cloud tables',
  localTableNotFoundTitle: 'Local Table Not Found',
  localTableNotFoundHint: 'Local tables are stored only in the browser where they were created. Start a new local table or return to the Hub.',
  guestHubHint: 'You can host local-only tables on this device without signing in. Sign in for cloud sync, shareable invite links, and friends.',
  deleteLocalTableAria: 'Delete local table',
  deleteTableBtn: 'Delete',
  confirmDeleteTable: 'Delete this record permanently?',
  confirmDeleteTableShort: 'Delete?',
  removeSavedTableAria: 'Remove saved',
  confirmRemoveSaved: 'Remove?',
  noticeTableDeleted: (title) => `Deleted "${title}"`,
  startNewLocalTable: 'Start Local Table',
  headerMeta: (title, rulesLabel, players, rounds) =>
    `${title} · ${rulesLabel} · ${players} players (${rounds} rounds)`,
  switchGameAria: 'Switch game',
  gameOption: (title, rounds, players) => `${title} (${rounds}r · ${players}p)`,
  share: 'Share',
  copied: 'Copied',
  shareTitle: 'Copy share link',
  refreshTitle: 'Refresh game',
  newGame: 'New Game',
  themeTitle: (count) => `Theme Templates (${count})`,
  switchThemeTitle: 'Switch theme template',
  themes: {
    poker: { name: 'Poker', tagline: 'Emerald felt & gold' },
    relax: { name: 'Relax', tagline: 'Warm cream & matcha' },
    punk: { name: 'Punk', tagline: 'Midnight cyan & pink' },
    classic: { name: 'Classic', tagline: 'Paper pad & navy ink' },
    neon: { name: 'Neon', tagline: 'Laser lime & violet' },
    sunset: { name: 'Sunset', tagline: 'Twilight plum & coral' },
    ocean: { name: 'Ocean', tagline: 'Coastal sky & teal' },
    mahjong: { name: 'Jade', tagline: 'Jade tile & cinnabar' },
  },
  formatRules: (rules) => {
    const modeSuffix =
      rules.scoringMode === 'last_man_losing'
        ? rules.lastManTieRule === 'draw_card'
          ? ' · Last Man (Draw)'
          : ' · Last Man'
        : '';
    if (!rules.enabled) return `Raw (1×)${modeSuffix}`;
    const dbl = `2× ≥${rules.doubleAt}`;
    if (rules.tripleAt === null) return `${dbl}${modeSuffix}`;
    return `${dbl} · 3× ≥${rules.tripleAt}${modeSuffix}`;
  },
  rulePresets: [
    {
      label: '10+ 2× / 13 3×',
      sublabel: '2× at 10–12 · 3× at 13',
      rules: { enabled: true, doubleAt: 10, tripleAt: 13 },
    },
    {
      label: '8+ 2× / 10+ 3×',
      sublabel: '2× at 8–9 · 3× at 10–13',
      rules: { enabled: true, doubleAt: 8, tripleAt: 10 },
    },
    {
      label: 'Raw (1×)',
      sublabel: 'Card counts only',
      rules: { enabled: false, doubleAt: 10, tripleAt: 13 },
    },
  ],
  loading: 'Loading table...',
  dismiss: 'Dismiss',
  undoLast: 'Undo Last',
  resetRounds: 'Reset Rounds',
  confirmResetPrompt: 'Clear all rounds?',
  yes: 'Yes',
  no: 'No',
  close: 'Close',
  cancel: 'Cancel',
  done: 'Done',
  clear: 'Clear',
  save: 'Save',
  saving: 'Saving...',
  noticeCreated: (title) => `Created "${title}"`,
  noticeSwapped: (inName, outName) => `Swapped: ${inName} in, ${outName} to bench`,
  noticeAdded: (name) => `Added ${name} to bench`,
  noticeSettled: (pts, name) => `Settled ${pts} pts for ${name}`,
  noticeSettledAll: (pts, name) => `Settled all (${pts} pts) for ${name}`,
  noticeCleared: 'All rounds cleared',
  seatLabel: (n) => `Seat ${n}`,
  lead: 'Lead',
  actions: 'Actions',
  swapInTitle: 'Swap in:',
  swapTooltip: (name) => `Swap ${name} with a bench player`,
  playerNameTooltip: (name) => `Click to settle or rename ${name}`,
  showEarlierRounds: (count, endRound) =>
    `Show ${count} earlier round${count === 1 ? '' : 's'} (R1–R${endRound})`,
  showLatestRounds: (max) => `Show latest ${max} rounds only`,
  noRoundsYet: 'No hands dealt yet.',
  addRoundRow: (roundNumber) => `Add Round #${roundNumber}`,
  editRound: 'Edit round',
  deleteRound: 'Delete round',
  saveRound: 'Save round',
  cancelEdit: 'Cancel edit',
  total: 'Total',
  settledShort: (pts) => `Paid ${pts}`,
  benchTitle: 'Rail Bench',
  benchSubtitle: 'Subbed-out players skip new rounds automatically.',
  benchEmpty: 'All 4 seats are full. Add a 5th player below to enable swapping.',
  minimizeBench: 'Minimize Rail Bench',
  expandBench: 'Expand Rail Bench',
  roundsPlayed: (n) => `${n} round${n === 1 ? '' : 's'}`,
  swapIn: 'Swap In',
  settleAllShort: 'Settle All',
  settleAllTooltip: 'Cross out all unpaid points for this benched player',
  history: 'History',
  replaceSeatPrompt: 'Replace which seated player?',
  settleAction: 'Settle',
  undoAction: 'Undo',
  addPlayerPlaceholder: 'Add player...',
  addBtn: 'Add',
  benchTag: 'Bench',
  dealRoundTitle: (roundNumber) => `Deal Round #${roundNumber}`,
  dealRoundSubtitle: "Tap each seated player's remaining card count (0–13).",
  selectPlaceholder: 'Select',
  noWinnerHint: 'Note: No player is marked 0 (winner).',
  multiWinnerHint: (count) => `Note: ${count} players are marked 0.`,
  stillCanConfirm: 'You can still confirm this round.',
  confirmRound: (roundNumber) => `Confirm Round #${roundNumber}`,
  cardsAria: (name, cards) => `${name} ${cards} cards`,
  renamePlayer: 'Rename player',
  unpaidBalance: 'Unpaid Balance',
  grossTotal: (pts) => `Gross ${pts}`,
  settleAmountLabel: 'Settle Amount (Cross Out)',
  allBtn: (amount) => `All (${amount})`,
  allSettledMessage: (name) => `All points for ${name} are settled.`,
  invalidPositiveInt: 'Enter a positive whole number.',
  oldestFirstHint: 'Crosses out oldest unsettled rounds first.',
  confirmSettle: 'Confirm Settle',
  crossOutByRound: 'Cross Out by Round',
  roundHash: (n) => `Round #${n}`,
  newGameTitle: 'New Big Two Table Setup',
  newGameSubtitle: 'Set custom 2× / 3× thresholds and players (4 seated, extras start on bench).',
  defaultGameTitle: 'Big Two Night',
  defaultPlayerName: (n) => `Player ${n}`,
  tableNameLabel: 'Table Name',
  tableNamePlaceholder: 'e.g. Friday Big Two',
  scoringModeSection: 'Scoring Mode',
  scoringModePlaceWinning: 'Place Winning',
  scoringModePlaceWinningDesc: 'All other players count their remaining cards.',
  scoringModeLastMan: 'Last Man Losing',
  scoringModeLastManDesc: 'Only the player(s) with the most cards count; others score 0.',
  lastManTieRuleSection: 'When Tied for Most Cards',
  lastManTieDraw: 'Draw Card Tie-Breaker',
  lastManTieDrawDesc: 'Tied players draw from a 52-card Big Two deck; lowest card loses (3♦ → 2♠).',
  lastManTieAll: 'All Tied Count',
  lastManTieAllDesc: 'Every player tied for the most cards counts.',
  tieDrawBtnLabel: (roundNumber) => `Draw Card · Round #${roundNumber}`,
  tieDrawPendingTag: 'Draw',
  tieDrawTitle: 'Card Draw Tie-Breaker',
  tieDrawSubtitle: (count, cards) => `${count} players tied at ${cards} cards · Lowest card loses (3♦ → 2♠)`,
  tieDrawTapCard: 'Tap to flip',
  tieDrawRevealAll: 'Reveal All',
  tieDrawRedraw: 'Redraw',
  tieDrawLoserBadge: 'Loser',
  tieDrawManualLabel: 'Or pick loser manually (if drawing real cards):',
  tieDrawConfirm: 'Confirm & Save Round',
  safeCellTag: 'Safe',
  lastManTag: 'Most',
  multiplierSection: 'Multiplier Rules',
  enableMultipliers: 'Enable multipliers',
  doubleAtLabel: 'Double (2×) starts at cards ≥',
  tripleAtLabel: 'Triple (3×) starts at cards ≥',
  tripleOn: 'On',
  tripleDisabledHint: 'Triple disabled (only 2× active)',
  playersSection: (count) => `Players (${count})`,
  addPlayerBtn: 'Add Player',
  benchNote: 'First 4 players sit at the table. Additional players appear on the Rail Bench and can swap in before any round.',
  starting: 'Dealing...',
  startGame: 'Start Game',
  removePlayerAria: (n) => `Remove player ${n}`,
  // Auth
  signIn: 'Sign In',
  signUp: 'Sign Up',
  signOut: 'Sign Out',
  usernameLabel: 'Username / Email',
  usernamePlaceholder: 'e.g. user or user@example.com',
  displayNameLabel: 'Display Name (optional)',
  displayNamePlaceholder: 'e.g. user',
  passwordLabel: 'Password',
  passwordPlaceholder: 'At least 6 characters',
  authPromptSubtitle: 'Sign in to host tables, save shared games, and view friends.',
  authHaveAccount: 'Already have an account? Sign in',
  authNeedAccount: 'New here? Create an account',
  authSubmitting: 'Working...',
  // Ownership, Saved, Invite
  hostedTablesTitle: 'My Hosted Tables',
  savedTablesTitle: 'Saved Tables',
  noHostedTables: 'No hosted tables yet. Click above to start your first table.',
  roleHostBadge: 'Host',
  roleViewerBadge: 'Read-only',
  hostLabel: (name) => `Host: ${name}`,
  saveTableBtn: 'Save Table',
  savedTableBtn: 'Saved',
  noticeSaved: 'Saved to your Hub',
  noticeUnsaved: 'Removed from saved tables',
  copyInviteLink: 'Copy Invite Link',
  rotateInviteLink: 'Rotate Invite Link (invalidate old)',
  inviteRotatedNotice: 'Invite link rotated. Old links no longer work.',
  privateTableTitle: 'Private Table',
  privateTableHint: 'Sign in as the host or a friend, or open a valid invite URL to view this table.',
  // Session Status & Time
  statusLive: 'Live',
  statusEnded: 'Ended',
  endSessionBtn: 'End Session',
  confirmEndSession: 'End this session?',
  reopenSessionBtn: 'Reopen',
  startedAtLabel: 'Started',
  endedAtLabel: 'Ended',
  durationLabel: 'Duration',
  sessionEndedBanner: 'Session Ended',
  sessionEndedHint: 'Rounds are locked. Host can still settle balances or reopen the table.',
  noticeSessionEnded: 'Session ended and timestamp recorded',
  noticeSessionReopened: 'Session reopened',
  // Friends
  friendsBtn: 'Friends',
  friendsTitle: 'Friends',
  addFriendPlaceholder: 'Enter friend username...',
  addFriendBtn: 'Add',
  friendReqSentNotice: 'Friend request sent',
  friendAutoAcceptedNotice: 'You are now friends!',
  incomingRequestsTitle: 'Incoming Requests',
  outgoingRequestsTitle: 'Sent Requests',
  acceptBtn: 'Accept',
  declineBtn: 'Decline',
  removeFriendBtn: 'Remove',
  noFriendsYet: 'No friends yet. Add someone by username above.',
  liveGamesCount: (n) => `${n} live`,
  totalGamesCount: (n) => `${n} total`,
  friendCurrentGames: 'Current Games',
  friendPastRecords: 'Past Records',
  noFriendGames: 'This friend has no games yet.',
  backToFriends: 'Back to Friends',
  // Admin
  adminBtn: 'Admin',
  adminTitle: 'User Management',
  adminSearchPlaceholder: 'Search username or name...',
  adminBadge: 'Admin',
  adminResetPwBtn: 'Reset Password',
  adminNewPwPlaceholder: 'New password (min 6 chars)',
  adminGeneratePw: 'Generate',
  adminCopyPw: 'Copy',
  adminPwResetSuccess: (username) => `Password reset for ${username} (old sessions revoked)`,
  adminPromoteBtn: 'Make Admin',
  adminDemoteBtn: 'Remove Admin',
  adminHostedCount: (n) => `${n} tables`,
  adminJoinedAt: (date) => `Joined ${date}`,
  adminNoUsers: 'No matching users found.',
  // Nuke Explosion FX
  nukeTitle2x: '💥 DOUBLE NUKE 2×!',
  nukeTitle3x: '☢️ TRIPLE MEGA-NUKE 3×!!',
  nukeBadge2x: '2× DOUBLE',
  nukeBadge3x: '3× TRIPLE',
  nukeDamage: (cards, mult, pts) => `${cards} cards × ${mult} = ${pts} pts`,
  nukeDismissHint: 'Tap anywhere to skip',
  sfxOnTitle: 'Nuke SFX: On (click to mute)',
  sfxOffTitle: 'Nuke SFX: Muted (click to unmute)',
  mj: {
    title: 'HK Mahjong',
    defaultTableName: 'Mahjong Night',
    setupTitle: 'New HK Mahjong Table',
    setupSubtitle: 'Set rules and players (first 4 sit E/S/W/N; extras start on the Rail Bench).',
    presetLabel: 'Scoring Preset',
    halfSpicy: 'Half-Spicy',
    halfSpicyDesc: '3F 8/16 · 4F 16/32 · 5F 24/48 · 6F 32/64',
    fullSpicy: 'Full-Spicy',
    fullSpicyDesc: 'Doubles every single fan (2^fan)',
    shooterLabel: 'Discard Rule',
    fullShooter: 'Full Shooter',
    fullShooterDesc: 'Discarder pays full amount alone',
    halfShooter: 'Half Shooter',
    halfShooterDesc: 'Discarder pays half; others split half',
    minFanLabel: 'Starting Fan',
    maxFanLabel: 'Ending Fan (Limit)',
    startingScoreLabel: 'Starting Score (Discard)',
    startingScoreHint: (minFan, discard, selfDrawEach, selfDrawWin) =>
      `${minFan}F: Discard ${discard} · Self-Draw ${selfDrawEach} each (${selfDrawWin} total)`,
    customScorePlaceholder: 'Custom',
    payoutPreviewTitle: 'Score Preview Table',
    payoutTableBtn: 'Payouts',
    colFan: 'Fan',
    colDiscard: 'Discard',
    colSelfDraw: 'Self-Draw (Each → Total)',
    startBadge: 'Start',
    halfShooterBreakdown: (shooter, other) => `S:${shooter} / O:${other}`,
    stakeLabel: 'Stake Scale',
    drawKeepsDealer: 'Draw keeps dealer',
    seatsLabel: 'Seats (E / S / W / N)',
    startTable: 'Start Table',
    windCircle: (wind) => `${wind} Round`,
    dealerTag: 'Dealer',
    streakTag: (n) => `×${n}`,
    handCountMeta: (n) => `${n} hand${n === 1 ? '' : 's'}`,
    addHandBtn: (next) => `Record Hand #${next}`,
    recordHandTitle: (n) => `Record Hand #${n}`,
    winTypes: {
      discard: 'Discard',
      self_draw: 'Self-Draw',
      bao_self_draw: 'Bao (Pay All)',
      draw: 'Draw',
      false_win: 'False Win',
    },
    winnerLabel: 'Winner',
    loserDiscardLabel: 'Discarder',
    loserBaoLabel: 'Responsible Player (Bao)',
    loserFalseWinLabel: 'Offender (False Win)',
    fanLabel: 'Fan',
    fanUnit: (n) => `${n}F`,
    limitBadge: 'Limit',
    fanHelperToggle: 'Fan Helper',
    clearFanHelper: 'Reset',
    previewLabel: 'Payout Preview',
    notePlaceholder: 'Note (optional, e.g. Pure Flush)',
    confirmHand: 'Confirm Hand',
    noHandsYet: 'No hands recorded yet. Tap below to record the first hand.',
    resetHands: 'Reset Hands',
    confirmResetHands: 'Clear all hands?',
    transfersTitle: 'Settlement Transfers',
    allEven: 'Everyone is even — no transfers needed.',
    limitAlert: (name, fan) => `LIMIT HAND! ${name} wins ${fan}F!`,
    seatActionsTitle: 'Seat Settings',
    setAsDealer: 'Set as Dealer',
    winsShort: (n) => `W${n}`,
    selfDrawShort: (n) => `SD${n}`,
    drawHandShort: 'D',
    falseWinShort: 'FW',
    deleteHand: 'Delete hand',
    formatSummary: (preset, shooter, minFan, maxFan) =>
      `${preset} · ${shooter} · ${minFan}–${maxFan}F`,
    benchSubtitle: 'Subbed-out players skip new hands; transfers settle everyone.',
    benchEmpty: 'All 4 seats are full. Add a 5th player below to enable swapping.',
    benchNote: 'First 4 players sit E/S/W/N. Additional players appear on the Rail Bench and can swap in anytime.',
  },
  records: {
    navBtn: 'Records',
    manageAllLink: 'Manage all records',
    pageTitle: 'My Records',
    pageSubtitle: 'View all hosted, saved, and local tables. Filter, manage, or remove hosted games anytime.',
    statTotal: 'Total',
    statHosted: 'Hosted Cloud',
    statLiveEnded: 'Live / Ended',
    statLocal: 'Local Device',
    scopeAll: 'All',
    scopeHosted: 'Hosted',
    scopeSaved: 'Saved',
    scopeLocal: 'Local',
    gameAll: 'All Games',
    statusAll: 'All Status',
    sortNewest: 'Newest',
    sortOldest: 'Oldest',
    sortMostRounds: 'Most Rounds',
    searchPlaceholder: 'Search table, player, or host...',
    bulkManageBtn: 'Bulk Manage',
    doneManagingBtn: 'Done',
    selectAllFiltered: 'Select Shown',
    selectEndedHosted: 'Select Ended Hosted',
    clearSelection: 'Clear',
    selectedSummary: (total, deleteCount, unsaveCount) => {
      const parts: string[] = [];
      if (deleteCount > 0) parts.push(`${deleteCount} permanent delete`);
      if (unsaveCount > 0) parts.push(`${unsaveCount} unsave`);
      return `${total} selected${parts.length > 0 ? ` (${parts.join(' · ')})` : ''}`;
    },
    removeSelectedBtn: (count) => `Remove (${count})`,
    confirmBulkPrompt: (deleteCount, unsaveCount) => {
      if (deleteCount > 0 && unsaveCount > 0) {
        return `Permanently delete ${deleteCount} and unsave ${unsaveCount}?`;
      }
      if (deleteCount > 0) {
        return `Permanently delete ${deleteCount} table${deleteCount === 1 ? '' : 's'}?`;
      }
      return `Remove ${unsaveCount} saved table${unsaveCount === 1 ? '' : 's'}?`;
    },
    bulkSuccessNotice: (count) => `Processed ${count} record${count === 1 ? '' : 's'}`,
    bulkPartialError: (succeeded, failed) => `${succeeded} removed, ${failed} failed (kept selected)`,
    guestBanner: 'Not signed in: showing local device tables only. Sign in to view and manage your cloud records.',
    emptyAll: 'No game records yet. Head back to the Hub to start your first table.',
    emptyFiltered: 'No records match your current filters.',
    resetFilters: 'Reset Filters',
    openBtn: 'Open',
    playersPreviewMore: (n) => `+${n} more`,
  },
  tx: {
    title: "Texas Hold'em",
    defaultTableName: 'Hold’em Night',
    setupTitle: "New Texas Hold'em Table",
    setupSubtitle: 'Set blinds, buy-in chips & cash ratio for automatic rebuy tracking and settlement.',
    blindsLabel: 'Blinds (SB / BB)',
    smallBlindLabel: 'Small Blind',
    bigBlindLabel: 'Big Blind',
    buyInLabel: 'Buy-in Setup',
    buyInChipsLabel: 'Chips per Buy-in',
    buyInCashLabel: 'Cash per Buy-in',
    currencyLabel: 'Unit',
    chipValueHint: (chips, cash, currency, perChip) =>
      `1 buy-in = ${chips} chips / ${currency}${cash} (1 chip ≈ ${currency}${perChip})`,
    initialBuyInToggle: 'Record 1 initial buy-in for each starting player',
    startTable: 'Start Table',
    formatSummary: (sb, bb, chips, cash, currency) =>
      `Blinds ${sb}/${bb} · Buy-in ${chips}/${currency}${cash}`,
    buyInCountMeta: (n) => `${n} buy-in${n === 1 ? '' : 's'}`,
    potTotalLabel: 'Total Pot',
    chipsInPlayLabel: 'Chips Issued',
    countedChipsLabel: 'Counted Chips',
    balanceLabel: 'Chip Check',
    balancedBadge: '✓ Balanced',
    uncountedBadge: (n) => `${n} uncounted`,
    discrepancyBadge: (chips) => `${chips > 0 ? '+' : ''}${chips} chip diff`,
    statusPlaying: 'Playing',
    statusCashedOut: 'Cashed Out',
    plusOneRebuy: '+1 Rebuy',
    rebuyAddedNotice: (name, cash, currency) => `Added ${currency}${cash} rebuy for ${name}`,
    buyInsShort: (count, chips, cash, currency) => `${count}× · ${chips} (${currency}${cash})`,
    finalChipsLabel: 'Final Chips',
    cashOutBtn: 'Cash Out',
    reenterBtn: 'Re-enter',
    reenterWithBuyIn: 'Re-enter + 1 Buy-in',
    reenterNoBuyIn: 'Return without buy-in',
    netLabel: 'Net',
    playerModalTitle: 'Player Stack & Rebuy',
    customRebuyTitle: 'Custom Rebuy',
    rebuyChipsLabel: 'Chips',
    rebuyCashLabel: 'Cash',
    rebuyNotePlaceholder: 'Note (optional)',
    addRebuyBtn: 'Add Rebuy',
    clearChipsBtn: 'Clear Stack',
    ledgerTitle: 'Buy-in / Rebuy Ledger',
    noEntriesYet: 'No buy-ins recorded yet.',
    entryBuyIn: 'Buy-in',
    entryRebuy: 'Rebuy',
    deleteEntry: 'Delete entry',
    transfersTitle: 'Settlement Transfers',
    transfersWarningUncounted: (n) =>
      `${n} player${n === 1 ? '' : 's'} still uncounted — transfers reflect counted stacks only.`,
    transfersWarningMismatch: (chips, cash, currency) =>
      `Warning: counted chips differ by ${chips > 0 ? '+' : ''}${chips} (${cash > 0 ? '+' : ''}${currency}${cash}). Recount before paying out.`,
    allEven: 'Everyone counted is even — no transfers needed.',
    noCountedPlayers: 'Enter remaining chips to generate settlement transfers.',
    addPlayerInitialBuyIn: 'Include 1 buy-in',
    viewPlayTable: 'Play Table',
    viewLedger: 'Ledger',
    playTableToggleAria: 'Toggle Play Table view',
    handLabel: (n) => `Hand #${n}`,
    nextHandBtn: 'Next Hand',
    prevHandBtn: 'Prev',
    swapSeatsBtn: 'Swap Seats',
    cancelSwapBtn: 'Cancel Swap',
    shuffleSeatsBtn: 'Shuffle Seats',
    confirmShuffle: 'Shuffle all seats?',
    seatNumber: (n) => `#${n}`,
    dealerBadge: 'D',
    sbBadge: 'SB',
    bbBadge: 'BB',
    utgBadge: 'UTG',
    setDealerBtn: 'Set Dealer (D)',
    swapWithOtherBtn: 'Swap Seat',
    managePlayerBtn: 'Manage',
    swapPickFirst: 'Tap the first player to swap',
    swapPickSecond: (name) => `Tap a seat to swap with ${name}`,
    swappedNotice: (a, b) => `Swapped seats: ${a} ↔ ${b}`,
    shuffledNotice: 'Seats shuffled randomly',
    dealerMovedNotice: (name) => `Dealer (D) moved to ${name}`,
    tapSeatHint: 'Tap any seat to quick-rebuy, move Dealer, or manage stack',
    headsUpNote: 'Heads-up: Dealer posts SB (D·SB)',
  },
};

const TRANSLATIONS: Record<Lang, Translations> = { zh: ZH, en: EN };
const LANG_STORAGE_KEY = 'bigtwo:lang';

export function getInitialLang(): Lang {
  try {
    const stored = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (stored === 'en' || stored === 'zh') return stored;
  } catch {
    // Ignore storage access errors.
  }
  return 'zh';
}

interface I18nContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: Translations;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => getInitialLang());
  const t = TRANSLATIONS[lang];

  useEffect(() => {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage access errors.
    }
    document.documentElement.lang = lang === 'zh' ? 'zh-HK' : 'en';
    document.title = t.docTitle;
  }, [lang, t.docTitle]);

  return (
    <I18nContext.Provider value={{ lang, setLang, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return ctx;
}
