export class WindowState {
  width?: number;
  height?: number;
  isMaximized?: boolean;
  // TODO: displayBounds is an Electron.Rectangle.
  // We need to establish some kind of client-specific global state, similar to the way we already extend a base Account.
  displayBounds?: Electron.Rectangle;
  x?: number;
  y?: number;
  zoomFactor?: number;
}

export class ModalModeState {
  isModalModeActive = false;
  showTrafficButtons?: boolean;
  modalPosition?: { x: number; y: number }; // Modal position is often passed from the native UI
  modalSize?: { width: number; height: number }; // Defaults to the passkey popup's size
  /**
   * Set while the popup is Quick Access (not a passkey prompt). On leaving, `showApp` says
   * whether the full app comes back next, or the focus returns to the app used before.
   */
  quickAccess?: { showApp?: boolean };
}
