import { ComponentFixture, TestBed } from "@angular/core/testing";
import { mock, MockProxy } from "jest-mock-extended";

import { DeviceType } from "@bitwarden/common/enums";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { DIALOG_DATA, DialogRef } from "@bitwarden/components";

import { QuickAccessShortcutDialogComponent } from "./quick-access-shortcut-dialog.component";

describe("QuickAccessShortcutDialogComponent", () => {
  let fixture: ComponentFixture<QuickAccessShortcutDialogComponent>;
  let dialogRef: MockProxy<DialogRef<string[] | undefined>>;

  const field = () =>
    fixture.nativeElement.querySelector("#quick-access-shortcut-input") as HTMLInputElement;
  const saveButton = () =>
    fixture.nativeElement.querySelector("#quick-access-shortcut-save") as HTMLButtonElement;
  // Bitwarden buttons are aria-disabled, not disabled, so they stay focusable.
  const saveDisabled = () => saveButton().getAttribute("aria-disabled") === "true";
  const cancelButton = () =>
    fixture.nativeElement.querySelector("#quick-access-shortcut-cancel") as HTMLButtonElement;

  const press = (init: KeyboardEventInit) => {
    field().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init }));
    fixture.detectChanges();
  };

  beforeEach(() => {
    dialogRef = mock<DialogRef<string[] | undefined>>();
    const platformUtilsService = mock<PlatformUtilsService>();
    platformUtilsService.getDevice.mockReturnValue(DeviceType.MacOsDesktop);
    const i18nService = mock<I18nService>();
    i18nService.t.mockImplementation((key: string) => key);

    fixture = TestBed.configureTestingModule({
      imports: [QuickAccessShortcutDialogComponent],
      providers: [
        { provide: DIALOG_DATA, useValue: { shortcut: ["CommandOrControl", "Alt", "K"] } },
        { provide: DialogRef, useValue: dialogRef },
        { provide: PlatformUtilsService, useValue: platformUtilsService },
        { provide: I18nService, useValue: i18nService },
      ],
    }).createComponent(QuickAccessShortcutDialogComponent);
    fixture.detectChanges();
  });

  it("shows the current shortcut and keeps Save disabled until a new one is pressed", () => {
    expect(field().value).toBe("⌘ ⌥ K");
    expect(saveDisabled()).toBe(true);
  });

  it("shows a captured ⌘⇧Space and enables Save", () => {
    press({ key: " ", code: "Space", metaKey: true, shiftKey: true });

    expect(field().value).toBe("⌘ ⇧ Space");
    expect(saveDisabled()).toBe(false);
  });

  it("keeps Save disabled for a lone Shift", () => {
    press({ key: "Shift", code: "ShiftLeft", shiftKey: true });

    expect(saveDisabled()).toBe(true);
  });

  it("closes with the captured keys on Save", () => {
    press({ key: " ", code: "Space", metaKey: true, shiftKey: true });

    saveButton().click();

    expect(dialogRef.close).toHaveBeenCalledWith(["CommandOrControl", "Shift", "Space"]);
  });

  it("closes without keys on Cancel", () => {
    cancelButton().click();

    expect(dialogRef.close).toHaveBeenCalledWith(undefined);
  });
});
