import { BrowserWindow } from "electron";

import { WindowState } from "./models/domain/window-state";

// change as needed, however limited by mainwindow minimum size
const popupWidth = 600;
const popupHeight = 600;

type Position = { x: number; y: number };
type Size = { width: number; height: number };

export function applyPopupModalStyles(
  window: BrowserWindow,
  showTrafficButtons: boolean = true,
  position?: Position,
  size: Size = { width: popupWidth, height: popupHeight },
) {
  window.unmaximize();
  // The main window's minimum size would clamp a smaller popup.
  window.setMinimumSize(Math.min(size.width, popupWidth), Math.min(size.height, popupHeight));
  window.setSize(size.width, size.height);
  window.setWindowButtonVisibility?.(showTrafficButtons);
  window.setMenuBarVisibility?.(false);
  window.setResizable(false);
  window.setAlwaysOnTop(true);

  // Adjusting from full screen is a bit more hassle
  if (window.isFullScreen()) {
    window.setFullScreen(false);
    window.once("leave-full-screen", () => {
      window.setSize(size.width, size.height);
      positionWindow(window, size, position);
    });
  } else {
    // If not in full screen
    positionWindow(window, size, position);
  }
}

function positionWindow(window: BrowserWindow, size: Size, position?: Position) {
  if (position) {
    const centeredX = position.x - size.width / 2;
    const centeredY = position.y - size.height / 2;
    window.setPosition(centeredX, centeredY);
  } else {
    window.center();
  }
}

export function applyMainWindowStyles(window: BrowserWindow, existingWindowState: WindowState) {
  window.setMinimumSize(popupWidth, popupHeight);

  // need to guard against null/undefined values

  if (existingWindowState?.width && existingWindowState?.height) {
    window.setSize(Math.floor(existingWindowState.width), Math.floor(existingWindowState.height));
  }

  if (existingWindowState?.x && existingWindowState?.y) {
    window.setPosition(Math.floor(existingWindowState.x), Math.floor(existingWindowState.y));
  }

  window.setWindowButtonVisibility?.(true);
  window.setMenuBarVisibility?.(true);
  window.setResizable(true);
  window.setAlwaysOnTop(false);

  // We're currently not recovering the maximized state, mostly due to conflicts with hiding the window.
  // window.setFullScreen(existingWindowState.isMaximized);

  // if (existingWindowState.isMaximized) {
  //   window.maximize();
  // }
}
