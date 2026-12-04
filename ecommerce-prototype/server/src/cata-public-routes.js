import { CataError } from "./cata.js";
import { createRateLimiter } from "./rate-limit.js";

// The largest honest body (24 words of 24 characters and 280 of text, or 40 wheel ids) is under 2 kB.
const BODY_LIMIT = 8 * 1024;
// The page saves at most once every 600 ms, about 100 a minute; this leaves room for retries.
const SAVES_PER_MINUTE = 180;
// Sixty phones poll every two seconds: logged at info, one evening would bury the store's own lines.
const QUIET = { logLevel: "warn" };

const bearer = (header) => /^Bearer\s+(\S+)$/i.exec(header ?? "")?.[1] ?? null;

export async function cataPublicRoutes(app) {
  const { cata } = app.deps;
  const joinLimiter = createRateLimiter({ max: 120, now: app.deps.now });
  const saveLimiter = createRateLimiter({ max: SAVES_PER_MINUTE, now: app.deps.now });

  // Every error here carries a `code`, so the guest page can branch on it without parsing Fastify's own errors.
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof CataError) return reply.code(err.status).send({ error: err.message, code: err.code });
    if (err.statusCode >= 400 && err.statusCode < 500) {
      return reply.code(err.statusCode).send({ error: "La solicitud no es válida.", code: "bad_request" });
    }
    req.log.error(err);
    return reply.code(500).send({ error: "Algo salió mal de nuestro lado. Intenta de nuevo en un momento.", code: "server_error" });
  });

  app.post("/:code/join", { bodyLimit: BODY_LIMIT }, async (req, reply) => {
    if (!joinLimiter.take(req.ip)) {
      return reply.code(429).send({ error: "Hay muchas personas entrando a la vez. Intenta de nuevo en un momento.", code: "rate_limited" });
    }
    const { token } = cata.join(req.params.code, req.body?.name);
    return reply.code(201).send({ token });
  });

  // No per-IP limit: one venue address carries every phone. An unchanged poll costs the caller's check and one row.
  app.get("/:code/state", QUIET, async (req, reply) => {
    const state = cata.guestState(req.params.code, bearer(req.headers.authorization), req.query?.v);
    return state ?? reply.code(204).send();
  });

  app.get("/:code/room", QUIET, async (req, reply) => {
    const state = cata.roomState(req.params.code, bearer(req.headers.authorization), req.query?.v);
    return state ?? reply.code(204).send();
  });

  // The budget is per guest, never per address: the whole room shares the venue's one address.
  const guestSave = (save) => async (req, reply) => {
    const token = bearer(req.headers.authorization);
    if (!saveLimiter.take(cata.guestId(req.params.code, token))) {
      return reply.code(429).send({ error: "Estás guardando muy rápido. Espera un momento: lo intentamos de nuevo.", code: "rate_limited" });
    }
    return save(token, req);
  };

  app.put("/:code/answers/:position", { bodyLimit: BODY_LIMIT }, guestSave((token, req) => cata.saveAnswers(req.params.code, token, req.params.position, req.body)));
  app.put(
    "/:code/momentos/:stage/:position",
    { bodyLimit: BODY_LIMIT },
    guestSave((token, req) => cata.savePicks(req.params.code, token, req.params.stage, req.params.position, req.body)),
  );
  app.put("/:code/listo/:stage", { bodyLimit: BODY_LIMIT }, guestSave((token, req) => cata.setStageDone(req.params.code, token, req.params.stage, req.body)));
}
