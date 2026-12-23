/** The door: checks where a connection comes from and passes it to its room. */
import type { Env } from "./room.ts";
export { Room } from "./room.ts";

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url), code = /^\/room\/([A-Z0-9]{2,12})$/.exec(pathname)?.[1];
    if (!code) return new Response("EKIAS in EKEA: the game server is running.\n", { status: pathname === "/" ? 200 : 404 });
    const origin = request.headers.get("Origin") ?? "";
    if (origin !== env.SITE_ORIGIN && !LOCAL.test(origin)) return new Response("Only the game's own site can connect.\n", { status: 403 });
    if (request.headers.get("Upgrade") !== "websocket") return new Response("This address is for WebSocket connections.\n", { status: 426 });
    // The region around Singapore. Only the very first connection to a room decides where it lives.
    return env.ROOM.get(env.ROOM.idFromName(code), { locationHint: "apac-se" }).fetch(request);
  },
} satisfies ExportedHandler<Env>;
