import { map, Observable } from "rxjs";

import {
  DESKTOP_SETTINGS_DISK,
  KeyDefinition,
  StateProvider,
} from "@bitwarden/common/platform/state";

import { DEFAULT_QUICK_ACCESS_SHORTCUT } from "./quick-access-shortcut";

const QUICK_ACCESS_ENABLED = new KeyDefinition<boolean>(
  DESKTOP_SETTINGS_DISK,
  "quickAccessEnabled",
  { deserializer: (value) => value },
);

const QUICK_ACCESS_SHORTCUT = new KeyDefinition<string[]>(
  DESKTOP_SETTINGS_DISK,
  "quickAccessShortcut",
  { deserializer: (value) => value },
);

/**
 * The Quick Access shortcut setting: whether the app registers a system-wide shortcut that
 * opens Quick Access, and which one. Global, not per account: the shortcut belongs to the
 * app, and Quick Access itself handles a locked or logged-out vault.
 *
 * A plain class over the state provider, so the main process (which registers the shortcut)
 * and the renderer (the settings) both create it.
 */
export class QuickAccessSettingsService {
  private readonly enabledState = this.stateProvider.getGlobal(QUICK_ACCESS_ENABLED);
  private readonly shortcutState = this.stateProvider.getGlobal(QUICK_ACCESS_SHORTCUT);

  /** Off until the user turns it on. */
  readonly enabled$: Observable<boolean> = this.enabledState.state$.pipe(
    map((enabled) => enabled ?? false),
  );

  /** Electron key names, e.g. ["CommandOrControl", "Shift", "Space"]. */
  readonly shortcut$: Observable<string[]> = this.shortcutState.state$.pipe(
    map((shortcut) => shortcut ?? [...DEFAULT_QUICK_ACCESS_SHORTCUT]),
  );

  constructor(private readonly stateProvider: StateProvider) {}

  async setEnabled(enabled: boolean): Promise<void> {
    await this.enabledState.update(() => enabled);
  }

  async setShortcut(keys: string[]): Promise<void> {
    await this.shortcutState.update(() => keys);
  }
}
