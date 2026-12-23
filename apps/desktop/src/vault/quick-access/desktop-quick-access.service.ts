import { DestroyRef, inject, Injectable, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Router } from "@angular/router";
import { concatMap, firstValueFrom } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { CommandDefinition, MessageListener } from "@bitwarden/common/platform/messaging";
import { LogService } from "@bitwarden/logging";

import { DesktopSettingsService } from "../../platform/services/desktop-settings.service";

import { OPEN_QUICK_ACCESS_COMMAND } from "./quick-access-command";

const OPEN_QUICK_ACCESS = new CommandDefinition<Record<string, never>>(OPEN_QUICK_ACCESS_COMMAND);

export const QUICK_ACCESS_ROUTE = "quick-access";

const QUICK_ACCESS_SIZE = { width: 580, height: 440 };

/**
 * Opens and closes Quick Access: a small always-on-top search window, in the spirit of
 * 1Password's, to find an item and copy one of its fields without the full app.
 *
 * It reuses the passkey modal mode: the main window shrinks to a popup and shows the
 * Quick Access route, so the panel works on the already unlocked vault and decrypted
 * values never leave this renderer.
 */
@Injectable({ providedIn: "root" })
export class DesktopQuickAccessService {
  private readonly messageListener = inject(MessageListener);
  private readonly authService = inject(AuthService);
  private readonly accountService = inject(AccountService);
  private readonly desktopSettingsService = inject(DesktopSettingsService);
  private readonly router = inject(Router);
  private readonly logService = inject(LogService);
  private readonly destroyRef = inject(DestroyRef);

  /** The last search, offered again (selected) on the next opening. Memory only. */
  readonly lastQuery = signal("");

  /**
   * The full app's page when Quick Access opened over it, shown again on close; null
   * when the window was hidden (the usual case: the app sits in the tray).
   */
  private readonly appUrlToRestore = signal<string | null>(null);

  init() {
    this.messageListener
      .messages$(OPEN_QUICK_ACCESS)
      .pipe(
        concatMap(() => this.open()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  async open(): Promise<void> {
    try {
      const status = await firstValueFrom(this.authService.activeAccountStatus$);
      if (status !== AuthenticationStatus.Unlocked) {
        // The prototype unlocks in the full window; Quick Access opens on the next shortcut.
        ipc.platform.focusWindow();
        return;
      }

      const modalMode = await firstValueFrom(this.desktopSettingsService.modalMode$);
      if (modalMode?.isModalModeActive) {
        // Already open (the shortcut pressed twice), or a passkey prompt owns the window.
        ipc.platform.focusWindow();
        return;
      }

      // Quick Access borrows the main window. A visible one is hidden first: window
      // managers apply their rules when a window appears, so a tiled app window would
      // otherwise keep its tile instead of becoming the floating popup.
      if (await ipc.platform.isWindowVisible()) {
        this.appUrlToRestore.set(this.router.url);
        ipc.platform.hideWindow();
      } else {
        this.appUrlToRestore.set(null);
      }

      // Route first, modal mode last: the window then shows (maps) with the Quick Access
      // title already set, which window managers such as Hyprland match to float it.
      await this.accountService.setShowHeader(false);
      await this.router.navigate([QUICK_ACCESS_ROUTE]);
      await this.desktopSettingsService.setModalMode(true, false, undefined, QUICK_ACCESS_SIZE);
    } catch (e) {
      this.logService.error("[QuickAccess] Failed to open", e);
    }
  }

  async close(): Promise<void> {
    // Leaving modal mode restores the main window's styles and hides it.
    await this.leaveModalMode();
    const appUrl = this.appUrlToRestore();
    await this.router.navigateByUrl(appUrl ?? "/");
    if (appUrl != null) {
      // The full app was open before: bring it back as it was.
      ipc.platform.focusWindow();
    }
  }

  /** Closes Quick Access and shows the item in the full app. */
  async openInApp(cipherId: string): Promise<void> {
    await this.leaveModalMode();
    await this.router.navigate(["/vault"], { queryParams: { itemId: cipherId } });
    ipc.platform.focusWindow();
  }

  private async leaveModalMode(): Promise<void> {
    await this.desktopSettingsService.setModalMode(false);
    await this.accountService.setShowHeader(true);
  }
}
