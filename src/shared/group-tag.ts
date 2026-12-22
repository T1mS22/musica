/**
 * A short public fingerprint of a secret group id. The room shows it to everyone, so a browser that
 * knows the group can recognize it, while nobody can work out the id from it.
 */
export async function groupTag(id: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`songquiz-group:${id}`));
  return [...new Uint8Array(hash)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}
