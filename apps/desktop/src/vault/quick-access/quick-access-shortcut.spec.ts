import {
  captureQuickAccessShortcut,
  DEFAULT_QUICK_ACCESS_SHORTCUT,
  formatQuickAccessShortcut,
  isQuickAccessShortcut,
  toElectronAccelerator,
} from "./quick-access-shortcut";

type Modifiers = Partial<Record<"ctrlKey" | "altKey" | "shiftKey" | "metaKey", boolean>>;

const press = (key: string, modifiers: Modifiers = {}) => ({
  key,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...modifiers,
});

describe("DEFAULT_QUICK_ACCESS_SHORTCUT", () => {
  it("is ⌘⇧Space on macOS, Ctrl+Shift+Space elsewhere, and a valid shortcut", () => {
    expect(DEFAULT_QUICK_ACCESS_SHORTCUT).toEqual(["CommandOrControl", "Shift", "Space"]);
    expect(isQuickAccessShortcut([...DEFAULT_QUICK_ACCESS_SHORTCUT])).toBe(true);
  });
});

describe("isQuickAccessShortcut", () => {
  it.each([
    [["CommandOrControl", "Shift", "Space"]],
    [["Alt", "K"]],
    [["Control", "Alt", "Shift", "7"]],
    [["Super", "P"]],
  ])("accepts %j", (keys) => {
    expect(isQuickAccessShortcut(keys)).toBe(true);
  });

  it.each([
    [["Shift", "Space"]], // Shift alone is not enough
    [["Space"]], // no modifier
    [["Alt", "Alt", "K"]], // the same modifier twice
    [["Alt", "Shift", "Control", "Super", "K"]], // four modifiers
    [["Alt", "F1"]],
    [["Alt", "Enter"]],
    [["Alt", "k"]], // keys are stored upper case
    [["Alt"]],
    [["K", "Alt"]], // the key comes last
    [[]],
    ["Alt+K"],
    [null],
    [[1, "K"]],
  ])("rejects %j", (value) => {
    expect(isQuickAccessShortcut(value)).toBe(false);
  });
});

describe("toElectronAccelerator", () => {
  it("joins the keys as Electron expects", () => {
    expect(toElectronAccelerator(["CommandOrControl", "Shift", "Space"])).toBe(
      "CommandOrControl+Shift+Space",
    );
  });
});

describe("captureQuickAccessShortcut", () => {
  it("stores ⌘ as CommandOrControl on macOS", () => {
    expect(captureQuickAccessShortcut(press(" ", { metaKey: true, shiftKey: true }), true)).toEqual(
      ["CommandOrControl", "Shift", "Space"],
    );
  });

  it("stores ⌃ as Control on macOS, beside ⌘ when both are held", () => {
    expect(captureQuickAccessShortcut(press("k", { ctrlKey: true }), true)).toEqual([
      "Control",
      "K",
    ]);
    expect(captureQuickAccessShortcut(press("k", { ctrlKey: true, metaKey: true }), true)).toEqual([
      "CommandOrControl",
      "Control",
      "K",
    ]);
  });

  it("stores Ctrl as CommandOrControl elsewhere", () => {
    expect(captureQuickAccessShortcut(press("k", { ctrlKey: true, altKey: true }), false)).toEqual([
      "CommandOrControl",
      "Alt",
      "K",
    ]);
  });

  it("stores the Windows key as Super elsewhere", () => {
    expect(captureQuickAccessShortcut(press("k", { metaKey: true }), false)).toEqual([
      "Super",
      "K",
    ]);
  });

  it("reads the physical key, since ⌥ turns letters into symbols on macOS", () => {
    expect(
      captureQuickAccessShortcut({ ...press("˚", { altKey: true }), code: "KeyK" }, true),
    ).toEqual(["Alt", "K"]);
    expect(
      captureQuickAccessShortcut({ ...press("¡", { altKey: true }), code: "Digit1" }, true),
    ).toEqual(["Alt", "1"]);
    expect(
      captureQuickAccessShortcut(
        { ...press(" ", { metaKey: true, shiftKey: true }), code: "Space" },
        true,
      ),
    ).toEqual(["CommandOrControl", "Shift", "Space"]);
  });

  it("keeps digits", () => {
    expect(captureQuickAccessShortcut(press("7", { altKey: true }), false)).toEqual(["Alt", "7"]);
  });

  it("ignores a modifier pressed alone, keys outside the rules, and keys without a modifier", () => {
    expect(captureQuickAccessShortcut(press("Shift", { shiftKey: true }), false)).toBeNull();
    expect(captureQuickAccessShortcut(press("Meta", { metaKey: true }), true)).toBeNull();
    expect(captureQuickAccessShortcut(press("F1", { altKey: true }), false)).toBeNull();
    expect(captureQuickAccessShortcut(press("k"), false)).toBeNull();
    expect(captureQuickAccessShortcut(press(" ", { shiftKey: true }), false)).toBeNull();
  });
});

describe("formatQuickAccessShortcut", () => {
  it("uses the macOS glyphs on macOS", () => {
    expect(formatQuickAccessShortcut(["CommandOrControl", "Shift", "Space"], true)).toBe(
      "⌘ ⇧ Space",
    );
    expect(formatQuickAccessShortcut(["Control", "Alt", "Super", "K"], true)).toBe("⌃ ⌥ ⌘ K");
  });

  it("uses key names elsewhere", () => {
    expect(formatQuickAccessShortcut(["CommandOrControl", "Shift", "Space"], false)).toBe(
      "Ctrl + Shift + Space",
    );
    expect(formatQuickAccessShortcut(["Alt", "Super", "K"], false)).toBe("Alt + Win + K");
  });
});
