import type { AppState, Settings, TaskPriority, TxCategory, HealthLog } from "../types";
import { addDays, today } from "../utils/dates.ts";

export const LOCAL_STATE_KEY = "lifecore.guest.v1";
type LocalStorage = Pick<Storage, "getItem" | "setItem">;
type Snapshot = { state: AppState; error: string | null };

export function emptyState(): AppState {
  return {
    habits: [], antiHabits: [], tasks: [], transactions: [], health: [],
    settings: { userName: "Друг", dailyWaterGoal: 8, dailyStepsGoal: 10000, sleepGoal: 8 },
  };
}

function validState(value: unknown): value is AppState {
  if (!value || typeof value !== "object") return false;
  const s = value as AppState;
  const dates = (v: unknown) => Array.isArray(v) && v.every(d => typeof d === "string");
  const text = (v: unknown) => typeof v === "string";
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  return !!s.settings && text(s.settings.userName)
    && [s.settings.dailyWaterGoal, s.settings.dailyStepsGoal, s.settings.sleepGoal].every(v => num(v) && v > 0)
    && Array.isArray(s.habits) && s.habits.every(h => h && text(h.id) && text(h.name) && text(h.icon) && text(h.color) && num(h.targetPerWeek) && h.targetPerWeek > 0 && dates(h.completions))
    && Array.isArray(s.antiHabits) && s.antiHabits.every(h => h && text(h.id) && text(h.name) && text(h.icon) && text(h.color) && num(h.record) && dates(h.cleanDays) && dates(h.relapses))
    && Array.isArray(s.tasks) && s.tasks.every(t => t && text(t.id) && text(t.title) && text(t.due) && ["low", "medium", "high"].includes(t.priority) && typeof t.done === "boolean" && num(t.estimateMin) && num(t.spentMin))
    && Array.isArray(s.transactions) && s.transactions.every(t => t && text(t.id) && ["income", "expense"].includes(t.type) && num(t.amount) && text(t.category) && text(t.date) && text(t.note))
    && Array.isArray(s.health) && s.health.every(h => h && text(h.date) && [h.sleepHours, h.waterGlasses, h.steps, h.mood].every(num) && h.mood >= 1 && h.mood <= 5);
}

export function currentStreak(cleanDays: string[], relapses: string[] = []): number {
  const clean = new Set(cleanDays);
  const relapse = new Set(relapses);
  let date = today();
  if (!clean.has(date) && !relapse.has(date)) date = addDays(date, -1);
  let count = 0;
  while (clean.has(date) && !relapse.has(date)) { count++; date = addDays(date, -1); }
  return count;
}

