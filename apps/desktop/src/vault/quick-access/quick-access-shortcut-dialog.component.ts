import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";

import { DeviceType } from "@bitwarden/common/enums";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import {
  ButtonModule,
  DIALOG_DATA,
  DialogModule,
  DialogRef,
  DialogService,
  FormFieldModule,
} from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

import {
  captureQuickAccessShortcut,
  formatQuickAccessShortcut,
  isQuickAccessShortcut,
} from "./quick-access-shortcut";

export interface QuickAccessShortcutDialogData {
  /** The shortcut in use, shown until a new one is pressed. */
  shortcut: string[];
}

/** Captures a new Quick Access shortcut. Closes with its keys on Save, undefined on Cancel. */
@Component({
  selector: "app-quick-access-shortcut-dialog",
  templateUrl: "quick-access-shortcut-dialog.component.html",
  imports: [ButtonModule, DialogModule, FormFieldModule, I18nPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuickAccessShortcutDialogComponent {
  private readonly dialogRef = inject<DialogRef<string[] | undefined>>(DialogRef);
  private readonly data = inject<QuickAccessShortcutDialogData>(DIALOG_DATA);
  private readonly isMac = inject(PlatformUtilsService).getDevice() === DeviceType.MacOsDesktop;

  /** The keys pressed in the field; null until a valid shortcut is pressed. */
  private readonly captured = signal<string[] | null>(null);

  protected readonly display = computed(() =>
    formatQuickAccessShortcut(this.captured() ?? this.data.shortcut, this.isMac),
  );
  protected readonly canSave = computed(() => isQuickAccessShortcut(this.captured()));

  static open(dialogService: DialogService, data: QuickAccessShortcutDialogData) {
    return dialogService.open<string[] | undefined, QuickAccessShortcutDialogData>(
      QuickAccessShortcutDialogComponent,
      { data },
    );
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === "Tab" || event.key === "Escape") {
      return; // Keep moving the focus and closing the dialog working.
    }
    event.preventDefault();
    const keys = captureQuickAccessShortcut(event, this.isMac);
    if (keys != null) {
      this.captured.set(keys);
    }
  }

  /** Only keyboard capture may set the shortcut, so pasted or dropped text is ignored. */
  protected onTextInsert(event: Event): void {
    event.preventDefault();
  }

  protected save(): void {
    const keys = this.captured();
    if (isQuickAccessShortcut(keys)) {
      void this.dialogRef.close(keys);
    }
  }

  protected cancel(): void {
    void this.dialogRef.close(undefined);
  }
}
