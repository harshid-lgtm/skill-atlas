/** Vite's configured public base, always with a trailing slash ("/" locally, "/skill-atlas/" on Pages). */
export const BASE_PATH = import.meta.env.BASE_URL;

/** React Router wants no trailing slash; "/" is allowed for a root deployment. */
export const ROUTER_BASENAME = BASE_PATH.replace(/\/$/, '') || '/';

/** Build an absolute, base-aware URL for a file in Vite's public/ directory. */
export function assetUrl(path: string): string {
  return `${BASE_PATH}${path.replace(/^\//, '')}`;
}
