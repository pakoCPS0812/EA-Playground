import type {
  AppMode,
  DrawSessionState,
  SpinHistoryItem,
  ThemeMode,
  WheelConfig,
} from './wheel.js';

export type DbProvider = 'upstash-redis' | 'local-nosql-dev' | 'offline-cache';

export type AssetKind =
  | 'wheel'
  | 'draw-session'
  | 'palette'
  | 'media'
  | 'history';

export interface CustomPalettePayload {
  colors: string[];
  description?: string;
}

export interface MediaAssetPayload {
  /** Data URL (compressed WebP/PNG/SVG) stored directly in the lightweight NoSQL doc */
  dataUrl: string;
  mimeType: string;
  role: 'header-logo' | 'wheel-badge';
  sizeBytes: number;
}

export interface HistoryAssetPayload {
  items: SpinHistoryItem[];
}

export type AssetPayloadByKind = {
  wheel: WheelConfig;
  'draw-session': DrawSessionState;
  palette: CustomPalettePayload;
  media: MediaAssetPayload;
  history: HistoryAssetPayload;
};

export interface AssetDocument<K extends AssetKind = AssetKind> {
  id: string;
  workspaceId: string;
  kind: K;
  name: string;
  createdAt: number;
  updatedAt: number;
  payload: AssetPayloadByKind[K];
}

export interface WorkspaceDocument {
  workspaceId: string;
  updatedAt: number;
  theme: ThemeMode;
  mode: AppMode;
  config: WheelConfig;
  drawSession: DrawSessionState;
  history: SpinHistoryItem[];
  /** Optional DB-stored media asset IDs currently applied to the UI */
  activeHeaderLogoAssetId?: string | null;
  activeWheelBadgeAssetId?: string | null;
  /** Optional custom palette colors currently active (overrides preset palette when set) */
  activeCustomPaletteColors?: string[] | null;
}

export interface WorkspaceApiResponse {
  ok: true;
  provider: DbProvider;
  workspace: WorkspaceDocument | null;
}

export interface AssetsListApiResponse {
  ok: true;
  provider: DbProvider;
  assets: AssetDocument[];
}

export interface AssetMutationApiResponse {
  ok: true;
  provider: DbProvider;
  asset: AssetDocument;
}
