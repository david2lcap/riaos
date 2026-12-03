import { HttpError, Kernel, type KernelOptions } from "@riaos/core";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";

export interface ServerOptions extends KernelOptions {
  /** Built client portal (apps/client/dist). Served at /onboard when given. */
  clientDist?: string;
}

export async function buildServer(opts: ServerOptions): Promise<{ app: FastifyInstance; kernel: Kernel }> {
  const kernel = new Kernel(opts);
  await kernel.boot();

  // 2 MB leaves room for the optional client selfie (resized in the browser to well under 1 MB).
  const app = Fastify({ logger: false, bodyLimit: 2 * 1024 * 1024 });

  if (opts.clientDist) {
    await app.register(fastifyStatic, { root: `${opts.clientDist}/assets`, prefix: "/assets/" });
    // Single-page app: client links (/onboard/<token>) and the advisor workspace (/advisor/...) serve index.html.
    app.get("/", (_req, reply) => reply.redirect("/advisor"));
    app.setNotFoundHandler((req, reply) => {
      const path = req.url.split("?")[0]!;
      if (req.method === "GET" && /^\/(onboard|advisor)(\/[^.]*)?$/.test(path)) {
        return reply.header("cache-control", "no-store").sendFile("index.html", opts.clientDist!);
      }
      return reply.status(404).send({ error: "Not found" });
    });
  }

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HttpError) {
      return reply.status(err.status).send({ error: err.message, details: err.details });
    }
    // Fastify's own client errors (malformed JSON, body too large...) keep their status.
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) return reply.status(status).send({ error: (err as Error).message });
    opts.logger?.error("unhandled error", { message: (err as Error).message });
    return reply.status(500).send({ error: "Internal error" });
  });

  app.get("/health", async () => ({ ok: true }));
  app.get("/api/modules", async () => kernel.status());
  app.get("/api/firm", async () => opts.config.firm);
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
