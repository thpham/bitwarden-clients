import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { mock, MockProxy } from "jest-mock-extended";
import { BehaviorSubject, Subject } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { MessageListener, MessageSender } from "@bitwarden/common/platform/messaging";
import { LogService } from "@bitwarden/logging";

import { ModalModeState } from "../../platform/models/domain/window-state";
import { DesktopSettingsService } from "../../platform/services/desktop-settings.service";

import { DesktopQuickAccessService } from "./desktop-quick-access.service";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("DesktopQuickAccessService", () => {
  let authService: MockProxy<AuthService>;
  let accountService: MockProxy<AccountService>;
  let desktopSettingsService: MockProxy<DesktopSettingsService>;
  let router: MockProxy<Router>;
  let messages$: Subject<{ command: string; status?: string }>;
  let messageSender: MockProxy<MessageSender>;
  let activeAccountStatus$: BehaviorSubject<AuthenticationStatus>;
  let modalMode$: BehaviorSubject<ModalModeState>;
  let ipcPlatform: {
    focusWindow: jest.Mock;
    hideWindow: jest.Mock;
    isWindowVisible: jest.Mock;
  };
  let service: DesktopQuickAccessService;

  /** Unlocks the vault the way the lock screen does: the status changes, then it reports the unlock. */
  const unlockVault = () => {
    activeAccountStatus$.next(AuthenticationStatus.Unlocked);
    messages$.next({ command: "unlocked" });
  };

  const pressEscape = () =>
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

  beforeEach(() => {
    authService = mock<AuthService>();
    accountService = mock<AccountService>();
    desktopSettingsService = mock<DesktopSettingsService>();
    router = mock<Router>();
    messages$ = new Subject();
    messageSender = mock<MessageSender>();

    activeAccountStatus$ = new BehaviorSubject<AuthenticationStatus>(AuthenticationStatus.Unlocked);
    authService.activeAccountStatus$ = activeAccountStatus$;
    modalMode$ = new BehaviorSubject<ModalModeState>({ isModalModeActive: false });
    desktopSettingsService.modalMode$ = modalMode$;
    // The modal mode the service sets is what the next opening reads back.
    desktopSettingsService.setModalMode.mockImplementation(async (value) => {
      modalMode$.next({ isModalModeActive: value });
    });
    Object.defineProperty(router, "url", { get: () => "/vault?itemId=abc" });
    router.navigate.mockResolvedValue(true);
    router.navigateByUrl.mockResolvedValue(true);

    ipcPlatform = {
      focusWindow: jest.fn(),
      hideWindow: jest.fn(),
      isWindowVisible: jest.fn().mockResolvedValue(false),
    };
    (global as any).ipc = { platform: ipcPlatform };

    document.title = "Bitwarden";

    TestBed.configureTestingModule({
      providers: [
        DesktopQuickAccessService,
        { provide: AuthService, useValue: authService },
        { provide: AccountService, useValue: accountService },
        { provide: DesktopSettingsService, useValue: desktopSettingsService },
        { provide: Router, useValue: router },
        { provide: LogService, useValue: mock<LogService>() },
        { provide: MessageListener, useValue: new MessageListener(messages$) },
        { provide: MessageSender, useValue: messageSender },
      ],
    });
    service = TestBed.inject(DesktopQuickAccessService);
  });

  afterEach(() => {
    delete (global as any).ipc;
  });

  describe("open, with the vault unlocked", () => {
    it("shows Quick Access in a 580x440 popup, marked as Quick Access", async () => {
      await service.open();

      expect(router.navigate).toHaveBeenCalledWith(["quick-access"]);
      expect(desktopSettingsService.setModalMode).toHaveBeenCalledWith(
        true,
        false,
        undefined,
        { width: 580, height: 440 },
        {},
      );
    });

    it("routes and titles the window before showing it, so window manager rules match", async () => {
      let titleWhenShown: string | undefined;
      desktopSettingsService.setModalMode.mockImplementation(async (value) => {
        titleWhenShown = document.title;
        modalMode$.next({ isModalModeActive: value });
      });

      await service.open();

      expect(titleWhenShown).toBe("Bitwarden Quick Access");
      expect(router.navigate.mock.invocationCallOrder[0]).toBeLessThan(
        desktopSettingsService.setModalMode.mock.invocationCallOrder[0],
      );
    });

    it("hides a visible app window first, then brings back its page on close", async () => {
      ipcPlatform.isWindowVisible.mockResolvedValue(true);

      await service.open();
      expect(ipcPlatform.hideWindow).toHaveBeenCalled();

      await service.close();
      expect(desktopSettingsService.setModalMode).toHaveBeenLastCalledWith(
        false,
        undefined,
        undefined,
        undefined,
        { showApp: true },
      );
      expect(router.navigateByUrl).toHaveBeenCalledWith("/vault?itemId=abc");
      expect(ipcPlatform.focusWindow).toHaveBeenCalled();
    });

    it("only brings the popup forward when it is already open", async () => {
      modalMode$.next({ isModalModeActive: true });

      await service.open();

      expect(ipcPlatform.focusWindow).toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe("close", () => {
    it("leaves the popup and keeps a hidden app hidden", async () => {
      await service.open();
      await service.close();

      expect(desktopSettingsService.setModalMode).toHaveBeenLastCalledWith(
        false,
        undefined,
        undefined,
        undefined,
        { showApp: false },
      );
      expect(router.navigateByUrl).toHaveBeenCalledWith("/");
      expect(ipcPlatform.focusWindow).not.toHaveBeenCalled();
    });

    it("gives the window its own title back", async () => {
      await service.open();
      await service.close();

      expect(document.title).toBe("Bitwarden");
    });
  });

  describe("openInApp", () => {
    it("leaves the popup and shows the item in the full app", async () => {
      await service.open();
      await service.openInApp("cipher-1");

      expect(desktopSettingsService.setModalMode).toHaveBeenLastCalledWith(
        false,
        undefined,
        undefined,
        undefined,
        { showApp: true },
      );
      expect(router.navigate).toHaveBeenLastCalledWith(["/vault"], {
        queryParams: { itemId: "cipher-1" },
      });
      expect(ipcPlatform.focusWindow).toHaveBeenCalled();
      expect(document.title).toBe("Bitwarden");
    });
  });

  describe("shortcut status", () => {
    it("asks the main process for the status on init", () => {
      service.init();

      expect(messageSender.send).toHaveBeenCalledWith("getQuickAccessShortcutStatus");
    });

    it("starts off and follows the status the main process reports", () => {
      expect(service.shortcutStatus()).toBe("off");

      service.init();
      messages$.next({ command: "quickAccessShortcutStatus", status: "unavailable" });

      expect(service.shortcutStatus()).toBe("unavailable");
    });
  });

  describe("open, with the vault locked", () => {
    beforeEach(() => activeAccountStatus$.next(AuthenticationStatus.Locked));

    it("shows the lock screen in the popup, without its redirect to the vault", async () => {
      void service.open();
      await tick();

      expect(router.navigate).toHaveBeenCalledWith(["/lock", { "disable-redirect": true }]);
      expect(desktopSettingsService.setModalMode).toHaveBeenCalledWith(
        true,
        false,
        undefined,
        { width: 580, height: 440 },
        {},
      );
      expect(document.title).toBe("Bitwarden Quick Access");
    });

    it("moves on to the search once the lock screen reports the unlock", async () => {
      const opened = service.open();
      await tick();

      unlockVault();
      await opened;

      expect(router.navigate).toHaveBeenLastCalledWith(["quick-access"]);
    });

    it("stays on the lock screen until it has finished unlocking", async () => {
      void service.open();
      await tick();

      // The status changes before the lock screen is done (migrations, sync);
      // leaving now would destroy it mid-unlock.
      activeAccountStatus$.next(AuthenticationStatus.Unlocked);
      await tick();

      expect(router.navigate).not.toHaveBeenCalledWith(["quick-access"]);
    });

    it("opens the full app when no account is logged in", async () => {
      activeAccountStatus$.next(AuthenticationStatus.LoggedOut);

      await service.open();

      expect(ipcPlatform.focusWindow).toHaveBeenCalled();
      expect(desktopSettingsService.setModalMode).not.toHaveBeenCalled();
    });

    it("closes the popup on Escape instead of waiting for the unlock", async () => {
      const opened = service.open();
      await tick();

      pressEscape();
      await opened;

      expect(desktopSettingsService.setModalMode).toHaveBeenLastCalledWith(
        false,
        undefined,
        undefined,
        undefined,
        { showApp: false },
      );
      expect(router.navigate).not.toHaveBeenCalledWith(["quick-access"]);
      // A later unlock no longer opens anything.
      unlockVault();
      await tick();
      expect(router.navigate).not.toHaveBeenCalledWith(["quick-access"]);
    });
  });
});
