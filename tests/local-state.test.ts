import { test } from "node:test";
import assert from "node:assert/strict";
import { createLocalStore, LOCAL_STATE_KEY } from "../src/lib/localState.ts";
import { today } from "../src/utils/dates.ts";

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
}

test("guest data across all modules survives a new app instance", async () => {
  const storage = memoryStorage();
  const store = createLocalStore(storage);
  const a = store.actions;
  await Promise.all([
    a.addHabit({ name: "Чтение", icon: "book", color: "#123456", targetPerWeek: 5 }),
    a.addTask({ title: "Проверка", priority: "high", due: today() }),
    a.addAntiHabit({ name: "Без сахара", icon: "shield", color: "#123456" }),
    a.addTransaction({ type: "expense", amount: 12.5, category: "Продукты", date: today(), note: "Магазин" }),
    a.updateSettings({ userName: "Тест", dailyWaterGoal: 10 }),
  ]);
  const state = store.getSnapshot().state;
  await a.toggleHabit(state.habits[0].id);
  await a.toggleTask(state.tasks[0].id);
  await a.addFocusTime(state.tasks[0].id, 25);
  await a.checkAntiHabit(state.antiHabits[0].id);
  await a.logHealth({ sleepHours: 8, waterGlasses: 4, steps: 1000, mood: 3 });
  await a.logHealth({ sleepHours: 7, waterGlasses: 5, steps: 2000, mood: 4 });
  const restored = createLocalStore(storage).getSnapshot();
  assert.equal(restored.error, null);
  assert.deepEqual(restored.state, store.getSnapshot().state);
  assert.deepEqual(restored.state.habits[0].completions, [today()]);
  assert.equal(restored.state.tasks[0].done, true);
  assert.equal(restored.state.tasks[0].spentMin, 25);
  assert.equal(restored.state.antiHabits[0].record, 1);
  assert.equal(restored.state.transactions[0].amount, 12.5);
  assert.equal(restored.state.health.length, 1);
  assert.equal(restored.state.health[0].steps, 2000);
  assert.equal(restored.state.settings.userName, "Тест");
});

test("repeated daily check-ins do not duplicate dates; relapse clears today's clean mark", async () => {
  const store = createLocalStore(memoryStorage());
  await store.actions.addAntiHabit({ name: "Тест", icon: "shield", color: "red" });
  const id = store.getSnapshot().state.antiHabits[0].id;
  await store.actions.checkAntiHabit(id);
  await store.actions.checkAntiHabit(id);
  assert.deepEqual(store.getSnapshot().state.antiHabits[0].cleanDays, [today()]);
  await store.actions.relapseAntiHabit(id);
  await store.actions.relapseAntiHabit(id);
  assert.deepEqual(store.getSnapshot().state.antiHabits[0].relapses, [today()]);
  assert.deepEqual(store.getSnapshot().state.antiHabits[0].cleanDays, []);
});

test("reset clears guest records but retains profile and unrelated browser data", async () => {
  const storage = memoryStorage();
  storage.setItem("other-app", "keep");
  const store = createLocalStore(storage);
  await store.actions.updateSettings({ userName: "Имя" });
  await store.actions.addTask({ title: "Удалить", priority: "low", due: today() });
  await store.actions.resetData();
  assert.equal(createLocalStore(storage).getSnapshot().state.tasks.length, 0);
  assert.equal(store.getSnapshot().state.settings.userName, "Имя");
  assert.equal(storage.getItem("other-app"), "keep");
});

test("another browser store is isolated, while reload reads changes from another tab", async () => {
  const storage = memoryStorage();
  const first = createLocalStore(storage);
  const tab = createLocalStore(storage);
  await first.actions.addTask({ title: "Shared", priority: "low", due: today() });
  await tab.actions.reload();
  assert.equal(tab.getSnapshot().state.tasks.length, 1);
  assert.equal(createLocalStore(memoryStorage()).getSnapshot().state.tasks.length, 0);
});

test("corrupt saved data is reported without modifying it on load", () => {
  const storage = memoryStorage();
  storage.setItem(LOCAL_STATE_KEY, "broken JSON");
  assert.ok(createLocalStore(storage).getSnapshot().error);
  assert.equal(storage.getItem(LOCAL_STATE_KEY), "broken JSON");
  storage.setItem(LOCAL_STATE_KEY, JSON.stringify({ version: 1, state: { tasks: [] } }));
  assert.ok(createLocalStore(storage).getSnapshot().error);
});

test("storage failure keeps current-session changes and reports unsaved data", async () => {
  const store = createLocalStore({ getItem: () => null, setItem: () => { throw new Error("quota"); } });
  await store.actions.addTask({ title: "Still visible", priority: "low", due: today() });
  assert.equal(store.getSnapshot().state.tasks.length, 1);
  assert.ok(store.getSnapshot().error);
});
