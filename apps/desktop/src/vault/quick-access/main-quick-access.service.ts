import { combineLatest, Subscription } from "rxjs";

import { MessageSender } from "@bitwarden/common/platform/messaging";
import { LogService } from "@bitwarden/logging";

import {
  OPEN_QUICK_ACCESS_COMMAND,
  QUICK_ACCESS_SHORTCUT_STATUS_COMMAND,
  QuickAccessShortcutStatus,
} from "./quick-access-command";
import { QuickAccessSettingsService } from "./quick-access-settings.service";
import { isQuickAccessShortcut, toElectronAccelerator } from "./quick-access-shortcut";

/** The part of Electron's `globalShortcut` this service uses; tests pass a fake. */
export type GlobalShortcutLike = Pick<
  Electron.GlobalShortcut,
  "register" | "unregister" | "isRegistered"
>;

/**
 * Main process: registers the Quick Access shortcut with the system while the setting is
 * on, and opens Quick Access when it is pressed, with the same message as the
 * `--quick-access` flag. Tells the renderer whether the shortcut could be registered, so
 * the settings can say when another app holds it.
 *
 * It only ever unregisters the shortcut it registered itself: auto-type registers its own.
 */
export class MainQuickAccessService {
  /** The accelerator this service has registered, if any. */
  private registered: string | null = null;
  private status: QuickAccessShortcutStatus = QuickAccessShortcutStatus.Off;
  private subscription: Subscription | null = null;

  constructor(
    private readonly settings: QuickAccessSettingsService,
    private readonly messagingService: MessageSender,
    private readonly logService: LogService,
    private readonly globalShortcut: GlobalShortcutLike,
  ) {}

  /** Starts following the setting. Call once Electron is ready: shortcuts need `ready`. */
  init(): void {
    this.subscription = combineLatest([this.settings.enabled$, this.settings.shortcut$]).subscribe(
      ([enabled, shortcut]) => this.apply(enabled, shortcut),
    );
  }

  /** Sends the current status to the renderer, e.g. for settings opened later. */
  sendStatus(): void {
    this.messagingService.send(QUICK_ACCESS_SHORTCUT_STATUS_COMMAND, { status: this.status });
  }

  dispose(): void {
    this.subscription?.unsubscribe();
    this.subscription = null;
    this.unregister();
  }

  private apply(enabled: boolean, shortcut: string[]): void {
    this.unregister();
    this.status = enabled ? this.register(shortcut) : QuickAccessShortcutStatus.Off;
    this.sendStatus();
  }

  private register(shortcut: string[]): QuickAccessShortcutStatus {
    if (!isQuickAccessShortcut(shortcut)) {
      this.logService.warning("[QuickAccess] The stored shortcut is not valid.");
      return QuickAccessShortcutStatus.Unavailable;
    }

    const accelerator = toElectronAccelerator(shortcut);
    if (this.globalShortcut.isRegistered(accelerator)) {
      // Held by another part of this app (auto-type): not ours to take or to remove.
      return QuickAccessShortcutStatus.Unavailable;
    }

    const registered = this.globalShortcut.register(accelerator, () =>
      this.messagingService.send(OPEN_QUICK_ACCESS_COMMAND),
    );
    if (!registered) {
      this.logService.warning(`[QuickAccess] The system refused the shortcut ${accelerator}.`);
      return QuickAccessShortcutStatus.Unavailable;
    }

    this.registered = accelerator;
    return QuickAccessShortcutStatus.Registered;
  }

  private unregister(): void {
    if (this.registered != null) {
      this.globalShortcut.unregister(this.registered);
      this.registered = null;
    }
  }
}
