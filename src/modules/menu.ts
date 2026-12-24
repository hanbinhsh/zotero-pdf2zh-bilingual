import { getString } from "../utils/locale";
import { getSelectedItemIds } from "../utils/window";

const ITEM_MENU_ID = "zotero-itemmenu-pdf2zh-translate";
const VIEW_MENU_SEPARATOR_ID = "zotero-menuview-pdf2zh-translate-separator";
const VIEW_MENU_ID = "zotero-menuview-pdf2zh-translate-menuitem";

function getMenuIcon() {
  return `chrome://${addon.data.config.addonRef}/content/icons/favicon@16x16.png`;
}

export function registerMenu(win?: Window) {
  const doc = resolveDocument(win);
  if (!doc) {
    ztoolkit.log("registerMenu: document is unavailable");
    return;
  }

  unregisterMenu(doc);

  const popup = findFirstElement(doc, [
    "zotero-itemmenu",
    "zotero-items-tree-context-menu",
    "itemmenu",
  ]);
  if (!popup) {
    ztoolkit.log("registerMenu: item popup not found");
    return;
  }

  const menuitem = ztoolkit.createXULElement(doc, "menuitem");
  menuitem.id = ITEM_MENU_ID;
  menuitem.setAttribute("label", getString("menuitem-translate"));
  menuitem.setAttribute("class", "menuitem-iconic");
  menuitem.setAttribute("image", getMenuIcon());
  menuitem.addEventListener("command", () =>
    addon.hooks.onTranslate(getSelectedItemIds(win)),
  );
  popup.appendChild(menuitem);
  ztoolkit.log("registerMenu: item menu registered", popup.id || popup.tagName);
}

export function registerWindowMenu(win?: Window) {
  const doc = resolveDocument(win);
  if (!doc) {
    ztoolkit.log("registerWindowMenu: document is unavailable");
    return;
  }

  unregisterWindowMenu(doc);

  const popup = findFirstElement(doc, [
    "menu_ViewPopup",
    "menuViewPopup",
    "viewMenuPopup",
  ]);
  if (!popup) {
    ztoolkit.log("registerWindowMenu: view popup not found");
    return;
  }

  const separator = ztoolkit.createXULElement(doc, "menuseparator");
  separator.id = VIEW_MENU_SEPARATOR_ID;
  popup.appendChild(separator);

  const menuitem = ztoolkit.createXULElement(doc, "menuitem");
  menuitem.id = VIEW_MENU_ID;
  menuitem.setAttribute("label", getString("menuView-tasks"));
  menuitem.setAttribute("class", "menuitem-iconic");
  menuitem.setAttribute("image", getMenuIcon());
  menuitem.addEventListener("command", () =>
    addon.hooks.onViewTranslationTasks(win),
  );
  popup.appendChild(menuitem);
  ztoolkit.log(
    "registerWindowMenu: view menu registered",
    popup.id || popup.tagName,
  );
}

export function unregisterMenu(doc?: Document | null) {
  if (!doc) {
    return;
  }
  doc.getElementById(ITEM_MENU_ID)?.remove();
  // Also clean up legacy ID if present
  doc.getElementById("zotero-itemmenu-babeldoc-translate")?.remove();
}

export function unregisterWindowMenu(doc?: Document | null) {
  if (!doc) {
    return;
  }
  doc.getElementById(VIEW_MENU_SEPARATOR_ID)?.remove();
  doc.getElementById(VIEW_MENU_ID)?.remove();
  // Also clean up legacy IDs if present
  doc.getElementById("zotero-menuview-babeldoc-translate-separator")?.remove();
  doc.getElementById("zotero-menuview-babeldoc-translate-menuitem")?.remove();
}

function resolveDocument(win?: Window) {
  return win?.document || ztoolkit.getGlobal("document");
}

function findFirstElement(doc: Document, ids: string[]) {
  for (const id of ids) {
    const found = doc.getElementById(id);
    if (found) {
      return found;
    }
  }
  return null;
}

// Modern Zotero populates the correct context menu for every library view.
const nativeMenuIDs: string[] = [];

export function registerNativeMenus() {
  if (!Zotero.MenuManager?.registerMenu || nativeMenuIDs.length) return;
  const pluginID = addon.data.config.addonID;
  const itemMenu = Zotero.MenuManager.registerMenu({
    menuID: ITEM_MENU_ID,
    pluginID,
    target: "main/library/item",
    menus: [
      {
        menuType: "menuitem",
        icon: getMenuIcon(),
        onShowing: (_event, context) => {
          context.menuElem.setAttribute(
            "label",
            getString("menuitem-translate"),
          );
          context.setEnabled(!!context.items?.length);
        },
        onCommand: (_event, context) => {
          addon.hooks.onTranslate((context.items || []).map((item) => item.id));
        },
      },
    ],
  });
  if (itemMenu) nativeMenuIDs.push(itemMenu);
  const viewMenu = Zotero.MenuManager.registerMenu({
    menuID: VIEW_MENU_ID,
    pluginID,
    target: "main/menubar/view",
    menus: [
      {
        menuType: "menuitem",
        icon: getMenuIcon(),
        onShowing: (_event, context) => {
          context.menuElem.setAttribute("label", getString("menuView-tasks"));
        },
        onCommand: (_event, context) => {
          addon.hooks.onViewTranslationTasks(
            context.menuElem.ownerDocument?.defaultView || undefined,
          );
        },
      },
    ],
  });
  if (viewMenu) nativeMenuIDs.push(viewMenu);
}

export function unregisterNativeMenus() {
  for (const id of nativeMenuIDs.splice(0)) {
    Zotero.MenuManager?.unregisterMenu(id);
  }
}