export function createLocalStore(storage: LocalStorage | null) {
  const listeners = new Set<() => void>();
  const read = (): Snapshot => {
    try {
      if (!storage) throw new Error("storage unavailable");
      const saved = storage.getItem(LOCAL_STATE_KEY);
      if (!saved) return { state: emptyState(), error: null };
      const parsed = JSON.parse(saved);
      if (parsed.version !== 1 || !validState(parsed.state)) throw new Error("invalid saved data");
      return { state: parsed.state, error: null };
    } catch {
      return { state: emptyState(), error: "Не удалось прочитать данные браузера. Сохранённая копия не изменена." };
    }
  };
  let snapshot = read();
  const notify = () => listeners.forEach(fn => fn());
  const change = async (update: (state: AppState) => AppState) => {
    const state = update(snapshot.state);
    let error = null;
    try {
      if (!storage) throw new Error("storage unavailable");
      storage.setItem(LOCAL_STATE_KEY, JSON.stringify({ version: 1, state }));
    } catch {
      error = "Не удалось сохранить данные в браузере. Изменения доступны до закрытия страницы. Проверьте свободное место и разрешение на хранение данных сайта.";
    }
    snapshot = { state, error };
    notify();
  };
  const id = () => crypto.randomUUID();
  const actions = {
    reload: async () => { snapshot = read(); notify(); },
    toggleHabit: (habitId: string, date = today()) => change(s => ({ ...s, habits: s.habits.map(h => h.id !== habitId ? h : { ...h, completions: h.completions.includes(date) ? h.completions.filter(d => d !== date) : [...h.completions, date] }) })),
    addHabit: (habit: { name: string; icon: string; color: string; targetPerWeek: number }) => change(s => ({ ...s, habits: [...s.habits, { ...habit, id: id(), completions: [] }] })),
    removeHabit: (habitId: string) => change(s => ({ ...s, habits: s.habits.filter(h => h.id !== habitId) })),
    addAntiHabit: (habit: { name: string; icon: string; color: string }) => change(s => ({ ...s, antiHabits: [...s.antiHabits, { ...habit, id: id(), cleanDays: [], relapses: [], record: 0 }] })),
    removeAntiHabit: (habitId: string) => change(s => ({ ...s, antiHabits: s.antiHabits.filter(h => h.id !== habitId) })),
    checkAntiHabit: (habitId: string) => change(s => ({ ...s, antiHabits: s.antiHabits.map(h => {
      if (h.id !== habitId) return h;
      const date = today();
      const cleanDays = h.cleanDays.includes(date) ? h.cleanDays : [...h.cleanDays, date];
      const relapses = h.relapses.filter(d => d !== date);
      return { ...h, cleanDays, relapses, record: Math.max(h.record, currentStreak(cleanDays, relapses)) };
    }) })),
    relapseAntiHabit: (habitId: string) => change(s => ({ ...s, antiHabits: s.antiHabits.map(h => h.id !== habitId ? h : { ...h, cleanDays: h.cleanDays.filter(d => d !== today()), relapses: h.relapses.includes(today()) ? h.relapses : [...h.relapses, today()] }) })),
    addTask: (task: { title: string; priority: string; due: string; estimateMin?: number }) => change(s => ({ ...s, tasks: [{ ...task, id: id(), priority: (["low", "medium", "high"].includes(task.priority) ? task.priority : "medium") as TaskPriority, done: false, estimateMin: task.estimateMin ?? 30, spentMin: 0 }, ...s.tasks] })),
    toggleTask: (taskId: string) => change(s => ({ ...s, tasks: s.tasks.map(t => t.id !== taskId ? t : { ...t, done: !t.done }) })),
    removeTask: (taskId: string) => change(s => ({ ...s, tasks: s.tasks.filter(t => t.id !== taskId) })),
    addFocusTime: (taskId: string, minutes: number) => change(s => ({ ...s, tasks: s.tasks.map(t => t.id !== taskId ? t : { ...t, spentMin: t.spentMin + Math.max(0, minutes) }) })),
    addTransaction: (tx: { type: string; amount: number; category: string; date: string; note: string }) => change(s => ({ ...s, transactions: [{ ...tx, id: id(), type: tx.type === "income" ? "income" as const : "expense" as const, category: tx.category as TxCategory }, ...s.transactions].sort((a, b) => b.date.localeCompare(a.date)) })),
    removeTransaction: (txId: string) => change(s => ({ ...s, transactions: s.transactions.filter(t => t.id !== txId) })),
    logHealth: (log: { sleepHours: number; waterGlasses: number; steps: number; mood: number }) => change(s => ({ ...s, health: [...s.health.filter(h => h.date !== today()), { ...log, date: today(), mood: Math.min(5, Math.max(1, Math.round(log.mood))) as HealthLog["mood"] }].sort((a, b) => a.date.localeCompare(b.date)) })),
    updateSettings: (patch: Partial<Settings>) => change(s => ({ ...s, settings: { ...s.settings, ...patch } })),
    resetData: () => change(s => ({ ...emptyState(), settings: s.settings })),
  };
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    actions,
  };
}

export type LocalStore = ReturnType<typeof createLocalStore>;
