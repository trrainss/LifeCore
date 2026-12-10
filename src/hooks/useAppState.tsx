import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createLocalStore, LOCAL_STATE_KEY, type LocalStore } from "../lib/localState";
export { currentStreak } from "../lib/localState";

type AppStateContext = { state: ReturnType<LocalStore["getSnapshot"]>["state"] } & LocalStore["actions"];
const Ctx = createContext<AppStateContext | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => {
    try { return createLocalStore(window.localStorage); }
    catch { return createLocalStore(null); }
  });
  const { state, error } = useSyncExternalStore(store.subscribe, store.getSnapshot);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === LOCAL_STATE_KEY || event.key === null) void store.actions.reload();
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [store]);

  return (
    <Ctx.Provider value={{ state, ...store.actions }}>
      {error && <div role="alert" className="fixed bottom-4 right-4 z-50 max-w-md rounded-lg border border-core-bad/20 bg-white p-4 text-sm text-core-bad shadow-lg">{error}</div>}
      {children}
    </Ctx.Provider>
  );
}

export function useAppState() {
  const context = useContext(Ctx);
  if (!context) throw new Error("useAppState must be used within AppStateProvider");
  return context;
}
