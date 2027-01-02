import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AssetDocument,
  AssetKind,
  AssetPayloadByKind,
  DbProvider,
  WorkspaceDocument,
} from '../../../shared/spinwheel/assets';
import {
  deleteAsset,
  fetchAssets,
  fetchWorkspace,
  normalizeWorkspaceId,
  saveAsset,
  saveWorkspace,
} from '../lib/dbClient';

function getInitialWorkspaceId(): string {
  if (typeof window !== 'undefined') {
    const fromUrl = new URLSearchParams(window.location.search).get('db');
    if (fromUrl) return normalizeWorkspaceId(fromUrl);
  }
  return 'default';
}

export interface UseCloudDbOptions {
  skipInitialWorkspaceHydration?: boolean;
  onHydrateWorkspace: (doc: WorkspaceDocument) => void;
}

export function useCloudDb({
  skipInitialWorkspaceHydration = false,
  onHydrateWorkspace,
}: UseCloudDbOptions) {
  const [workspaceId, setWorkspaceIdState] = useState<string>(getInitialWorkspaceId);
  const [provider, setProvider] = useState<DbProvider>('offline-cache');
  const [syncStatus, setSyncStatus] = useState<
    'idle' | 'syncing' | 'saved' | 'offline'
  >('idle');
  const [assets, setAssets] = useState<AssetDocument[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const onHydrateRef = useRef(onHydrateWorkspace);
  onHydrateRef.current = onHydrateWorkspace;
  const skipNextHydrationRef = useRef(skipInitialWorkspaceHydration);
  const saveTimerRef = useRef<number | null>(null);

  const refreshAll = useCallback(async (targetWorkspaceId: string) => {
    setSyncStatus('syncing');
    setDbError(null);
    try {
      const [wsRes, assetsRes] = await Promise.all([
        fetchWorkspace(targetWorkspaceId),
        fetchAssets(targetWorkspaceId),
      ]);
      setProvider(wsRes.provider);
      setAssets(assetsRes.assets);
      setSyncStatus('saved');
      setLastSyncedAt(wsRes.workspace?.updatedAt ?? Date.now());

      if (wsRes.workspace && !skipNextHydrationRef.current) {
        onHydrateRef.current(wsRes.workspace);
      }
      skipNextHydrationRef.current = false;
    } catch (err) {
      setProvider('offline-cache');
      setSyncStatus('offline');
      setDbError(
        err instanceof Error ? err.message : 'Unable to reach NoSQL DB endpoint.'
      );
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    void refreshAll(workspaceId);
  }, [workspaceId, refreshAll]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const switchWorkspace = useCallback((nextId: string) => {
    const normalized = normalizeWorkspaceId(nextId);
    skipNextHydrationRef.current = false;
    setHydrated(false);
    setWorkspaceIdState(normalized);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (normalized === 'default') {
        url.searchParams.delete('db');
      } else {
        url.searchParams.set('db', normalized);
      }
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const syncWorkspaceNow = useCallback(
    async (doc: Omit<WorkspaceDocument, 'workspaceId' | 'updatedAt'>) => {
      setSyncStatus('syncing');
      setDbError(null);
      try {
        const res = await saveWorkspace({
          ...doc,
          workspaceId,
          updatedAt: Date.now(),
        });
        setProvider(res.provider);
        setSyncStatus('saved');
        setLastSyncedAt(res.workspace?.updatedAt ?? Date.now());
        return true;
      } catch (err) {
        setProvider('offline-cache');
        setSyncStatus('offline');
        setDbError(
          err instanceof Error ? err.message : 'Failed to sync workspace to DB.'
        );
        return false;
      }
    },
    [workspaceId]
  );

  const scheduleWorkspaceSync = useCallback(
    (doc: Omit<WorkspaceDocument, 'workspaceId' | 'updatedAt'>) => {
      if (!hydrated) return;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        void syncWorkspaceNow(doc);
      }, 650);
    },
    [hydrated, syncWorkspaceNow]
  );

  const saveAssetToDb = useCallback(
    async <K extends AssetKind>(input: {
      id?: string;
      kind: K;
      name: string;
      payload: AssetPayloadByKind[K];
    }): Promise<AssetDocument<K> | null> => {
      setSyncStatus('syncing');
      setDbError(null);
      try {
        const res = await saveAsset(workspaceId, input);
        setProvider(res.provider);
        setSyncStatus('saved');
        setLastSyncedAt(Date.now());
        setAssets((prev) => {
          const without = prev.filter((item) => item.id !== res.asset.id);
          return [res.asset, ...without];
        });
        return res.asset as AssetDocument<K>;
      } catch (err) {
        setSyncStatus('offline');
        setDbError(
          err instanceof Error ? err.message : 'Failed to save asset to DB.'
        );
        return null;
      }
    },
    [workspaceId]
  );

  const deleteAssetFromDb = useCallback(
    async (assetId: string): Promise<boolean> => {
      setSyncStatus('syncing');
      setDbError(null);
      try {
        const res = await deleteAsset(workspaceId, assetId);
        setProvider(res.provider);
        setSyncStatus('saved');
        setLastSyncedAt(Date.now());
        setAssets((prev) => prev.filter((item) => item.id !== assetId));
        return true;
      } catch (err) {
        setSyncStatus('offline');
        setDbError(
          err instanceof Error ? err.message : 'Failed to delete asset from DB.'
        );
        return false;
      }
    },
    [workspaceId]
  );

  return {
    workspaceId,
    provider,
    syncStatus,
    assets,
    lastSyncedAt,
    dbError,
    hydrated,
    switchWorkspace,
    refreshAll: () => refreshAll(workspaceId),
    syncWorkspaceNow,
    scheduleWorkspaceSync,
    saveAssetToDb,
    deleteAssetFromDb,
  };
}
