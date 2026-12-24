import { NgClass } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { combineLatest, debounceTime, map, Observable, startWith, switchMap, tap } from "rxjs";

import { IconComponent as VaultIconComponent } from "@bitwarden/angular/vault/components/icon.component";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { SearchService } from "@bitwarden/common/vault/abstractions/search.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { BitKbdComponent, IconComponent } from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";
import { BitTotpCountdownComponent, CopyAction, CopyCipherFieldService } from "@bitwarden/vault";

import { DesktopQuickAccessService } from "./desktop-quick-access.service";
import { COPY_SHORTCUTS, QuickAccessField, quickAccessFields } from "./quick-access-fields";

/** Rows rendered at most; the search narrows a large vault long before this matters. */
const MAX_RESULTS = 200;

const byName = (a: CipherView, b: CipherView) => (a.name ?? "").localeCompare(b.name ?? "");

/** An entry of the item view: a copy, or opening the item elsewhere. */
type ItemAction = {
  label: string;
  /** Shown dimmed beside the label. */
  detail?: string;
  /** Keys as `bit-kbd` takes them. */
  shortcut?: string[];
  /** A TOTP secret: the entry shows the code's remaining validity as a countdown. */
  totpKey?: string;
  /** Starts the second group (opening the item), drawn under a separator. */
  separatorBefore?: boolean;
  run: () => Promise<void>;
};

/**
 * Quick Access, modelled on 1Password's: type to search, ↑/↓ to pick an item, Enter to
 * open its website, → for all its actions (every copyable field, open in the browser or
 * in the app). Ctrl+C, Ctrl+Shift+C and Ctrl+Alt+C copy the username, password and
 * verification code from anywhere. Escape steps back: item view, then search, then the
 * window. It also closes after a copy and when it loses focus.
 */
@Component({
  selector: "app-quick-access",
  templateUrl: "quick-access.component.html",
  imports: [
    NgClass,
    ReactiveFormsModule,
    VaultIconComponent,
    IconComponent,
    I18nPipe,
    BitKbdComponent,
    BitTotpCountdownComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: "tw-flex tw-h-full tw-flex-col tw-overflow-hidden tw-bg-bg-primary tw-text-fg-body",
    "(document:keydown)": "onKeydown($event)",
    "(window:focus)": "onWindowFocus()",
    "(window:blur)": "onWindowBlur()",
  },
})
export class QuickAccessComponent {
  private readonly cipherService = inject(CipherService);
  private readonly accountService = inject(AccountService);
  private readonly searchService = inject(SearchService);
  private readonly copyCipherFieldService = inject(CopyCipherFieldService);
  private readonly platformUtilsService = inject(PlatformUtilsService);
  private readonly i18nService = inject(I18nService);
  private readonly quickAccessService = inject(DesktopQuickAccessService);

  /**
   * The highlighted row: soft brand blue in the light theme, a lighter blue-grey in the
   * dark one, where the soft brand blue reads as too dark.
   */
  protected readonly selectedRowClass = "tw-bg-bg-brand-soft [.theme_dark_&]:tw-bg-bg-quaternary";

  private readonly searchInput = viewChild.required<ElementRef<HTMLInputElement>>("searchInput");

  protected readonly searchControl = new FormControl(this.quickAccessService.lastQuery(), {
    nonNullable: true,
  });
  protected readonly query = toSignal(this.searchControl.valueChanges, {
    initialValue: this.searchControl.value,
  });
  protected readonly results = toSignal(this.buildResults$(), {
    initialValue: [] as CipherView[],
  });
  protected readonly selectedIndex = signal(0);
  protected readonly selected = computed<CipherView | undefined>(
    () => this.results()[this.selectedIndex()],
  );

  /** The list of results, or the selected item's actions (after →). */
  protected readonly view = signal<"list" | "item">("list");
  protected readonly actionIndex = signal(0);
  protected readonly actions = computed(() => {
    const cipher = this.selected();
    return cipher ? this.buildActions(cipher) : [];
  });

