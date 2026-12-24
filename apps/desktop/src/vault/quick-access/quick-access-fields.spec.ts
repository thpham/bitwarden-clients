import { CipherType, FieldType } from "@bitwarden/common/vault/enums";
import { CardView } from "@bitwarden/common/vault/models/view/card.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { FieldView } from "@bitwarden/common/vault/models/view/field.view";
import { IdentityView } from "@bitwarden/common/vault/models/view/identity.view";
import { LoginUriView } from "@bitwarden/common/vault/models/view/login-uri.view";
import { LoginView } from "@bitwarden/common/vault/models/view/login.view";
import { SshKeyView } from "@bitwarden/common/vault/models/view/ssh-key.view";

import { quickAccessFields } from "./quick-access-fields";

/** Echoes the key, and its arguments in brackets, so labels can be asserted literally. */
const t = (key: string, ...args: string[]) => (args.length ? `${key}[${args.join(",")}]` : key);

const uri = (value: string) => Object.assign(new LoginUriView(), { uri: value });

const login = (props: Partial<LoginView>) => {
  const cipher = new CipherView();
  cipher.type = CipherType.Login;
  cipher.login = Object.assign(new LoginView(), props);
  return cipher;
};

/** The fields as [label, value, action, detail] rows, for literal comparisons. */
const rows = (cipher: CipherView) =>
  quickAccessFields(cipher, t).map((f) => [f.copyLabel, f.value, f.action, f.detail]);

describe("quickAccessFields", () => {
  it("lists a login's username, password, TOTP secret and website, in that order", () => {
    const cipher = login({
      username: "alice",
      password: "hunter2",
      totp: "JBSWY3DPEHPK3PXP",
      uris: [uri("https://example.com")],
    });

    expect(rows(cipher)).toEqual([
      ["copyUsername", "alice", "username", undefined],
      ["copyPassword", "hunter2", "password", undefined],
      ["copyVerificationCode", "JBSWY3DPEHPK3PXP", "totp", undefined],
      ["copyUri", "https://example.com", undefined, undefined],
    ]);
  });

  it("leaves out empty values", () => {
    const cipher = login({ username: "", password: "hunter2", totp: null as unknown as string });

    expect(rows(cipher)).toEqual([["copyPassword", "hunter2", "password", undefined]]);
  });

  it("shows each address beside its entry when a login has several websites, once each", () => {
    const cipher = login({
      uris: [
        uri("https://github.com/"),
        uri("https://github.com/login"),
        uri("https://github.com/"),
      ],
    });

    expect(rows(cipher)).toEqual([
      ["copyUri", "https://github.com/", undefined, "https://github.com/"],
      ["copyUri", "https://github.com/login", undefined, "https://github.com/login"],
    ]);
  });

  it("protects a card's number and code, not its holder or expiry", () => {
    const cipher = new CipherView();
    cipher.type = CipherType.Card;
    cipher.card = Object.assign(new CardView(), {
      cardholderName: "Alice Liddell",
      number: "4111111111111111",
      expMonth: "4",
      expYear: "2030",
      code: "123",
    });

    expect(rows(cipher)).toEqual([
      ["copyCustomField[cardholderName]", "Alice Liddell", undefined, undefined],
      ["copyNumber", "4111111111111111", "cardNumber", undefined],
      ["copyCustomField[expiration]", "04 / 2030", undefined, undefined],
      ["copySecurityCode", "123", "securityCode", undefined],
    ]);
  });

  it("lists an identity's name, username, email, phone and address", () => {
    const cipher = new CipherView();
    cipher.type = CipherType.Identity;
    cipher.identity = Object.assign(new IdentityView(), {
      firstName: "Alice",
      lastName: "Liddell",
      username: "alice",
      email: "alice@example.com",
      phone: "+41 21 000 00 00",
      address1: "1 Rabbit Hole",
      city: "Oxford",
    });

    expect(rows(cipher).map(([label, , action]) => [label, action])).toEqual([
      ["copyName", undefined],
      ["copyUsername", "username"],
      ["copyEmail", "email"],
      ["copyPhone", "phone"],
      ["copyAddress", "address"],
    ]);
    expect(rows(cipher)[0][1]).toBe("Alice Liddell");
  });

  it("lists an SSH key's private key, public key and fingerprint", () => {
    const cipher = new CipherView();
    cipher.type = CipherType.SshKey;
    cipher.sshKey = Object.assign(new SshKeyView(), {
      privateKey: "-----BEGIN OPENSSH PRIVATE KEY-----",
      publicKey: "ssh-ed25519 AAAA",
      keyFingerprint: "SHA256:abc",
    });

    expect(rows(cipher)).toEqual([
      ["copyPrivateKey", "-----BEGIN OPENSSH PRIVATE KEY-----", "privateKey", undefined],
      ["copyPublicKey", "ssh-ed25519 AAAA", "publicKey", undefined],
      ["copyFingerprint", "SHA256:abc", "keyFingerprint", undefined],
    ]);
  });

  it("protects hidden custom fields, copies text and boolean ones as is, and skips linked ones", () => {
    const field = (name: string, value: string, type: FieldType) =>
      Object.assign(new FieldView(), { name, value, type });
    const cipher = login({});
    cipher.fields = [
      field("API key", "s3cret", FieldType.Hidden),
      field("Account", "42", FieldType.Text),
      field("Admin", "true", FieldType.Boolean),
      field("Linked", "", FieldType.Linked),
    ];

    expect(rows(cipher)).toEqual([
      ["copyCustomField[API key]", "s3cret", "hiddenField", undefined],
      ["copyCustomField[Account]", "42", undefined, undefined],
      ["copyCustomField[Admin]", "true", undefined, undefined],
    ]);
  });

  it("ends with the notes, behind the secure note protection", () => {
    const cipher = new CipherView();
    cipher.type = CipherType.SecureNote;
    cipher.notes = "door code 1234";

    expect(rows(cipher)).toEqual([["copyNotes", "door code 1234", "secureNote", undefined]]);
  });
});
