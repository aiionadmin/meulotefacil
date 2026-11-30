"use client";

import { useEffect, useRef } from "react";
import { isDevSeedAllowed } from "@/lib/runtime/demo-mode";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { DEMO_ORG_ID, type StoreKey } from "./store-keys";
import { loadSnapshot, saveSnapshot } from "./snapshots";
import { mergeTableOverlay } from "./load-from-tables";

/**
 * Hidrata o store.
 *
 * - `sourceOfTruth: "tables"` (Etapa 9): lê tabelas; não grava `store_snapshots`.
 *   Snapshot só entra se as tabelas vierem vazias (fallback). Sem localStorage.
 * - `sourceOfTruth: "snapshot"` (padrão): snapshot + overlay de tabelas; debounced save.
 * - Store `ui` / prefs: continua em snapshot (não é dado de negócio).
 */
export function useStorePersist<T extends object>(opts: {
  storeKey: StoreKey;
  ready: boolean;
  setReady: (v: boolean) => void;
  state: T;
  setState: (next: T) => void;
  seed: () => T;
  orgId?: string;
  merge?: (seed: T, saved: T) => T;
  /** Leitura preferencial das tabelas relacionais (overlay parcial). */
  loadTables?: (orgId: string) => Promise<Partial<T> | null>;
  /**
   * `"tables"` = negócio nas tabelas (não persiste snapshot quando Supabase ok).
   * `"snapshot"` = legado / residuals / prefs.
   */
  sourceOfTruth?: "tables" | "snapshot";
}) {
  const {
    storeKey,
    ready,
    setReady,
    state,
    setState,
    seed,
    orgId = DEMO_ORG_ID,
    merge = (_s, saved) => saved,
    loadTables,
    sourceOfTruth = "snapshot",
  } = opts;

  const bootstrapped = useRef(false);
  const skipNextSave = useRef(true);
  const tablesLive = useRef(false);

  const tablesMode =
    sourceOfTruth === "tables" && isSupabaseConfigured() && !!loadTables;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const seedState = seed();
      let next: T = seedState;
      let fromTables: Partial<T> | null = null;

      if (loadTables) {
        try {
          fromTables = await loadTables(orgId);
        } catch (e) {
          console.warn(
            "[persist] loadTables falhou",
            storeKey,
            e instanceof Error ? e.message : e
          );
        }
      }

      const tablesHaveRows =
        !!fromTables &&
        Object.values(fromTables).some((v) =>
          Array.isArray(v) ? v.length > 0 : v != null
        );

      if (tablesMode && tablesHaveRows && fromTables) {
        next = mergeTableOverlay(seedState, fromTables);
        tablesLive.current = true;
      } else {
        const saved = await loadSnapshot<T>(storeKey, orgId);
        if (saved) {
          next = merge(seedState, saved);
        } else if (isDevSeedAllowed()) {
          next = seedState;
          if (!tablesMode) {
            await saveSnapshot(storeKey, next, orgId);
          }
        } else {
          next = seedState;
        }
        if (fromTables) {
          next = mergeTableOverlay(next, fromTables);
          if (tablesHaveRows) tablesLive.current = true;
        }
      }

      if (cancelled) return;
      setState(next);
      skipNextSave.current = true;
      bootstrapped.current = true;
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bootstrap once
  }, [storeKey, orgId]);

  useEffect(() => {
    if (!ready || !bootstrapped.current) return;
    if (skipNextSave.current) {
      skipNextSave.current = false;
      return;
    }
    // Etapa 9 — domínio com tabelas vivas não regrava store_snapshots
    if (tablesMode && tablesLive.current) return;
    if (tablesMode && isSupabaseConfigured()) return;

    const t = window.setTimeout(() => {
      void saveSnapshot(storeKey, state, orgId);
    }, 400);
    return () => window.clearTimeout(t);
  }, [state, ready, storeKey, orgId, tablesMode]);
}