  /** A copy is running; it may be waiting on the master password re-prompt dialog. */
  private readonly busy = signal(false);
  private readonly closing = signal(false);
  /** Only a window that had focus closes on blur, not one still being shown. */
  private readonly hadFocus = signal(document.hasFocus());
  /**
   * The search text is still selected as the window opened with it, not by the user: Ctrl+C
   * copies the username rather than that text.
   */
  private readonly queryPreselected = signal(false);

  constructor() {
    this.searchControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((query) => {
      this.queryPreselected.set(false);
      this.quickAccessService.lastQuery.set(query);
    });

    // The last search comes back selected: typing replaces it.
    afterNextRender(() => {
      this.searchInput().nativeElement.select();
      this.queryPreselected.set(true);
    });

    effect(() => {
      const id =
        this.view() === "item"
          ? `qa-action-${this.actionIndex()}`
          : `qa-item-${this.selectedIndex()}`;
      queueMicrotask(() => document.getElementById(id)?.scrollIntoView({ block: "nearest" }));
    });
  }

  /** "username - website" under or beside the item's name. */
  protected details(cipher: CipherView): string {
    const parts = [cipher.subTitle];
    if (cipher.type === CipherType.Login) {
      parts.push(cipher.login.uri);
    }
    return parts.filter((p) => !!p).join(" - ");
  }

  protected canLaunch(cipher: CipherView): boolean {
    return cipher.type === CipherType.Login && cipher.login.canLaunch;
  }

  protected select(index: number) {
    this.selectedIndex.set(index);
    this.searchInput().nativeElement.focus();
  }

  protected openItem() {
    if (this.selected() != null) {
      this.view.set("item");
      this.actionIndex.set(0);
    }
  }

  protected backToList() {
    this.view.set("list");
    this.searchInput().nativeElement.focus();
  }

  protected clearSearch() {
    this.searchControl.setValue("");
    this.searchInput().nativeElement.focus();
  }

  protected async run(action: ItemAction | undefined): Promise<void> {
    await action?.run();
  }

  protected async onKeydown(event: KeyboardEvent): Promise<void> {
    if (this.busy()) {
      // The re-prompt dialog owns the keyboard.
      return;
    }

    const input = this.searchInput().nativeElement;
    const ctrl = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    if (ctrl && key === "c") {
      if (
        this.view() === "list" &&
        !this.queryPreselected() &&
        input.selectionStart !== input.selectionEnd
      ) {
        return; // let the user copy their own search text
      }
      event.preventDefault();
      await this.copyAction(event.altKey ? "totp" : event.shiftKey ? "password" : "username");
      return;
    }

    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") {
      // Any other key may move or change the selection in the search box.
      this.queryPreselected.set(false);
    }

    if (ctrl && event.shiftKey && key === "o") {
      event.preventDefault();
      await this.openInApp();
      return;
    }

    switch (event.key) {
      case "Escape":
        event.preventDefault();
        if (this.view() === "item") {
          this.backToList();
        } else if (this.searchControl.value) {
          this.clearSearch();
        } else {
          await this.close();
        }
        break;
      case "ArrowDown":
        event.preventDefault();
        this.move(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        this.move(-1);
        break;
      case "ArrowRight":
        // Only at the end of the search text, so the arrow still moves the caret inside it.
        if (this.view() === "list" && input.selectionEnd === input.value.length) {
          event.preventDefault();
          this.openItem();
        }
        break;
      case "ArrowLeft":
        if (this.view() === "item") {
          event.preventDefault();
          this.backToList();
        }
        break;
      case "Enter":
        event.preventDefault();
        if (event.altKey) {
          await this.launch();
        } else if (this.view() === "item") {
          await this.run(this.actions()[this.actionIndex()]);
        } else if (this.selected() && this.canLaunch(this.selected()!)) {
          await this.launch();
        } else {
          this.openItem();
        }
        break;
    }
  }

  /** The user selects in the search box with the mouse. */
  protected onSearchMousedown() {
    this.queryPreselected.set(false);
  }

