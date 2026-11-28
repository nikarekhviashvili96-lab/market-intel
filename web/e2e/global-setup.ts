// Starts the fake Supabase for the whole run and stops it afterwards (PLAN-0001 T8).
import { startFakeSupabase } from "./fake-supabase";

export default async function globalSetup() {
  const server = await startFakeSupabase();
  return () => new Promise<void>((resolve) => server.close(() => resolve()));
}
