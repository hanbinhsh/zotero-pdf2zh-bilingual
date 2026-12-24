export { isWindowAlive };

/**
 * Check if the window is alive.
 * Useful to prevent opening duplicate windows.
 * @param win
 */
function isWindowAlive(win?: Window) {
  return win && !Components.utils.isDeadWrapper(win) && !win.closed;
}

// Zotero 11 adds independently loaded library views. Keep this narrow
// structural type so the same build still works with older Zotero typings.
export interface LibraryView extends Element {
  loaded: boolean;
  getElement(id: string): Element | null;
}

type LibraryWindow = Window & {
  ZoteroPane?: {
    libraryViews?: LibraryView[];
    libraryView?: LibraryView | null;
    getSelectedItems(): Zotero.Item[];
  };
  Zotero_Tabs?: { selectedIsLibrary?: boolean; selectedID?: string };
};

export function getLibraryViews(win: Window): LibraryView[] | undefined {
  const pane = (win as LibraryWindow).ZoteroPane;
  // The major-version check distinguishes a reader-only Zotero 11 window
  // from legacy windows, even if the pane has not initialized yet.
  if (Number.parseInt(Zotero.version, 10) >= 11) {
    return pane?.libraryViews || [];
  }
  return pane?.libraryViews;
}

export function getSelectedItemIds(win?: Window): number[] {
  const source = win as LibraryWindow | undefined;
  if (source) {
    const tabs = source.Zotero_Tabs;
    if (
      tabs?.selectedIsLibrary === false ||
      (tabs?.selectedIsLibrary === undefined &&
        tabs?.selectedID &&
        tabs.selectedID !== "zotero-pane")
    )
      return [];
    if (
      !source.ZoteroPane ||
      (Number.parseInt(Zotero.version, 10) >= 11 &&
        !source.ZoteroPane.libraryView)
    ) {
      return [];
    }
    return source.ZoteroPane.getSelectedItems().map((item) => item.id);
  }
  return (
    Zotero.getActiveZoteroPane()
      ?.getSelectedItems()
      ?.map((item) => item.id) || []
  );
}
