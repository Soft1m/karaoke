/**
 * The browser Supabase client, downloaded only when something needs it: pages paint without waiting for that code.
 */
export const lazyClient = () => import("./client").then((m) => m.createClient());
