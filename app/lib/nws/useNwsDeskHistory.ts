import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import type { NwsDesk, NwsDeskProduct } from './useNwsDesk';

type Snapshot = {
  officeId: string;
  issuedAt: string;
  products: {
    afd: NwsDeskProduct;
    hwo: NwsDeskProduct | null;
  };
};

type StoredHistory = {
  latest: Snapshot;
  previous: Snapshot | null;
};

const HISTORY_VERSION = 'v1';

function storageKey(officeId: string) {
  return `omniwx:nws-desk-history:${HISTORY_VERSION}:${officeId}`;
}

function snapshotFromDesk(desk: NwsDesk): Snapshot | null {
  const officeId = desk.office.id?.trim();
  const afd = desk.products.afd;
  const issuedAt = afd?.issuedAt ?? desk.updatedAt;
  if (!officeId || !afd?.text || !issuedAt || !Number.isFinite(Date.parse(issuedAt))) return null;
  return { officeId, issuedAt, products: { afd, hwo: desk.products.hwo } };
}

function isEarlier(left: Snapshot | null, right: Snapshot) {
  return Boolean(left && Date.parse(left.issuedAt) < Date.parse(right.issuedAt));
}

/** Stores only the two latest dated source products for the current NWS office. */
export function useNwsDeskHistory(desk: NwsDesk | null) {
  const [previous, setPrevious] = useState<Snapshot | null>(null);

  useEffect(() => {
    const current = desk ? snapshotFromDesk(desk) : null;
    if (!current) {
      setPrevious(null);
      return;
    }

    let cancelled = false;
    AsyncStorage.getItem(storageKey(current.officeId))
      .then((raw) => {
        let stored: StoredHistory | null = null;
        try {
          stored = raw ? JSON.parse(raw) as StoredHistory : null;
        } catch {
          stored = null;
        }

        const latest = stored?.latest;
        const latestIsCurrent = latest?.issuedAt === current.issuedAt;
        const nextPrevious = latestIsCurrent
          ? (isEarlier(stored?.previous ?? null, current) ? stored?.previous ?? null : null)
          : (isEarlier(latest ?? null, current) ? latest ?? null : null);
        if (!cancelled) setPrevious(nextPrevious);

        const next: StoredHistory = latestIsCurrent
          ? { latest: current, previous: stored?.previous ?? null }
          : { latest: current, previous: isEarlier(latest ?? null, current) ? latest ?? null : null };
        return AsyncStorage.setItem(storageKey(current.officeId), JSON.stringify(next));
      })
      .catch(() => {
        if (!cancelled) setPrevious(null);
      });

    return () => {
      cancelled = true;
    };
  }, [desk?.office.id, desk?.products.afd?.issuedAt, desk?.products.afd?.text]);

  return previous;
}
