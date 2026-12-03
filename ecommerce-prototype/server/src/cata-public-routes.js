import { CataError } from "./cata.js";
import { createRateLimiter } from "./rate-limit.js";

const bearer = (header) => /^Bearer\s+(\S+)$/i.exec(header ?? "")?.[1] ?? null;

export async function cataPublicRoutes(app) {
  const { cata } = app.deps;
  const joinLimiter = createRateLimiter({ max: 120, now: app.deps.now });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof CataError) return reply.code(err.status).send({ error: err.message, code: err.code });
    throw err;
  });

  app.post("/:code/join", async (req, reply) => {
    if (!joinLimiter.take(req.ip)) {
      return reply.code(429).send({ error: "Hay muchas personas entrando a la vez. Intenta de nuevo en un momento.", code: "rate_limited" });
    }
    const { token } = cata.join(req.params.code, req.body?.name);
    return reply.code(201).send({ token });
  });

  // No per-IP limit: one venue address carries every phone, and this is a single indexed read.
  app.get("/:code/state", async (req, reply) => {
    const state = cata.guestState(req.params.code, bearer(req.headers.authorization));
    if (req.query?.v !== undefined && String(state.version) === req.query.v) return reply.code(204).send();
    return state;
  });
}
