/**
 * 🔌 Central Plug-and-Play Server Configuration
 * Single Source of Truth: When your server friend provides the new AWS IP,
 * update the environment variable or change DEFAULT_BACKEND_URL right here.
 */

export const DEFAULT_BACKEND_URL =
  process.env.BACKEND_SERVER_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://3.24.13.80:4000";

export const API_PREFIX = "/api/v1";

/**
 * Resolves the active base URL for API requests.
 * In browser: uses relative proxy '/api/v1' to prevent CORS.
 * In server-side/build: uses the absolute backend URL.
 */
export function getApiUrl(): string {
  if (typeof window !== "undefined") {
    // Client-side: use Next.js rewrite proxy
    return API_PREFIX;
  }
  // Server-side (SSR / API routes)
  return `${DEFAULT_BACKEND_URL.replace(/\/+$/, "")}${API_PREFIX}`;
}
