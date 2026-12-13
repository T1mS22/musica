/**
 * Worker entry: serves the small Deezer API proxy under /api and routes
 * WebSocket connections under /parties/room/<code> to the Room Durable Object.
 * Everything else is served from the built Svelte app (static assets).
 */
import { DeezerError, getGenres, resolvePlaylist, searchPlaylists, type DeezerPlaylist } from "./deezer";

import { Room } from "./room";

export { Room };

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
