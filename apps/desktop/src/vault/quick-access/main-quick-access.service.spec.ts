import { mock, MockProxy } from "jest-mock-extended";
import { BehaviorSubject } from "rxjs";

import { MessageSender } from "@bitwarden/common/platform/messaging";
import { LogService } from "@bitwarden/logging";

import { GlobalShortcutLike, MainQuickAccessService } from "./main-quick-access.service";
import { QuickAccessSettingsService } from "./quick-access-settings.service";

describe("MainQuickAccessService", () => {
  let enabled$: BehaviorSubject<boolean>;
  let shortcut$: BehaviorSubject<string[]>;
  let globalShortcut: MockProxy<GlobalShortcutLike>;
  let messagingService: MockProxy<MessageSender>;
  let service: MainQuickAccessService;

  const statuses = () =>
    messagingService.send.mock.calls
      .filter(([command]) => command === "quickAccessShortcutStatus")
      .map(([, arg]) => (arg as { status: string }).status);
  const lastStatus = () => statuses().at(-1);

  beforeEach(() => {
    enabled$ = new BehaviorSubject(false);
    shortcut$ = new BehaviorSubject(["CommandOrControl", "Shift", "Space"]);
    const settings = mock<QuickAccessSettingsService>();
    Object.defineProperty(settings, "enabled$", { value: enabled$ });
    Object.defineProperty(settings, "shortcut$", { value: shortcut$ });

    globalShortcut = mock<GlobalShortcutLike>();
    globalShortcut.register.mockReturnValue(true);
    globalShortcut.isRegistered.mockReturnValue(false);
    messagingService = mock<MessageSender>();

    service = new MainQuickAccessService(
      settings,
      messagingService,
      mock<LogService>(),
      globalShortcut,
    );
  });

  afterEach(() => service.dispose());

  it("does nothing before init", () => {
    enabled$.next(true);

    expect(globalShortcut.register).not.toHaveBeenCalled();
    expect(messagingService.send).not.toHaveBeenCalled();
  });

  it("registers nothing while the setting is off", () => {
    service.init();

    expect(globalShortcut.register).not.toHaveBeenCalled();
    expect(lastStatus()).toBe("off");
  });

  it("registers the shortcut when on, and opens Quick Access when it is pressed", () => {
    enabled$.next(true);
    service.init();

    expect(globalShortcut.register).toHaveBeenCalledWith(
      "CommandOrControl+Shift+Space",
      expect.any(Function),
    );
    expect(lastStatus()).toBe("registered");

    const onPress = globalShortcut.register.mock.calls[0][1];
    onPress();
    expect(messagingService.send).toHaveBeenCalledWith("openQuickAccess");
  });

  it("swaps the registration when the shortcut changes", () => {
    enabled$.next(true);
    service.init();

    shortcut$.next(["Alt", "K"]);

    expect(globalShortcut.unregister).toHaveBeenCalledWith("CommandOrControl+Shift+Space");
    expect(globalShortcut.register).toHaveBeenLastCalledWith("Alt+K", expect.any(Function));
    expect(globalShortcut.unregister.mock.invocationCallOrder[0]).toBeLessThan(
      globalShortcut.register.mock.invocationCallOrder[1],
    );
  });

  it("unregisters when turned off", () => {
    enabled$.next(true);
    service.init();

    enabled$.next(false);

    expect(globalShortcut.unregister).toHaveBeenCalledWith("CommandOrControl+Shift+Space");
    expect(lastStatus()).toBe("off");
  });

  it("reports a shortcut the system refuses, and never unregisters it", () => {
    globalShortcut.register.mockReturnValue(false);
    enabled$.next(true);
    service.init();

    expect(lastStatus()).toBe("unavailable");

    shortcut$.next(["Alt", "K"]);
    expect(globalShortcut.unregister).not.toHaveBeenCalled();
  });

  it("treats a stored shortcut that is not valid as unavailable", () => {
    shortcut$.next(["Space"]);
    enabled$.next(true);

    expect(() => service.init()).not.toThrow();
    expect(globalShortcut.register).not.toHaveBeenCalled();
    expect(lastStatus()).toBe("unavailable");
  });

  it("leaves alone a shortcut another part of the app holds (auto-type)", () => {
    globalShortcut.isRegistered.mockReturnValue(true);
    enabled$.next(true);
    service.init();

    expect(globalShortcut.register).not.toHaveBeenCalled();
    expect(globalShortcut.unregister).not.toHaveBeenCalled();
    expect(lastStatus()).toBe("unavailable");
  });

  it("holds one registration at most when toggled off and on", () => {
    enabled$.next(true);
    service.init();
    enabled$.next(false);
    enabled$.next(true);

    expect(globalShortcut.register).toHaveBeenCalledTimes(2);
    expect(globalShortcut.unregister).toHaveBeenCalledTimes(1);
  });

  it("sends the current status again on request", () => {
    enabled$.next(true);
    service.init();
    messagingService.send.mockClear();

    service.sendStatus();

    expect(statuses()).toEqual(["registered"]);
  });

  it("unregisters its shortcut on dispose", () => {
    enabled$.next(true);
    service.init();

    service.dispose();

    expect(globalShortcut.unregister).toHaveBeenCalledWith("CommandOrControl+Shift+Space");
  });
});
