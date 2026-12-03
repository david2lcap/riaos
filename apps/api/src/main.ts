import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import config from "../../../riaos.config.js";
import { allModules } from "./modules.js";
import { buildServer } from "./server.js";

const clientDist = fileURLToPath(new URL("../../client/dist", import.meta.url));
const { app, kernel } = await buildServer({
  config,
  modules: allModules,
  clientDist: existsSync(clientDist) ? clientDist : undefined,
});
const port = Number(process.env.PORT ?? 4000);
await app.listen({ port, host: "0.0.0.0" });

const enabled = kernel.status().filter((m) => m.enabled).map((m) => m.id);
console.log(`RIAos API for ${config.firm.name} on :${port} — modules: ${enabled.join(", ")}`);
