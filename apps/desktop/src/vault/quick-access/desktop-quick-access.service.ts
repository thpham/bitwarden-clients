import { DestroyRef, inject, Injectable, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Router } from "@angular/router";
import { concatMap, filter, firstValueFrom, fromEvent, map, race } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import {
  CommandDefinition,
  MessageListener,
  MessageSender,
} from "@bitwarden/common/platform/messaging";
import { LogService } from "@bitwarden/logging";

import { DesktopSettingsService } from "../../platform/services/desktop-settings.service";

import {
  GET_QUICK_ACCESS_SHORTCUT_STATUS_COMMAND,
  OPEN_QUICK_ACCESS_COMMAND,
  QUICK_ACCESS_SHORTCUT_STATUS_COMMAND,
  QuickAccessShortcutStatus,
} from "./quick-access-command";

const OPEN_QUICK_ACCESS = new CommandDefinition<Record<string, never>>(OPEN_QUICK_ACCESS_COMMAND);
/** Sent by the lock screen once it has finished unlocking (migrations, sync started). */
const UNLOCKED = new CommandDefinition<Record<string, never>>("unlocked");
const SHORTCUT_STATUS = new CommandDefinition<{ status: QuickAccessShortcutStatus }>(
  QUICK_ACCESS_SHORTCUT_STATUS_COMMAND,
);

export const QUICK_ACCESS_ROUTE = "quick-access";

const QUICK_ACCESS_SIZE = { width: 580, height: 440 };

/** Not translated: window manager rules match it, e.g. a Hyprland rule that floats it. */
const QUICK_ACCESS_WINDOW_TITLE = "Bitwarden Quick Access";

/**
 * Opens and closes Quick Access: a small always-on-top search window, in the spirit of
 * 1Password's, to find an item and copy one of its fields without the full app.
 *
 * It reuses the passkey modal mode: the main window shrinks to a popup and shows the
 * Quick Access route, so the panel works on the already unlocked vault and decrypted
 * values never leave this renderer. A locked vault is unlocked in the popup first.
 */
@Injectable({ providedIn: "root" })
export class DesktopQuickAccessService {
  private readonly messageListener = inject(MessageListener);
  private readonly messageSender = inject(MessageSender);
  private readonly authService = inject(AuthService);
  private readonly accountService = inject(AccountService);
  private readonly desktopSettingsService = inject(DesktopSettingsService);
  private readonly router = inject(Router);
  private readonly logService = inject(LogService);
  private readonly destroyRef = inject(DestroyRef);

  /** The last search, offered again (selected) on the next opening. Memory only. */
  readonly lastQuery = signal("");

  /** Whether the main process holds the global shortcut, as it last reported. */
  readonly shortcutStatus = signal<QuickAccessShortcutStatus>(QuickAccessShortcutStatus.Off);

  /**
   * The full app's page when Quick Access opened over it, shown again on close; null
   * when the window was hidden (the usual case: the app sits in the tray).
   */
  private readonly appUrlToRestore = signal<string | null>(null);
  private readonly titleToRestore = signal<string | null>(null);

  init() {
    this.messageListener
      .messages$(OPEN_QUICK_ACCESS)
      .pipe(
        concatMap(() => this.open()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    this.messageListener
      .messages$(SHORTCUT_STATUS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ status }) => this.shortcutStatus.set(status));
    // The main process may have registered the shortcut before this renderer listened.
    this.messageSender.send(GET_QUICK_ACCESS_SHORTCUT_STATUS_COMMAND);
  }

  async open(): Promise<void> {
    try {
      const modalMode = await firstValueFrom(this.desktopSettingsService.modalMode$);
      if (modalMode?.isModalModeActive) {
        // Already open (the shortcut pressed twice), or a passkey prompt owns the window.
        ipc.platform.focusWindow();
        return;
      }

      const status = await firstValueFrom(this.authService.activeAccountStatus$);
      if (status === AuthenticationStatus.LoggedOut) {
        // Logging in needs the full app.
        ipc.platform.focusWindow();
        return;
      }

      await this.showPopup(
        status === AuthenticationStatus.Unlocked
          ? [QUICK_ACCESS_ROUTE]
          : ["/lock", { "disable-redirect": true }],
      );

      if (status !== AuthenticationStatus.Unlocked) {
        if (await this.waitForUnlock()) {
          await this.router.navigate([QUICK_ACCESS_ROUTE]);
        } else {
          await this.close();
        }
      }
    } catch (e) {
      this.logService.error("[QuickAccess] Failed to open", e);
    }
  }

  async close(): Promise<void> {
    const appUrl = this.appUrlToRestore();
    // Leaving modal mode restores the main window's styles and hides it; the app comes
    // back only if it was open before, otherwise the focus returns to the previous app.
    await this.leaveModalMode(appUrl != null);
    await this.router.navigateByUrl(appUrl ?? "/");
    if (appUrl != null) {
      // The full app was open before: bring it back as it was.
      ipc.platform.focusWindow();
    }
  }

  /** Closes Quick Access and shows the item in the full app. */
  async openInApp(cipherId: string): Promise<void> {
    await this.leaveModalMode(true);
    await this.router.navigate(["/vault"], { queryParams: { itemId: cipherId } });
    ipc.platform.focusWindow();
  }

  /** Turns the main window into the popup, showing `route`. */
  private async showPopup(route: unknown[]): Promise<void> {
    // A visible app window is hidden first: window managers apply their rules when a
    // window appears, so a tiled app window would otherwise keep its tile instead of
    // becoming the floating popup.
    if (await ipc.platform.isWindowVisible()) {
      this.appUrlToRestore.set(this.router.url);
      ipc.platform.hideWindow();
    } else {
      this.appUrlToRestore.set(null);
    }

    // Title and route first, modal mode last: the window then shows (maps) as the
    // popup, which window manager rules can match by title.
    this.titleToRestore.set(document.title);
    document.title = QUICK_ACCESS_WINDOW_TITLE;
    await this.accountService.setShowHeader(false);
    await this.router.navigate(route);
    await this.desktopSettingsService.setModalMode(true, false, undefined, QUICK_ACCESS_SIZE, {});
  }

  /**
   * Resolves true once the lock screen has finished unlocking, false if the user
   * dismissed the popup with Escape first. The status alone is not enough: it changes
   * before the lock screen is done, and leaving would destroy it mid-unlock.
   */
  private waitForUnlock(): Promise<boolean> {
    return firstValueFrom(
      race(
        this.messageListener.messages$(UNLOCKED).pipe(map(() => true)),
        fromEvent<KeyboardEvent>(document, "keydown").pipe(
          filter((event) => event.key === "Escape"),
          map(() => false),
        ),
      ),
    );
  }

  /** `showApp`: whether the full app is shown next, so the platform keeps the app active. */
  private async leaveModalMode(showApp: boolean): Promise<void> {
    await this.desktopSettingsService.setModalMode(false, undefined, undefined, undefined, {
      showApp,
    });
    await this.accountService.setShowHeader(true);
    const title = this.titleToRestore();
    if (title != null) {
      document.title = title;
      this.titleToRestore.set(null);
    }
  }
}
