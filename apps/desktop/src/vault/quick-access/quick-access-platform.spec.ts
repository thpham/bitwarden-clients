import { BrowserWindow } from "electron";
import { mock, MockProxy } from "jest-mock-extended";

import {
  createQuickAccessPlatform,
  DefaultQuickAccessPlatform,
  ElectronAppLike,
  MacQuickAccessPlatform,
} from "./quick-access-platform";

describe("Quick Access platform", () => {
  let win: MockProxy<BrowserWindow>;
  let app: MockProxy<ElectronAppLike>;

  const order = (...fns: jest.Mock[]) => fns.map((fn) => fn.mock.invocationCallOrder[0]);

  beforeEach(() => {
    win = mock<BrowserWindow>();
    app = mock<ElectronAppLike>();
  });

  describe("macOS", () => {
    let platform: MacQuickAccessPlatform;

    beforeEach(() => {
      platform = new MacQuickAccessPlatform(app);
    });

    it("shows the popup over every Space and full-screen app, then takes the focus", () => {
      platform.showPopup(win);

      expect(win.setVisibleOnAllWorkspaces).toHaveBeenCalledWith(true, {
        visibleOnFullScreen: true,
      });
      expect(win.setAlwaysOnTop).toHaveBeenCalledWith(true, "floating");
      expect(win.show).toHaveBeenCalled();
      expect(app.focus).toHaveBeenCalledWith({ steal: true });
      const [visibleEverywhere, onTop, show, focus] = order(
        win.setVisibleOnAllWorkspaces,
        win.setAlwaysOnTop,
        win.show,
        app.focus,
      );
      expect(visibleEverywhere).toBeLessThan(show);
      expect(onTop).toBeLessThan(show);
      expect(show).toBeLessThan(focus);
    });

    it("hides the app on leaving, so macOS gives the focus back to the previous app", () => {
      platform.leavePopup(win, false);

      expect(win.setVisibleOnAllWorkspaces).toHaveBeenCalledWith(false);
      expect(win.setAlwaysOnTop).toHaveBeenCalledWith(false);
      expect(win.hide).toHaveBeenCalled();
      expect(app.hide).toHaveBeenCalled();
      const [hideWindow, hideApp] = order(win.hide, app.hide);
      expect(hideWindow).toBeLessThan(hideApp);
    });

    it("keeps the app when it comes back after Quick Access", () => {
      platform.leavePopup(win, true);

      expect(win.hide).toHaveBeenCalled();
      expect(app.hide).not.toHaveBeenCalled();
    });
  });

  describe("default (Linux, and Windows for now)", () => {
    let platform: DefaultQuickAccessPlatform;

    beforeEach(() => {
      platform = new DefaultQuickAccessPlatform();
    });

    it("adds nothing when showing the popup", () => {
      platform.showPopup(win);

      expect(win.show).toHaveBeenCalled();
      expect(win.setVisibleOnAllWorkspaces).not.toHaveBeenCalled();
    });

    it("only hides the window on leaving", () => {
      platform.leavePopup(win, false);

      expect(win.hide).toHaveBeenCalled();
      expect(app.hide).not.toHaveBeenCalled();
    });
  });

  it.each([
    ["darwin", MacQuickAccessPlatform],
    ["win32", DefaultQuickAccessPlatform],
    ["linux", DefaultQuickAccessPlatform],
  ] as const)("uses the right implementation on %s", (platform, implementation) => {
    expect(createQuickAccessPlatform(platform, app)).toBeInstanceOf(implementation);
  });
});
