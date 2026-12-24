import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

// Exercise the actual lifecycle, menu, toolbar, shortcuts and selection code.
// Replace only dependencies that require the native Zotero runtime.
async function load(entry, stubs) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
    plugins: [
      {
        name: "stub-native-dependencies",
        setup(b) {
          b.onResolve({ filter: /.*/ }, (args) => {
            const stub = Object.keys(stubs).find((key) =>
              args.path.endsWith(key),
            );
            if (stub) return { path: stub, namespace: "stub" };
          });
          b.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({
            contents: stubs[args.path],
            loader: "js",
          }));
        },
      },
    ],
  });
  const mod = { exports: {} };
  new Function("module", "exports", result.outputFiles[0].text)(
    mod,
    mod.exports,
  );
  return mod.exports;
}

function treeNode(doc, id = "") {
  const children = [];
  return {
    id,
    children,
    ownerDocument: doc,
    attrs: {},
    handlers: {},
    setAttribute(key, value) {
      this.attrs[key] = value;
    },
    addEventListener(key, callback) {
      this.handlers[key] = callback;
    },
    appendChild(node) {
      children.push(node);
      node.remove = () => children.splice(children.indexOf(node), 1);
    },
    querySelectorAll(selector) {
      const match = (n) =>
        selector === ".pdf2zh-task-button" &&
        (n.attrs?.class || "").includes("pdf2zh-task-button");
      return children.flatMap((n) => [
        ...(match(n) ? [n] : []),
        ...(n.querySelectorAll?.(selector) || []),
      ]);
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    },
  };
}
function makeWindow(views, selected = 1) {
  const doc = {
    createElement: () => treeNode(doc),
    getElementById(id) {
      return this.documentElement.children.find((n) => n.id === id) || null;
    },
  };
  doc.documentElement = treeNode(doc);
  doc.querySelectorAll = (selector) =>
    doc.documentElement.querySelectorAll(selector);
  doc.querySelector = (selector) => doc.documentElement.querySelector(selector);
  const win = {
    document: doc,
    Zotero_Tabs: { selectedIsLibrary: true },
    ZoteroPane: {
      libraryViews: views,
      libraryView: views?.[0],
      getSelectedItems: () => [{ id: selected }],
    },
  };
  doc.defaultView = win;
  return win;
}
function addView(win, suffix = "") {
  const doc = win.document;
  const view = treeNode(doc);
  view.loaded = true;
  const anchor = treeNode(doc, "zotero-tb-note-add" + suffix);
  anchor.after = (node) => view.appendChild(node);
  view.getElement = (id) => (id === "zotero-tb-note-add" ? anchor : null);
  win.ZoteroPane.libraryViews.push(view);
  win.ZoteroPane.libraryView ||= view;
  doc.documentElement.appendChild(view);
  return view;
}

