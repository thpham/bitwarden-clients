import { BrowserWindow } from "electron";

/** The part of Electron's `app` the platforms use; tests pass a fake. */
export type ElectronAppLike = Pick<Electron.App, "focus" | "hide">;

/**
 * Where operating systems differ when Quick Access opens over another app and closes.
 * `WindowMain` applies it when the modal state is Quick Access's; the passkey popup keeps
 * its own behaviour.
 */
export interface QuickAccessPlatform {
  /** Shows the popup in front of the active app, on the current Space or desktop. */
  showPopup(win: BrowserWindow): void;
  /**
   * Quick Access has closed. `showApp`: the full app comes back next (it was open before,
   * or "Open in Bitwarden"); otherwise the app used before Quick Access gets the focus.
   */
  leavePopup(win: BrowserWindow, showApp: boolean): void;
}

/**
 * A level above normal windows, so the popup also shows over a full-screen app's Space
 * together with `visibleOnFullScreen`. Raise it to "screen-saver" if a full-screen app
 * still covers it.
 */
const MAC_POPUP_LEVEL = "floating";

/**
 * macOS: a launcher-style popup. It opens on the current Space, even over a full-screen
 * app, and takes the focus from the active app. On close the app hides itself, so macOS
 * re-activates the previous app and the user can paste at once.
 */
export class MacQuickAccessPlatform implements QuickAccessPlatform {
  constructor(private readonly app: ElectronAppLike) {}

  showPopup(win: BrowserWindow): void {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setAlwaysOnTop(true, MAC_POPUP_LEVEL);
    win.show();
    this.app.focus({ steal: true });
  }

  leavePopup(win: BrowserWindow, showApp: boolean): void {
    win.setVisibleOnAllWorkspaces(false);
    win.setAlwaysOnTop(false);
    win.hide();
    if (!showApp) {
      this.app.hide();
    }
  }
}

/**
 * Linux, and Windows until it gets its own: show and hide the window. On Linux the window
 * manager places and focuses it (its rules match the popup's title).
 */
export class DefaultQuickAccessPlatform implements QuickAccessPlatform {
  showPopup(win: BrowserWindow): void {
    win.show();
  }

  leavePopup(win: BrowserWindow, _showApp: boolean): void {
    win.hide();
  }
}

export function createQuickAccessPlatform(
  platform: NodeJS.Platform,
  app: ElectronAppLike,
): QuickAccessPlatform {
  return platform === "darwin" ? new MacQuickAccessPlatform(app) : new DefaultQuickAccessPlatform();
}
