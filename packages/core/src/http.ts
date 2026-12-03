/**
 * Framework-agnostic route definitions. Modules declare routes; the API app
 * mounts them on its HTTP server. Keeps modules independent of Fastify/Express.
 */
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface RouteRequest {
  params: Record<string, string>;
  query: Record<string, string | undefined>;
  body: unknown;
  /** Authenticated user id. Auth is wired in the API app. */
  actor: string;
}

export interface RouteResponse {
  status?: number;
  body?: unknown;
}

export interface RouteDefinition {
  method: HttpMethod;
  /** Path relative to the module mount point, e.g. "/" or "/:id". */
  path: string;
  handler(req: RouteRequest): RouteResponse | Promise<RouteResponse>;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
