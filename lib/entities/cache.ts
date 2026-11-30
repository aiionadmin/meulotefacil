"use client";

import { useSyncExternalStore } from "react";

/** Cache leve: bump de versão invalida hooks do EntityPicker. */
let version = 0;
const listeners = new Set<() => void>();

export function invalidateEntities(kind?: string) {
  version += 1;
  void kind;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function getSnapshot() {
  return version;
}

export function useEntitiesVersion() {
  return useSyncExternalStore(subscribe, getSnapshot, () => 0);
}
