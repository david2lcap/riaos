import { HttpError, Kernel, type KernelOptions } from "@riaos/core";
import Fastify, { type FastifyInstance } from "fastify";

export async function buildServer(opts: KernelOptions): Promise<{ app: FastifyInstance; kernel: Kernel }> {
  const kernel = new Kernel(opts);
  await kernel.boot();

  const app = Fastify({ logger: false });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HttpError) {
      return reply.status(err.status).send({ error: err.message, details: err.details });
    }
    opts.logger?.error("unhandled error", { message: (err as Error).message });
    return reply.status(500).send({ error: "Internal error" });
  });

  app.get("/health", async () => ({ ok: true }));
  app.get("/api/modules", async () => kernel.status());
  app.get("/api/audit", async (req) => {
    const q = req.query as Record<string, string | undefined>;
    return kernel.auditLog.list({ module: q.module, subject: q.subject, actor: q.actor });
  });
  app.get("/api/audit/verify", async () => {
    const brokenAt = await kernel.auditLog.verify();
    return { intact: brokenAt === null, brokenAt };
  });

  for (const route of kernel.routes) {
    app.route({
      method: route.method,
      url: route.fullPath || "/",
      handler: async (req, reply) => {
        // TODO(auth): replace header-based actor with real authentication before any production use.
        const actor = (req.headers["x-riaos-user"] as string | undefined) ?? "anonymous";
        const res = await route.handler({
          params: (req.params ?? {}) as Record<string, string>,
          query: (req.query ?? {}) as Record<string, string | undefined>,
          body: req.body,
          actor,
        });
        return reply.status(res.status ?? 200).send(res.body ?? null);
      },
    });
  }

  app.addHook("onClose", async () => kernel.shutdown());
  return { app, kernel };
}
