import { initLocale } from "./utils/locale";
import {
  registerPrefs,
  registerPrefsScripts,
} from "./modules/preference-window";
import { registerShortcuts } from "./modules/shortcuts";
import {
  registerMenu,
  registerNativeMenus,
  unregisterNativeMenus,
  registerWindowMenu,
  unregisterMenu,
  unregisterWindowMenu,
} from "./modules/menu";
import {
  registerToolbar,
  unregisterToolbar,
  unregisterToolbarStyle,
} from "./modules/toolbar";
import {
  getLibraryViews,
  getSelectedItemIds,
  type LibraryView,
} from "./utils/window";
import { registerNotifier } from "./modules/notify";
import {
  addTasksToQueue,
  startQueueProcessing,
  shouldSkipAttachment,
} from "./modules/translate/task";
import {
  loadSavedTranslationData,
  restoreUnfinishedTasks,
  saveTranslationData,
} from "./modules/translate/persistence";
import { showTaskManager } from "./modules/translate/task-manager";
import { initTasks } from "./modules/translate/store";
import { getPref } from "./utils/prefs";

let started = false;
const registeredWindows = new Set<Window>();

async function onStartup() {
  await Promise.all([
    Zotero.initializationPromise,
    Zotero.unlockPromise,
    Zotero.uiReadyPromise,
  ]);

  initLocale();

  registerPrefs();

  registerNotifier(["item", "file"]);

  registerShortcuts();

  initTasks();
  registerNativeMenus();
  started = true;

  await Promise.all(
    Zotero.getMainWindows().map((win) => onMainWindowLoad(win)),
  );

  // 加载保存的翻译任务和队列数据
  loadSavedTranslationData();

  // 恢复未完成的翻译任务
  const restoredCount = restoreUnfinishedTasks();
  if (restoredCount > 0) {
    ztoolkit.log(`已恢复${restoredCount}个未完成的翻译任务，准备重新处理`);

    // 启动处理队列
    startQueueProcessing();
  }
}

async function onMainWindowLoad(win: _ZoteroTypes.MainWindow): Promise<void> {
  if (!started || registeredWindows.has(win)) return;
  registeredWindows.add(win);

  // Zotero 8+ manages the menus globally. Zotero 7 still needs DOM menus.
  if (!Zotero.MenuManager?.registerMenu) {
    registerMenu(win);
    registerWindowMenu(win);
  }

  const views = getLibraryViews(win);
  if (views) {
    // On startup some views already exist; on new windows they arrive later.
    for (const view of views) {
      if (view.loaded) onLibraryViewLoad(win, view);
    }
  } else {
    registerToolbar(win);
  }
}

function onLibraryViewLoad(win: Window, view: LibraryView): void {
  if (!started || !view.loaded) return;
  registerToolbar(win, view);
}

function onLibraryViewUnload(win: Window, view: LibraryView): void {
  unregisterToolbar(win, view);
}

async function onMainWindowUnload(win: Window): Promise<void> {
  registeredWindows.delete(win);
  unregisterMenu(win.document);
  unregisterWindowMenu(win.document);
  unregisterToolbar(win);
  unregisterToolbarStyle(win);
  // Do not unregister the shared toolkit when *one* window closes.
}

function onShutdown(): void {
  started = false;
  saveTranslationData();
  unregisterNativeMenus();
  for (const win of registeredWindows) {
    onMainWindowUnload(win);
  }
  registeredWindows.clear();
  ztoolkit.unregisterAll();
  addon.data.alive = false;
  // @ts-ignore - Plugin instance is not typed
  delete Zotero[addon.data.config.addonInstance];
}

/**
 * Dispatcher for Notify events.
 */
async function onNotify(
  event: string,
  type: string,
  ids: Array<string | number>,
  extraData: { [key: string]: any },
) {
  ztoolkit.log("notify", event, type, ids, extraData);
  const isAutoTranslateEnabled = getPref("autoTranslate");
  ztoolkit.log("isAutoTranslateEnabled", isAutoTranslateEnabled);
  if (!isAutoTranslateEnabled) {
    return;
  }
  if (event === "add" && type === "item") {
    const newIds = [];
    for (const id of ids) {
      const item = Zotero.Items.get(id);
      const isPDFAttachment = item.isPDFAttachment();

      if (item.isRegularItem()) {
        ztoolkit.log("创建了主条目:", item.getField("title"));
        newIds.push(item.id);
      } else if (isPDFAttachment) {
        const parentID = item.parentID;
        ztoolkit.log("item.attachmentFilename", item.attachmentFilename);
        const shouldSkip = shouldSkipAttachment(item);
        if (shouldSkip) {
          ztoolkit.log("跳过翻译结果附件:", item.attachmentFilename);
          continue;
        }
        if (parentID) {
          ztoolkit.log(
            "添加附件到已有条目:",
            item.attachmentFilename,
            "，父项ID:",
            parentID,
          );
          newIds.push(item.id);
        } else {
          ztoolkit.log(
            "独立附件（无法识别的PDF）暂不支持:",
            item.attachmentFilename,
          );
        }
      }
    }
    if (newIds.length > 0) {
      addTasksToQueue(newIds);
    }
  }
}

/**
 * Dispatcher for Preference UI events.
 * @param type event type
 * @param data event data
 */
async function onPrefsEvent(type: string, data: { [key: string]: any }) {
  switch (type) {
    case "load":
      registerPrefsScripts(data.window);
      break;
    default:
      return;
  }
}

function onShortcuts(type: string, win?: Window) {
  if (!getPref("enableShortcuts")) {
    return;
  }
  switch (type) {
    case "translate":
      addTasksToQueue(getSelectedItemIds(win));
      break;
    case "showTaskManager":
      showTaskManager(win);
      break;
    default:
      break;
  }
}

function onTranslate(ids?: number[]) {
  addTasksToQueue(ids);
}

function onViewTranslationTasks(win?: Window) {
  showTaskManager(win);
}

export default {
  onStartup,
  onShutdown,
  onMainWindowLoad,
  onMainWindowUnload,
  onLibraryViewLoad,
  onLibraryViewUnload,
  onNotify,
  onPrefsEvent,
  onShortcuts,
  onTranslate,
  onViewTranslationTasks,
};
