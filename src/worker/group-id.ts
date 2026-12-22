const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";

/** A new secret group id: 26 characters with 5 random bits each. */
export function newGroupId(): string {
  return [...crypto.getRandomValues(new Uint8Array(26))].map((b) => ALPHABET[b % 32]).join("");
}
