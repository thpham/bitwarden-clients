import { NO_ERRORS_SCHEMA, signal } from "@angular/core";
import { ComponentFixture, fakeAsync, flush, TestBed, tick } from "@angular/core/testing";
import { mock, MockProxy } from "jest-mock-extended";
import { of } from "rxjs";

import { IconComponent as VaultIconComponent } from "@bitwarden/angular/vault/components/icon.component";
import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { SearchService } from "@bitwarden/common/vault/abstractions/search.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { LoginUriView } from "@bitwarden/common/vault/models/view/login-uri.view";
import { LoginView } from "@bitwarden/common/vault/models/view/login.view";
import { BitKbdComponent } from "@bitwarden/components";
import { BitTotpCountdownComponent, CopyCipherFieldService } from "@bitwarden/vault";

import { DesktopQuickAccessService } from "./desktop-quick-access.service";
import { QuickAccessComponent } from "./quick-access.component";

const login = (
  id: string,
  name: string,
  props: Partial<LoginView> & { website?: string },
  deleted = false,
) => {
  const cipher = new CipherView();
  cipher.id = id;
  cipher.name = name;
  cipher.type = CipherType.Login;
  const { website, ...loginProps } = props;
  cipher.login = Object.assign(new LoginView(), loginProps);
  if (website) {
    cipher.login.uris = [Object.assign(new LoginUriView(), { uri: website })];
  }
  if (deleted) {
    cipher.deletedDate = new Date();
  }
  return cipher;
};

const github = login("github", "GitHub", {
  username: "alice",
  password: "hunter2",
  totp: "JBSWY3DPEHPK3PXP",
  website: "https://github.com/",
});
const gitlab = login("gitlab", "GitLab", { username: "bob", password: "swordfish" });
const trashed = login("trashed", "Git in the trash", { username: "eve" }, true);

