import config from "../../../riaos.config.js";
import { allModules } from "./modules.js";
import { buildServer } from "./server.js";

const { app, kernel } = await buildServer({ config, modules: allModules });
const port = Number(process.env.PORT ?? 4000);
await app.listen({ port, host: "0.0.0.0" });

const enabled = kernel.status().filter((m) => m.enabled).map((m) => m.id);
console.log(`RIAos API for ${config.firm.name} on :${port} — modules: ${enabled.join(", ")}`);
