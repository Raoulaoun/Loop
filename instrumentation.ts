import type { Instrumentation } from "next";

// Server errors from pages, route handlers, server actions and the proxy.
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { recordError } = await import("@/lib/monitoring");
  await recordError(err, request, { routePath: context.routePath, routeType: context.routeType });
};
