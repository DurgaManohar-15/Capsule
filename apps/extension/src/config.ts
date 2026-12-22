/**
 * Where the dashboard runs. `VITE_DASHBOARD_URL` is set at build time, for example in
 * `apps/extension/.env.production`. The manifest gets the same address in `vite.config.ts`.
 */
export const DASHBOARD_ORIGIN = new URL(
  import.meta.env.VITE_DASHBOARD_URL || 'http://localhost:5173',
).origin;