test("Zotero 11: initialize existing and new views once; preserve other windows", async () => {
  const a = makeWindow([], 11),
    b = makeWindow([], 22);
  const a1 = addView(a),
    a2 = addView(a, "-tab2");
  const native = [],
    removed = [],
    translated = [],
    shown = [];
  let keyboard,
    toolShutdown = 0;
  globalThis.Zotero = {
    version: "11.0",
    initializationPromise: Promise.resolve(),
    unlockPromise: Promise.resolve(),
    uiReadyPromise: Promise.resolve(),
    getMainWindows: () => [a],
    getActiveZoteroPane: () => b.ZoteroPane,
    MenuManager: {
      registerMenu: (menu) => (native.push(menu), menu.menuID),
      unregisterMenu: (id) => removed.push(id),
    },
  };
  globalThis.ztoolkit = {
    createXULElement: (doc) => treeNode(doc),
    Keyboard: { register: (callback) => (keyboard = callback) },
    unregisterAll: () => toolShutdown++,
    log() {},
  };
  globalThis.addon = {
    data: {
      config: { addonID: "test", addonRef: "test", addonInstance: "Test" },
      alive: true,
    },
  };
  globalThis.testTranslated = translated;
  globalThis.testShown = shown;
  const hooks = (
    await load("src/hooks.ts", {
      "/utils/locale":
        "export const initLocale=()=>{}; export const getString=x=>x;",
      "/modules/preference-window":
        "export const registerPrefs=()=>{}; export const registerPrefsScripts=()=>{};",
      "/modules/notify": "export const registerNotifier=()=>{};",
      "/modules/translate/task":
        "export const addTasksToQueue=ids=>testTranslated.push(ids); export const startQueueProcessing=()=>{}; export const shouldSkipAttachment=()=>false;",
      "/translate/task-manager":
        "export const showTaskManager=win=>testShown.push(win);",
      "/modules/translate/persistence":
        "export const loadSavedTranslationData=()=>{}; export const saveTranslationData=()=>{}; export const restoreUnfinishedTasks=()=>0;",
      "/modules/translate/store": "export const initTasks=()=>{};",
      "/utils/prefs": "export const getPref=()=>true;",
    })
  ).default;
  addon.hooks = hooks;
  await hooks.onStartup();
  assert.equal(native.length, 2);
  assert.equal(a1.querySelectorAll(".pdf2zh-task-button").length, 1);
  assert.equal(a2.querySelectorAll(".pdf2zh-task-button").length, 1);
  assert.notEqual(a1.children[0].id, a2.children[0].id);
  await hooks.onMainWindowLoad(a);
  hooks.onLibraryViewLoad(a, a1);
  assert.equal(a1.children.length, 1);
  await hooks.onMainWindowLoad(b);
  assert.equal(b.document.querySelectorAll(".pdf2zh-task-button").length, 0);
  const b1 = addView(b);
  hooks.onLibraryViewLoad(b, b1);
  assert.equal(b1.children.length, 1);
  a2.children[0].handlers.command();
  assert.equal(shown.at(-1), a);

  // Native menu must pass the context's actual selected items, not b's
  // globally active pane; an empty array must not fall back.
  native[0].menus[0].onCommand(null, { items: [{ id: 11 }] });
  native[0].menus[0].onCommand(null, { items: [] });
  assert.deepEqual(translated, [[11], []]);
  a.top = a;
  keyboard({ key: "A", shiftKey: true, view: a }, { type: "keydown" });
  keyboard({ key: "A", shiftKey: true, view: a }, { type: "keyup" });
  assert.deepEqual(translated, [[11], [], [11]]);
  hooks.onLibraryViewUnload(a, a2);
  assert.equal(a2.children.length, 0);
  assert.equal(a1.children.length, 1);
  await hooks.onMainWindowUnload(b);
  assert.equal(toolShutdown, 0);
  assert.equal(b1.children.length, 0);
  assert.equal(a1.children.length, 1);
  hooks.onShutdown();
  assert.equal(toolShutdown, 1);
  assert.equal(a1.children.length, 0);
  assert.equal(removed.length, 2);
});

test("Selection is view-scoped and legacy Zotero panes remain supported", async () => {
  const { getSelectedItemIds, getLibraryViews } = await load(
    "src/utils/window.ts",
    {},
  );
  globalThis.Zotero = {
    version: "11.0",
    getActiveZoteroPane: () => ({ getSelectedItems: () => [{ id: 99 }] }),
  };
  const first = makeWindow([], 1);
  addView(first);
  assert.deepEqual(getSelectedItemIds(first), [1]);
  first.Zotero_Tabs.selectedIsLibrary = false;
  assert.deepEqual(getSelectedItemIds(first), []);
  const reader = makeWindow([], 2);
  assert.deepEqual(getLibraryViews(reader), []);
  assert.deepEqual(getSelectedItemIds(reader), []);
  globalThis.Zotero.version = "7.0";
  const legacy = makeWindow(undefined, 7);
  delete legacy.Zotero_Tabs.selectedIsLibrary;
  legacy.Zotero_Tabs.selectedID = "zotero-pane";
  assert.equal(getLibraryViews(legacy), undefined);
  assert.deepEqual(getSelectedItemIds(legacy), [7]);
  assert.deepEqual(getSelectedItemIds(), [99]);
});

test("Queue snapshots selected item IDs before asynchronous readiness checks", async () => {
  let resume;
  const ready = new Promise((resolve) => (resume = resolve));
  let activeId = 44;
  const fetched = [];
  globalThis.Zotero = {
    getActiveZoteroPane: () => ({ getSelectedItems: () => [{ id: activeId }] }),
    Items: {
      get: (id) => {
        fetched.push(id);
        return null;
      },
    },
  };
  globalThis.IOUtils = { exists: () => ready };
  globalThis.addon = { api: { checkLocalApi: async () => true } };
  globalThis.ztoolkit = { log() {} };
  const { addTasksToQueue } = await load("src/modules/translate/task.ts", {
    "./persistence": "export const saveTranslationData=()=>{};",
    "./task-manager":
      "export const showTaskManager=()=>{}; export const updateTaskInList=()=>{};",
    "/utils/prefs": 'export const getPref=()=>"";',
    "./confirm-dialog":
      'export const showConfirmationDialog=()=>({action:"cancel"});',
    "./translate": "export const translatePDF=()=>{};",
    "./local": 'export const resolveLocalPythonPath=()=>"/dummy";',
    "/utils/locale": "export const getString=x=>x;",
    "/utils/dialog": "export const showDialog=()=>{};",
  });
  const pending = addTasksToQueue();
  activeId = 55;
  resume(true);
  await pending;
  assert.deepEqual(fetched, [44]);
  await addTasksToQueue([]);
  assert.deepEqual(fetched, [44]);
});
