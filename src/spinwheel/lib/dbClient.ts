import type {
  AssetDocument,
  AssetKind,
  AssetMutationApiResponse,
  AssetPayloadByKind,
  AssetsListApiResponse,
  DbProvider,
  MediaAssetPayload,
  WorkspaceApiResponse,
  WorkspaceDocument,
} from '../../../shared/spinwheel/assets';

export function normalizeWorkspaceId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 40);
  return cleaned || 'default';
}

export async function fetchWorkspace(
  workspaceId: string
): Promise<WorkspaceApiResponse> {
  const id = normalizeWorkspaceId(workspaceId);
  const res = await fetch(`/api/spinwheel/workspace?workspace=${encodeURIComponent(id)}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as WorkspaceApiResponse;
}

export async function saveWorkspace(
  workspace: WorkspaceDocument
): Promise<WorkspaceApiResponse> {
  const id = normalizeWorkspaceId(workspace.workspaceId);
  const res = await fetch(`/api/spinwheel/workspace?workspace=${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ ...workspace, workspaceId: id }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as WorkspaceApiResponse;
}

export async function fetchAssets(
  workspaceId: string,
  kind?: AssetKind
): Promise<AssetsListApiResponse> {
  const id = normalizeWorkspaceId(workspaceId);
  const params = new URLSearchParams({ workspace: id });
  if (kind) params.set('kind', kind);

  const res = await fetch(`/api/spinwheel/assets?${params.toString()}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as AssetsListApiResponse;
}

export async function saveAsset<K extends AssetKind>(
  workspaceId: string,
  input: {
    id?: string;
    kind: K;
    name: string;
    payload: AssetPayloadByKind[K];
  }
): Promise<AssetMutationApiResponse> {
  const id = normalizeWorkspaceId(workspaceId);
  const res = await fetch(`/api/spinwheel/assets?workspace=${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as AssetMutationApiResponse;
}

export async function deleteAsset(
  workspaceId: string,
  assetId: string
): Promise<{ ok: true; provider: DbProvider; deleted: boolean; id: string }> {
  const id = normalizeWorkspaceId(workspaceId);
  const params = new URLSearchParams({ workspace: id, id: assetId });
  const res = await fetch(`/api/spinwheel/assets?${params.toString()}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as {
    ok: true;
    provider: DbProvider;
    deleted: boolean;
    id: string;
  };
}

/**
 * Compresses an uploaded image file to a lightweight square/bounded WebP/PNG
 * Data URL (<= 160 KB) suitable for direct storage inside our lightweight NoSQL DB.
 */
export async function compressImageToMediaPayload(
  file: File,
  role: MediaAssetPayload['role']
): Promise<MediaAssetPayload> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (PNG, JPG, WebP, or SVG).');
  }

  // Keep tiny SVG files directly if <= 40 KB
  if (file.type === 'image/svg+xml' && file.size <= 40_000) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read SVG file.'));
      reader.readAsDataURL(file);
    });
    return {
      dataUrl,
      mimeType: 'image/svg+xml',
      role,
      sizeBytes: dataUrl.length,
    };
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = bitmapUrl;
    });

    const maxDim = role === 'header-logo' ? 160 : 220;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP for compact NoSQL size, fallback to PNG
    let dataUrl = canvas.toDataURL('image/webp', 0.85);
    let mimeType = 'image/webp';
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/png');
      mimeType = 'image/png';
    }

    if (dataUrl.length > 220_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.78);
      mimeType = 'image/jpeg';
    }

    return {
      dataUrl,
      mimeType,
      role,
      sizeBytes: dataUrl.length,
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function isMediaAsset(
  doc: AssetDocument
): doc is AssetDocument<'media'> {
  return doc.kind === 'media';
}
