export function cataHostRoutes(scope, { cata }) {
  scope.get("/catas", async () => cata.list());
  scope.post("/catas", async (req, reply) => reply.code(201).send(cata.create(req.body)));
  scope.get("/catas/opciones", async () => cata.options());
  scope.get("/catas/:id", async (req) => cata.detail(req.params.id));
  scope.put("/catas/:id", async (req) => cata.update(req.params.id, req.body));
  scope.post("/catas/:id/duplicar", async (req, reply) => reply.code(201).send(cata.duplicate(req.params.id)));
  scope.delete("/catas/:id", async (req, reply) => {
    cata.remove(req.params.id);
    return reply.code(204).send();
  });
}