describe("QuickAccessComponent", () => {
  let fixture: ComponentFixture<QuickAccessComponent>;
  let copyCipherFieldService: MockProxy<CopyCipherFieldService>;
  let platformUtilsService: MockProxy<PlatformUtilsService>;
  let quickAccessService: {
    close: jest.Mock;
    openInApp: jest.Mock;
    lastQuery: ReturnType<typeof signal<string>>;
  };

  const el = () => fixture.nativeElement as HTMLElement;
  const input = () => el().querySelector("input") as HTMLInputElement;
  const options = () => [...el().querySelectorAll('[role="option"]')] as HTMLElement[];
  const menuItems = () => [...el().querySelectorAll('[role="menuitem"]')] as HTMLElement[];
  const selectedName = () =>
    options()
      .find((o) => o.getAttribute("aria-selected") === "true")
      ?.querySelector(".tw-font-semibold")?.textContent;

  /** Settles the search debounce, pending copies and rendering. */
  const settle = () => {
    tick(100);
    flush();
    fixture.detectChanges();
  };

  const search = (text: string) => {
    input().value = text;
    input().dispatchEvent(new Event("input"));
    settle();
  };

  const press = (key: string, modifiers: KeyboardEventInit = {}) => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...modifiers }));
    settle();
  };

  beforeEach(async () => {
    // jsdom has no layout, hence no scrollIntoView.
    Element.prototype.scrollIntoView = jest.fn();

    const cipherService = mock<CipherService>();
    cipherService.cipherViews$.mockReturnValue(of([gitlab, trashed, github]));
    const accountService = mock<AccountService>();
    accountService.activeAccount$ = of({ id: "user-1" } as Account);
    const searchService = mock<SearchService>();
    // Stand-in for the vault search: case-insensitive name match.
    searchService.searchCiphers.mockImplementation(async (_userId, _orgId, query, ciphers) =>
      ciphers.filter((c) => c.name.toLowerCase().includes(query.toLowerCase())),
    );
    const i18nService = mock<I18nService>();
    i18nService.t.mockImplementation((key: string) => key);

    copyCipherFieldService = mock<CopyCipherFieldService>();
    copyCipherFieldService.copy.mockResolvedValue(true);
    platformUtilsService = mock<PlatformUtilsService>();
    quickAccessService = {
      close: jest.fn().mockResolvedValue(undefined),
      openInApp: jest.fn().mockResolvedValue(undefined),
      lastQuery: signal(""),
    };

    await TestBed.configureTestingModule({
      imports: [QuickAccessComponent],
      providers: [
        { provide: CipherService, useValue: cipherService },
        { provide: AccountService, useValue: accountService },
        { provide: SearchService, useValue: searchService },
        { provide: I18nService, useValue: i18nService },
        { provide: CopyCipherFieldService, useValue: copyCipherFieldService },
        { provide: PlatformUtilsService, useValue: platformUtilsService },
        { provide: DesktopQuickAccessService, useValue: quickAccessService },
      ],
    })
      // Favicons, the TOTP countdown and key caps need services of their own; they are
      // decoration here.
      .overrideComponent(QuickAccessComponent, {
        remove: { imports: [VaultIconComponent, BitTotpCountdownComponent, BitKbdComponent] },
        add: { schemas: [NO_ERRORS_SCHEMA] },
      })
      .compileComponents();
  });

  // Created inside each fakeAsync test, so the search debounce runs on its fake clock.
  const create = () => {
    fixture = TestBed.createComponent(QuickAccessComponent);
    fixture.detectChanges();
    // Lets the first render select the (empty) last search, as when the window opens.
    settle();
  };

  describe("search", () => {
    it("lists nothing for an empty search", fakeAsync(() => {
      create();
      settle();

      expect(options()).toHaveLength(0);
    }));

    it("lists the matches by name, leaving out deleted items, and selects the first", fakeAsync(() => {
      create();
      search("git");

      expect(options().map((o) => o.querySelector(".tw-font-semibold")?.textContent)).toEqual([
        "GitHub",
        "GitLab",
      ]);
      expect(selectedName()).toBe("GitHub");
    }));

    it("remembers the search for the next opening", fakeAsync(() => {
      create();
      search("lab");

      expect(quickAccessService.lastQuery()).toBe("lab");
    }));

    it("moves the selection with the arrow keys, within the list", fakeAsync(() => {
      create();
      search("git");

      press("ArrowDown");
      expect(selectedName()).toBe("GitLab");
      press("ArrowDown");
      expect(selectedName()).toBe("GitLab");
      press("ArrowUp");
      expect(selectedName()).toBe("GitHub");
    }));
  });

  describe("copy shortcuts", () => {
    it("copies the selected item's username with Ctrl+C, then closes", fakeAsync(() => {
      create();
      search("git");

      press("c", { ctrlKey: true });

      expect(copyCipherFieldService.copy).toHaveBeenCalledWith("alice", "username", github);
      expect(quickAccessService.close).toHaveBeenCalled();
    }));

    it("copies the password with Ctrl+Shift+C", fakeAsync(() => {
      create();
      search("git");

      press("C", { ctrlKey: true, shiftKey: true });

      expect(copyCipherFieldService.copy).toHaveBeenCalledWith("hunter2", "password", github);
    }));

    it("copies the verification code (from its secret) with Ctrl+Alt+C", fakeAsync(() => {
      create();
      search("git");

      press("c", { ctrlKey: true, altKey: true });

      expect(copyCipherFieldService.copy).toHaveBeenCalledWith("JBSWY3DPEHPK3PXP", "totp", github);
    }));

    it("copies from the item selected with the arrows", fakeAsync(() => {
      create();
      search("git");
      press("ArrowDown");

      press("c", { ctrlKey: true });

      expect(copyCipherFieldService.copy).toHaveBeenCalledWith("bob", "username", gitlab);
    }));

    it("stays open when the copy is refused, e.g. a cancelled re-prompt", fakeAsync(() => {
      create();
      copyCipherFieldService.copy.mockResolvedValue(false);
      search("git");

      press("c", { ctrlKey: true });

      expect(quickAccessService.close).not.toHaveBeenCalled();
    }));

    it("leaves Ctrl+C to the search box when part of its text is selected", fakeAsync(() => {
      create();
      search("git");
      input().setSelectionRange(0, 2);

      press("c", { ctrlKey: true });

      expect(copyCipherFieldService.copy).not.toHaveBeenCalled();
    }));

    it("copies with Ctrl+C when the last search comes back selected on opening", fakeAsync(() => {
      quickAccessService.lastQuery.set("github");
      create();
      expect(input().selectionEnd! - input().selectionStart!).toBe("github".length);

      press("c", { ctrlKey: true });

      expect(copyCipherFieldService.copy).toHaveBeenCalledWith("alice", "username", github);
    }));

    it("still copies after moving through the results of the reopened search", fakeAsync(() => {
      quickAccessService.lastQuery.set("git");
      create();
      press("ArrowDown");

      press("c", { ctrlKey: true });

      expect(copyCipherFieldService.copy).toHaveBeenCalledWith("bob", "username", gitlab);
    }));

    it("leaves Ctrl+C to the search box once the user selects in it themselves", fakeAsync(() => {
      quickAccessService.lastQuery.set("github");
      create();
      input().dispatchEvent(new MouseEvent("mousedown"));
      input().setSelectionRange(0, 3);

      press("c", { ctrlKey: true });

      expect(copyCipherFieldService.copy).not.toHaveBeenCalled();
    }));

    it("leaves Ctrl+C to the search box after Ctrl+A in the reopened search", fakeAsync(() => {
      quickAccessService.lastQuery.set("github");
      create();
      press("a", { ctrlKey: true });

      press("c", { ctrlKey: true });

      expect(copyCipherFieldService.copy).not.toHaveBeenCalled();
    }));
  });

  describe("Enter", () => {
    it("launches the selected login's website, then closes", fakeAsync(() => {
      create();
      search("github");

      press("Enter");

      expect(platformUtilsService.launchUri).toHaveBeenCalledWith("https://github.com/");
      expect(quickAccessService.close).toHaveBeenCalled();
    }));

    it("opens the item's actions when it has no website", fakeAsync(() => {
      create();
      search("gitlab");

      press("Enter");

      expect(platformUtilsService.launchUri).not.toHaveBeenCalled();
      expect(menuItems().length).toBeGreaterThan(0);
    }));
  });

  describe("item actions", () => {
    it("lists every copy, then launching and opening in the app, after →", fakeAsync(() => {
      create();
      search("github");

      press("ArrowRight");

      expect(menuItems().map((m) => m.querySelector("span span")?.textContent?.trim())).toEqual([
        "copyUsername",
        "copyPassword",
        "copyVerificationCode",
        "copyUri",
        "launchWebsite",
        "quickAccessOpenInApp",
      ]);
    }));

    it("runs the action picked with the arrows on Enter", fakeAsync(() => {
      create();
      search("github");
      press("ArrowRight");

      press("ArrowDown");
      press("Enter");

      expect(copyCipherFieldService.copy).toHaveBeenCalledWith("hunter2", "password", github);
    }));

    it("opens the item in the full app from its actions", fakeAsync(() => {
      create();
      search("github");
      press("ArrowRight");

      press("ArrowUp");
      for (let i = 0; i < 5; i++) {
        press("ArrowDown");
      }
      press("Enter");

      expect(quickAccessService.openInApp).toHaveBeenCalledWith("github");
    }));
  });

  describe("Escape", () => {
    it("steps back: from the actions, then clears the search, then closes", fakeAsync(() => {
      create();
      search("github");
      press("ArrowRight");

      press("Escape");
      expect(menuItems()).toHaveLength(0);
      expect(options()).toHaveLength(1);
      expect(quickAccessService.close).not.toHaveBeenCalled();

      press("Escape");
      expect(input().value).toBe("");
      expect(quickAccessService.close).not.toHaveBeenCalled();

      press("Escape");
      expect(quickAccessService.close).toHaveBeenCalled();
    }));
  });

  describe("focus", () => {
    it("closes when the window loses focus after having it", fakeAsync(() => {
      create();
      window.dispatchEvent(new Event("focus"));
      window.dispatchEvent(new Event("blur"));
      settle();

      expect(quickAccessService.close).toHaveBeenCalled();
    }));
  });
});
