import { normalizeContext } from "../context.js";
import { autoAdapter } from "../detect.js";
import { createAuthHandler } from "../handler.js";

const handler = createAuthHandler({ adapter: autoAdapter });

/**
 * Cloudflare Workers module entry point.
 *
 * Workers call `fetch(request, env, ctx)`; bindings and secrets arrive as the
 * `env` argument. Import the default export from your own Worker and forward
 * requests to `/auth`:
 *
 *   import auth from "./workers-auth.js";
 *
 *   export default {
 *     async fetch(request, env, ctx) {
 *       if (new URL(request.url).pathname === "/auth") {
 *         return auth.fetch(request, env, ctx);
 *       }
 *       // ...the rest of your Worker
 *     },
 *   };
 *
 * It can also be deployed as a standalone Worker with the route
 * `example.com/auth`.
 */
export default {
    async fetch(
        request: Request,
        env?: unknown,
        // Workers always pass an execution context; it is not needed here.
        _ctx?: unknown,
    ): Promise<Response> {
        return handler(normalizeContext(request, env));
    },
};
