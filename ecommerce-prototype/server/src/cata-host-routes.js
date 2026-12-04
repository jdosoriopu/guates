export function cataHostRoutes(scope, { cata }) {
  scope.get("/catas", async () => cata.list());
  scope.post("/catas", async (req, reply) => reply.code(201).send(cata.create(req.body)));
  scope.get("/catas/opciones", async () => cata.options());
  scope.get("/catas/:id", { logLevel: "warn" }, async (req, reply) => cata.detail(req.params.id, req.query?.v) ?? reply.code(204).send());
  scope.put("/catas/:id", async (req) => cata.update(req.params.id, req.body));
  scope.post("/catas/:id/duplicar", async (req, reply) => reply.code(201).send(cata.duplicate(req.params.id)));
  scope.post("/catas/:id/abrir", async (req) => cata.open(req.params.id));
  scope.post("/catas/:id/etapas/:stage", async (req) => cata.enterStage(req.params.id, req.params.stage));
  scope.post("/catas/:id/cafes/:position/abrir", async (req) => cata.openCoffee(req.params.id, req.params.position));
  scope.post("/catas/:id/cafes/:position/recuento", async (req) => cata.count(req.params.id, req.params.position));
  scope.post("/catas/:id/cafes/:position/revelar", async (req) => cata.reveal(req.params.id, req.params.position));
  scope.post("/catas/:id/terminar", async (req) => cata.finish(req.params.id));
  scope.delete("/catas/:id/invitados/:guestId", async (req, reply) => {
    cata.removeGuest(req.params.id, req.params.guestId);
    return reply.code(204).send();
  });
  scope.delete("/catas/:id", async (req, reply) => {
    cata.remove(req.params.id);
    return reply.code(204).send();
  });
}
