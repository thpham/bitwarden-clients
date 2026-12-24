/**
 * The Quick Access shortcut: which key combinations are allowed, how a key press in the
 * shortcut dialog becomes one, and how it is shown. Keys use Electron's accelerator names
 * (https://www.electronjs.org/docs/latest/api/accelerator), so the main process registers
 * them as they are stored. No Angular or Electron imports: both processes use this.
 *
 * Unlike auto-type's shortcut, Shift and Space are allowed, so the familiar launcher
 * combination (⌘⇧Space, Ctrl+Shift+Space) can be chosen.
 */

/** ⌘⇧Space on macOS, Ctrl+Shift+Space elsewhere: 1Password's Quick Access default. */
export const DEFAULT_QUICK_ACCESS_SHORTCUT: readonly string[] = Object.freeze([
  "CommandOrControl",
  "Shift",
  "Space",
]);

/** In the order a captured shortcut lists them. */
const MODIFIERS: readonly string[] = ["CommandOrControl", "Control", "Alt", "Shift", "Super"];

const MAX_MODIFIERS = 3;

const KEY = /^([A-Z0-9]|Space)$/;

const MAC_GLYPHS: Record<string, string> = {
  CommandOrControl: "⌘",
  Control: "⌃",
  Alt: "⌥",
  Shift: "⇧",
  Super: "⌘",
};

const NAMES: Record<string, string> = {
  CommandOrControl: "Ctrl",
  Control: "Ctrl",
  Super: "Win",
};

/**
 * One to three distinct modifiers, at least one of them not Shift, then one key: a letter
 * A–Z, a digit or Space.
 */
export function isQuickAccessShortcut(value: unknown): value is string[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > MAX_MODIFIERS + 1) {
    return false;
  }
  if (!value.every((key) => typeof key === "string")) {
    return false;
  }

  const modifiers = value.slice(0, -1) as string[];
  const key = value[value.length - 1] as string;
  return (
    modifiers.every((modifier) => MODIFIERS.includes(modifier)) &&
    new Set(modifiers).size === modifiers.length &&
    modifiers.some((modifier) => modifier !== "Shift") &&
    KEY.test(key)
  );
}

/** The accelerator string Electron's `globalShortcut` takes, e.g. "CommandOrControl+Shift+Space". */
export function toElectronAccelerator(keys: readonly string[]): string {
  return keys.join("+");
}

/**
 * The shortcut a key press makes, or null while it is not one (a modifier alone, a key
 * outside the rules). ⌘ on macOS and Ctrl elsewhere are stored as `CommandOrControl`, so
 * the same value means the platform's usual modifier everywhere; ⌃ on macOS is `Control`
 * and the Windows key is `Super`.
 */
export function captureQuickAccessShortcut(
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey"> &
    Partial<Pick<KeyboardEvent, "code">>,
  isMac: boolean,
): string[] | null {
  const key = keyOf(event);
  if (key == null || !KEY.test(key)) {
    return null;
  }

  const held = new Set<string>();
  if (isMac) {
    if (event.metaKey) {
      held.add("CommandOrControl");
    }
    if (event.ctrlKey) {
      held.add("Control");
    }
  } else {
    if (event.ctrlKey) {
      held.add("CommandOrControl");
    }
    if (event.metaKey) {
      held.add("Super");
    }
  }
  if (event.altKey) {
    held.add("Alt");
  }
  if (event.shiftKey) {
    held.add("Shift");
  }

  const keys = [...MODIFIERS.filter((modifier) => held.has(modifier)), key];
  return isQuickAccessShortcut(keys) ? keys : null;
}

/**
 * The pressed key as a shortcut key. The physical key (`code`) comes first: on macOS, ⌥
 * turns `key` into a symbol (⌥K gives "˚"), while Electron registers physical keys.
 */
function keyOf(event: { key: string; code?: string }): string | null {
  const physical = /^(?:Key([A-Z])|Digit([0-9])|(Space))$/.exec(event.code ?? "");
  if (physical != null) {
    return physical[1] ?? physical[2] ?? physical[3];
  }
  return event.key === " " ? "Space" : event.key.toUpperCase();
}

/** "⌘ ⇧ Space" on macOS, "Ctrl + Shift + Space" elsewhere. */
export function formatQuickAccessShortcut(keys: readonly string[], isMac: boolean): string {
  return isMac
    ? keys.map((key) => MAC_GLYPHS[key] ?? key).join(" ")
    : keys.map((key) => NAMES[key] ?? key).join(" + ");
}
