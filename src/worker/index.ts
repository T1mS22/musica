/**
 * Worker entry: serves the small Deezer API proxy under /api and routes
 * WebSocket connections under /parties/room/<code> to the Room Durable Object.
 * Everything else is served from the built Svelte app (static assets).
 */
import { DeezerError, getGenres, resolvePlaylist, searchPlaylists, type DeezerPlaylist } from "./deezer";

import { GROUP_ID, MAX_GROUP_NAME } from "../shared/stats";
import { Group } from "./group";
import { newGroupId } from "./group-id";
import { Room } from "./room";

export { Group, Room };

export interface PlaylistSummary {
  id: number;
  title: string;
  tracks: number;
  picture: string;
  owner: string;
}

const ROOM_PATH = /^\/parties\/room\/([A-Z]{4,8})\/?$/;

export default {
  async fetch(request, _env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if (/^\/api\/groups?(\/|$)/.test(url.pathname)) return handleGroupApi(request, url, ctx.exports.Group);
    if (url.pathname.startsWith("/api/")) return handleApi(url);

    // One Room instance per room code, addressed by name so PartyServer knows it as `this.name`.
    const room = url.pathname.match(ROOM_PATH)?.[1];
    if (!room) return new Response("Not found", { status: 404 });
    const rooms = ctx.exports.Room;
    return rooms.get(rooms.idFromName(room)).fetch(request);
  },
} satisfies ExportedHandler<Env>;

async function handleApi(url: URL): Promise<Response> {
  try {
    switch (url.pathname) {
      case "/api/genres":
        return json(await getGenres(), 3600);
      case "/api/playlists/search": {
        const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
        if (!q) return json([]);
        return json((await searchPlaylists(q)).filter((p) => p.nb_tracks >= 8).map(summarize), 600);
      }
      case "/api/playlists/resolve": {
        const input = (url.searchParams.get("input") ?? "").trim().slice(0, 500);
        return json(summarize(await resolvePlaylist(input)));
      }
      default:
        return json({ error: "Unbekannter Endpunkt" }, 0, 404);
    }
  } catch (err) {
    const message = err instanceof DeezerError ? err.message : "Deezer ist gerade nicht erreichbar.";
    return json({ error: message }, 0, err instanceof DeezerError ? 400 : 502);
  }
}

/**
 * Saved games of a group. The group's id is the only protection, so it travels in a header and
 * never in the URL, where it would end up in logs.
 */
async function handleGroupApi(request: Request, url: URL, groups: DurableObjectNamespace<Group>): Promise<Response> {
  const route = `${request.method} ${url.pathname.replace(/\/\d+$/, "/:id")}`;
  if (route === "POST /api/groups") {
    const name = cleanName((await readJson(request)).name);
    if (!name) return json({ error: "Die Gruppe braucht einen Namen." }, 0, 400);
    const id = newGroupId();
    await groups.get(groups.idFromName(id)).create(name);
    return json({ id, name });
  }

  const id = request.headers.get("X-Group") ?? "";
  const missing = () => json({ error: "Diese Gruppe gibt es nicht." }, 0, 404);
  if (!GROUP_ID.test(id)) return missing();
  const group = groups.get(groups.idFromName(id));
  const gameId = Number(url.pathname.match(/\d+$/)?.[0]);
  switch (route) {
    case "GET /api/group": {
      const overview = await group.overview();
      return overview ? json(overview) : missing();
    }
    case "GET /api/group/games/:id": {
      const game = await group.game(gameId);
      return game ? json(game) : json({ error: "Dieses Spiel gibt es nicht mehr." }, 0, 404);
    }
    case "DELETE /api/group/games/:id":
      await group.deleteGame(gameId);
      return json({ ok: true });
    case "POST /api/group/merge": {
      const { from, into } = await readJson(request);
      if (!Number.isInteger(from) || !Number.isInteger(into)) return json({ error: "Ungültige Anfrage" }, 0, 400);
      const error = await group.merge(from as number, into as number);
      return error ? json({ error }, 0, 400) : json({ ok: true });
    }
    default:
      return json({ error: "Unbekannter Endpunkt" }, 0, 404);
  }
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(() => null);
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

function cleanName(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, MAX_GROUP_NAME) : "";
}

function summarize(p: DeezerPlaylist): PlaylistSummary {
  return {
    id: p.id,
    title: p.title,
    tracks: p.nb_tracks,
    picture: p.picture_medium,
    owner: p.user?.name ?? p.creator?.name ?? "",
  };
}

function json(body: unknown, maxAge = 0, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": maxAge > 0 ? `public, max-age=${maxAge}` : "no-store",
    },
  });
}
