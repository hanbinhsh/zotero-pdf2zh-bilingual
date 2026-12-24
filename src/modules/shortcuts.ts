export function registerShortcuts() {
  ztoolkit.Keyboard.register((ev, data) => {
    // The toolkit dispatches both keydown and keyup; only queue once.
    if (
      data.type !== "keydown" ||
      ev.repeat ||
      !ev.shiftKey ||
      ev.ctrlKey ||
      ev.altKey ||
      ev.metaKey
    )
      return;
    const target = ev.target as Element | null;
    if (target?.closest?.("input, textarea, textbox, [contenteditable=true]"))
      return;
    const win = ev.view?.top || ev.view || undefined;
    if (ev.key.toUpperCase() === "A") {
      // A reader's iframe must not translate an unrelated library selection.
      if (win && "ZoteroPane" in win) addon.hooks.onShortcuts("translate", win);
    }
    if (ev.key.toUpperCase() === "T") {
      addon.hooks.onShortcuts("showTaskManager", win);
    }
  });
}
