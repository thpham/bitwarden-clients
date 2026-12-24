// Shared by the main process and the renderer: no Angular imports here.

/**
 * Command-line flag that opens Quick Access in the running instance. Bind
 * `bitwarden --quick-access` to a shortcut of the desktop environment: the second
 * instance forwards its argv to the first one and quits.
 */
export const QUICK_ACCESS_FLAG = "--quick-access";

/** Message the main process sends the renderer to open Quick Access. */
export const OPEN_QUICK_ACCESS_COMMAND = "openQuickAccess";
