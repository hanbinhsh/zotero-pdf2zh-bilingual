import { getString } from "../utils/locale";
import { type LibraryView } from "../utils/window";
import { showTaskManager } from "./translate/task-manager";

const BUTTON_ID = "zotero-tb-pdf2zh-task";
const STYLE_ID = "pdf2zh-toolbar-style";

function ensureToolbarButtonStyle(document: Document) {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    .pdf2zh-task-button .toolbarbutton-icon {
      width: 16px !important;
      height: 16px !important;
      min-width: 16px !important;
      min-height: 16px !important;
      margin: 0 !important;
    }
  `;
  document.documentElement?.appendChild(style);
}

export function registerToolbar(win: Window, libraryView?: LibraryView) {
  const doc = win.document;
  const anchor = libraryView
    ? libraryView.getElement("zotero-tb-note-add")
    : doc.getElementById("zotero-tb-note-add");
  if (!anchor) return;

  // The second library tab has suffixed IDs. Scope all changes to its view.
  const scope = libraryView || doc;
  const suffix = anchor.id.slice("zotero-tb-note-add".length);
  const buttonID = BUTTON_ID + suffix;
  if (scope.querySelector(".pdf2zh-task-button")) return;
  ensureToolbarButtonStyle(doc);
  const button = ztoolkit.createXULElement(doc, "toolbarbutton");
  button.id = buttonID;
  button.setAttribute("class", "zotero-tb-button pdf2zh-task-button");
  button.setAttribute("tooltiptext", getString("menuView-tasks"));
  button.setAttribute(
    "image",
    `chrome://${addon.data.config.addonRef}/content/icons/favicon@16x16.png`,
  );
  button.addEventListener("command", () => showTaskManager(win));
  anchor.after(button);
}

export function unregisterToolbar(win: Window, libraryView?: LibraryView) {
  const scope = libraryView || win.document;
  scope
    .querySelectorAll(".pdf2zh-task-button")
    .forEach((button: Element) => button.remove());
}

export function unregisterToolbarStyle(win: Window) {
  win.document.getElementById(STYLE_ID)?.remove();
}
