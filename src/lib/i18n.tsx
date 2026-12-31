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
  recentTablesTitle: string;
  resumeTable: string;
  catalog: Record<GameSlug, { name: string; subtitle: string; tags: string[] }>;
  storageUpstash: string;
  storageMemory: string;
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
}

const ZH: Translations = {
  docTitle: '鋤大Dee',
  appTitle: '鋤大Dee',
  hubTitle: '啤牌記分大廳',
  hubSubtitle: '揀一款遊戲開枱記分，之後可以陸續加更多遊戲。',
  backToHub: '大廳',
  backToHubTitle: '返回遊戲大廳',
  playableBadge: '可開枱',
  comingSoonBadge: '即將推出',
  openTable: '入枱記分',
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
      subtitle: '計番、自摸、包自摸與拉踢記分',
      tags: ['籌備中'],
    },
    'texas-holdem': {
      name: '德州撲克',
      subtitle: '籌碼買入、補碼 (Rebuy) 同埋單找數記分',
      tags: ['籌備中'],
    },
  },
  storageUpstash: 'Upstash Redis',
  storageMemory: '本地暫存',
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
    if (!rules.enabled) return '唔計炒 (1×)';
    const dbl = `雙炒 ≥${rules.doubleAt}隻 (2×)`;
    if (rules.tripleAt === null) return dbl;
    return `${dbl} · 三炒 ≥${rules.tripleAt}隻 (3×)`;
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
      subtitle: 'Fan calculator, self-draw & payout tracking',
      tags: ['Planned'],
    },
    'texas-holdem': {
      name: "Texas Hold'em",
      subtitle: 'Buy-ins, rebuys, chip stacks & cash-out settlement',
      tags: ['Planned'],
    },
  },
  storageUpstash: 'Upstash Redis',
  storageMemory: 'Local Memory',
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
    if (!rules.enabled) return 'Raw (1×)';
    const dbl = `2× ≥${rules.doubleAt}`;
    if (rules.tripleAt === null) return dbl;
    return `${dbl} · 3× ≥${rules.tripleAt}`;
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
