import type { IncomingMessage } from "node:http";
import { loadEnv, type Plugin } from "vite";
import { createApiFromEnv } from "./from-env.ts";

/** Runs the same API as the Netlify function inside `npm run dev`. It is never part of the built site. */
export function devApi(): Plugin {
  return {
    name: "dev-api",
    apply: "serve",
    configureServer(server) {
      const api = createApiFromEnv(loadEnv("development", server.config.root, ""));
      server.middlewares.use(async (request, response, next) => {
        if (!request.url?.startsWith("/api/")) return next();
        try {
          const answer = await api(await toWebRequest(request), { waitUntil: () => {} });
          response.writeHead(answer.status, Object.fromEntries(answer.headers));
          response.end(await answer.text());
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

async function toWebRequest(request: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return new Request(`http://localhost${request.url}`, {
    method: request.method,
    headers: Object.entries(request.headers).flatMap(([name, value]) =>
      typeof value === "string" ? [[name, value] as [string, string]] : [],
    ),
    body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
  });
}
