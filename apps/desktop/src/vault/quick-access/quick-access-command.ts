// Shared by the main process and the renderer: no Angular imports here.

/**
 * Command-line flag that opens Quick Access in the running instance. Bind
 * `bitwarden --quick-access` to a shortcut of the desktop environment: the second
 * instance forwards its argv to the first one and quits.
 */
export const QUICK_ACCESS_FLAG = "--quick-access";

/** Message the main process sends the renderer to open Quick Access. */
export const OPEN_QUICK_ACCESS_COMMAND = "openQuickAccess";

/** Message the main process sends the renderer with the shortcut's `{ status }`. */
export const QUICK_ACCESS_SHORTCUT_STATUS_COMMAND = "quickAccessShortcutStatus";

/** Message the renderer sends the main process to get the shortcut's status again. */
export const GET_QUICK_ACCESS_SHORTCUT_STATUS_COMMAND = "getQuickAccessShortcutStatus";

/** Whether the Quick Access shortcut is registered with the system. */
export const QuickAccessShortcutStatus = Object.freeze({
  /** The setting is off. */
  Off: "off",
  Registered: "registered",
  /** Another app (or another part of this one) holds it, or it is not a valid shortcut. */
  Unavailable: "unavailable",
} as const);
export type QuickAccessShortcutStatus =
  (typeof QuickAccessShortcutStatus)[keyof typeof QuickAccessShortcutStatus];
