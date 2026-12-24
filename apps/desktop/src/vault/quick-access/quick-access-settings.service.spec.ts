import { firstValueFrom } from "rxjs";

import { FakeAccountService, FakeStateProvider } from "@bitwarden/common/spec";

import { QuickAccessSettingsService } from "./quick-access-settings.service";

describe("QuickAccessSettingsService", () => {
  let service: QuickAccessSettingsService;

  beforeEach(() => {
    service = new QuickAccessSettingsService(new FakeStateProvider(new FakeAccountService({})));
  });

  it("is off, with the default shortcut, until set", async () => {
    expect(await firstValueFrom(service.enabled$)).toBe(false);
    expect(await firstValueFrom(service.shortcut$)).toEqual(["CommandOrControl", "Shift", "Space"]);
  });

  it("keeps what is set", async () => {
    await service.setEnabled(true);
    await service.setShortcut(["Alt", "K"]);

    expect(await firstValueFrom(service.enabled$)).toBe(true);
    expect(await firstValueFrom(service.shortcut$)).toEqual(["Alt", "K"]);
  });
});