  protected onWindowFocus() {
    this.hadFocus.set(true);
  }

  protected async onWindowBlur(): Promise<void> {
    if (this.hadFocus() && !this.busy()) {
      await this.close();
    }
  }

  private buildActions(cipher: CipherView): ItemAction[] {
    const actions: ItemAction[] = quickAccessFields(cipher, (key, ...args) =>
      this.i18nService.t(key, ...args),
    ).map((field) => ({
      label: field.copyLabel,
      detail: field.detail,
      shortcut: field.action ? COPY_SHORTCUTS[field.action] : undefined,
      totpKey: field.action === "totp" ? field.value : undefined,
      run: () => this.copy(field),
    }));

    const open: ItemAction[] = [];
    if (this.canLaunch(cipher)) {
      open.push({
        label: this.i18nService.t("launchWebsite"),
        shortcut: ["Alt", "Enter"],
        run: () => this.launch(),
      });
    }
    open.push({
      label: this.i18nService.t("quickAccessOpenInApp"),
      shortcut: ["modifier", "Shift", "O"],
      run: () => this.openInApp(),
    });
    open[0].separatorBefore = actions.length > 0;

    return [...actions, ...open];
  }

  private move(delta: number) {
    const [index, count] =
      this.view() === "item"
        ? [this.actionIndex, this.actions().length]
        : [this.selectedIndex, this.results().length];
    index.update((i) => Math.min(Math.max(i + delta, 0), count - 1));
  }

  private async copyAction(action: CopyAction): Promise<void> {
    const cipher = this.selected();
    if (cipher == null) {
      return;
    }
    const field = quickAccessFields(cipher, (key, ...args) =>
      this.i18nService.t(key, ...args),
    ).find((f) => f.action === action);
    await this.copy(field);
  }

  private async copy(field: QuickAccessField | undefined): Promise<void> {
    const cipher = this.selected();
    if (field == null || cipher == null || this.busy()) {
      return;
    }

    this.busy.set(true);
    try {
      let copied = true;
      if (field.action) {
        copied = await this.copyCipherFieldService.copy(field.value, field.action, cipher);
      } else {
        this.platformUtilsService.copyToClipboard(field.value);
      }
      if (copied) {
        await this.close();
      }
    } finally {
      this.busy.set(false);
    }
  }

  private async launch(): Promise<void> {
    const cipher = this.selected();
    if (cipher == null || !this.canLaunch(cipher)) {
      return;
    }
    this.platformUtilsService.launchUri(cipher.login.launchUri);
    await this.close();
  }

  private async openInApp(): Promise<void> {
    const cipher = this.selected();
    if (cipher?.id == null || this.closing()) {
      return;
    }
    this.closing.set(true);
    await this.quickAccessService.openInApp(cipher.id);
  }

  private async close(): Promise<void> {
    if (this.closing()) {
      return;
    }
    this.closing.set(true);
    await this.quickAccessService.close();
  }

  private buildResults$(): Observable<CipherView[]> {
    const vault$ = this.accountService.activeAccount$.pipe(
      getUserId,
      switchMap((userId) =>
        this.cipherService.cipherViews$(userId).pipe(
          map((ciphers) => ({
            userId,
            ciphers: (ciphers ?? []).filter((c) => !c.isDeleted && !c.isArchived).sort(byName),
          })),
        ),
      ),
    );
    const query$ = this.searchControl.valueChanges.pipe(
      startWith(this.searchControl.value),
      debounceTime(80),
    );

    // Like 1Password, an empty search lists nothing: Quick Access is for finding.
    return combineLatest([vault$, query$]).pipe(
      switchMap(async ([{ userId, ciphers }, query]) =>
        query.trim() ? await this.searchService.searchCiphers(userId, null, query, ciphers) : [],
      ),
      map((ciphers) => ciphers.slice(0, MAX_RESULTS)),
      tap(() => {
        this.selectedIndex.set(0);
        this.view.set("list");
      }),
    );
  }
}
