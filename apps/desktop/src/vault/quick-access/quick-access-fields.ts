import { CipherType, FieldType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { CopyAction } from "@bitwarden/vault";

/** One copyable attribute of an item, as Quick Access lists it. */
export type QuickAccessField = {
  /** The action's label, already translated, e.g. "Copy password". */
  copyLabel: string;
  /** Shown dimmed beside the label, to tell apart entries with the same label. */
  detail?: string;
  /** The raw value. For a TOTP field it is the secret; the copy turns it into a code. */
  value: string;
  /**
   * How the copy is made. With an action, the vault's copy service applies its rules
   * (master password re-prompt, TOTP access, event logging); without one the value is
   * copied as is, for fields that carry no protection anywhere else either.
   */
  action?: CopyAction;
};

type Translate = (key: string, ...args: string[]) => string;

/**
 * The copyable attributes of an item, in display order. Empty values are left out.
 */
export function quickAccessFields(cipher: CipherView, t: Translate): QuickAccessField[] {
  const fields: (QuickAccessField | null)[] = [];
  const field = (
    copyLabel: string,
    value: string | null | undefined,
    action?: CopyAction,
  ): QuickAccessField | null => (value ? { copyLabel, value, action } : null);

  switch (cipher.type) {
    case CipherType.Login: {
      // Several websites: each entry shows its address, so they can be told apart.
      const uris = [...new Set((cipher.login.uris ?? []).map((u) => u.uri))];
      fields.push(
        field(t("copyUsername"), cipher.login.username, "username"),
        field(t("copyPassword"), cipher.login.password, "password"),
        field(t("copyVerificationCode"), cipher.login.totp, "totp"),
        ...uris.map((uri) => {
          const entry = field(t("copyUri"), uri);
          return entry && uris.length > 1 ? { ...entry, detail: uri } : entry;
        }),
      );
      break;
    }
    case CipherType.Card:
      fields.push(
        field(t("copyCustomField", t("cardholderName")), cipher.card.cardholderName),
        field(t("copyNumber"), cipher.card.number, "cardNumber"),
        field(t("copyCustomField", t("expiration")), cipher.card.expiration),
        field(t("copySecurityCode"), cipher.card.code, "securityCode"),
      );
      break;
    case CipherType.Identity:
      fields.push(
        field(t("copyName"), cipher.identity.fullName),
        field(t("copyUsername"), cipher.identity.username, "username"),
        field(t("copyEmail"), cipher.identity.email, "email"),
        field(t("copyPhone"), cipher.identity.phone, "phone"),
        field(t("copyAddress"), cipher.identity.fullAddressForCopy, "address"),
      );
      break;
    case CipherType.SshKey:
      fields.push(
        field(t("copyPrivateKey"), cipher.sshKey.privateKey, "privateKey"),
        field(t("copyPublicKey"), cipher.sshKey.publicKey, "publicKey"),
        field(t("copyFingerprint"), cipher.sshKey.keyFingerprint, "keyFingerprint"),
      );
      break;
  }

  for (const custom of cipher.fields ?? []) {
    const label = t("copyCustomField", custom.name ?? t("value"));
    if (custom.type === FieldType.Hidden) {
      fields.push(field(label, custom.value, "hiddenField"));
    } else if (custom.type === FieldType.Text || custom.type === FieldType.Boolean) {
      fields.push(field(label, custom.value));
    }
  }

  fields.push(field(t("copyNotes"), cipher.notes, "secureNote"));

  return fields.filter((f): f is QuickAccessField => f != null);
}

/**
 * The keyboard shortcut of a copy action, shown beside it and handled anywhere in the panel.
 * Keys as `bit-kbd` takes them: "modifier" is Ctrl, or ⌘ on macOS.
 */
export const COPY_SHORTCUTS: Partial<Record<CopyAction, string[]>> = {
  username: ["modifier", "C"],
  password: ["modifier", "Shift", "C"],
  totp: ["modifier", "Alt", "C"],
};
