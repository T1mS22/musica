/** The groups this browser knows, and the requests for their saved games. */
import { groupTag } from "../../shared/group-tag";
import { GROUP_ID, type GameDetail, type GroupOverview } from "../../shared/stats";

const GROUPS_KEY = "songquiz:groups";
const LAST_KEY = "songquiz:group";

export interface SavedGroup {
  id: string;
  name: string;
  /** Public fingerprint, to recognize the group a room uses. */
  tag: string;
}

function load(): SavedGroup[] {
  try {
    const list = JSON.parse(localStorage.getItem(GROUPS_KEY) ?? "[]") as SavedGroup[];
    return Array.isArray(list) ? list.filter((g) => GROUP_ID.test(g?.id)) : [];
  } catch {
    return [];
  }
}

export const groups = $state({ saved: load() });

/** Adds the group, or updates its name. */
export async function rememberGroup(id: string, name: string): Promise<void> {
  const tag = await groupTag(id);
  groups.saved = [{ id, name, tag }, ...groups.saved.filter((g) => g.id !== id)];
  localStorage.setItem(GROUPS_KEY, JSON.stringify(groups.saved));
}

export function forgetGroup(id: string) {
  groups.saved = groups.saved.filter((g) => g.id !== id);
  localStorage.setItem(GROUPS_KEY, JSON.stringify(groups.saved));
  if (lastGroup() === id) setLastGroup(null);
}

/** The group the host used last; new rooms start with it. */
export function lastGroup(): string | null {
  const id = localStorage.getItem(LAST_KEY);
  return id && groups.saved.some((g) => g.id === id) ? id : null;
}

export function setLastGroup(id: string | null) {
  if (id) localStorage.setItem(LAST_KEY, id);
  else localStorage.removeItem(LAST_KEY);
}

/** The id sits behind the # so it is never sent to the server as part of an address. */
export function groupPath(id: string): string {
  return `/stats#${id}`;
}

async function request<T>(path: string, id: string | null, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: { ...(id ? { "X-Group": id } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? "Der Server antwortet gerade nicht.");
  return data;
}

export async function createGroup(name: string): Promise<string> {
  const group = await request<{ id: string; name: string }>("/api/groups", null, "POST", { name });
  await rememberGroup(group.id, group.name);
  return group.id;
}

export const loadOverview = (id: string) => request<GroupOverview>("/api/group", id);
export const loadGame = (id: string, game: number) => request<GameDetail>(`/api/group/games/${game}`, id);
export const deleteGame = (id: string, game: number) => request<unknown>(`/api/group/games/${game}`, id, "DELETE");
export const mergePlayers = (id: string, from: number, into: number) =>
  request<unknown>("/api/group/merge", id, "POST", { from, into });
