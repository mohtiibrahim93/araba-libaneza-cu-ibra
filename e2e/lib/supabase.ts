/**
 * The local Supabase stack: a service-role client for seeding and checking
 * the database, confirmed test users, and calls to the edge functions made
 * the way the website makes them (supabase-js functions.invoke sends the
 * user's access token as Bearer and the anon key as apikey).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { e2eEnv } from "./env";

let admin: SupabaseClient | null = null;

/** Service-role client: bypasses RLS, like the edge functions themselves. */
export function db(): SupabaseClient {
  if (admin) return admin;
  const { supabaseUrl, serviceRoleKey } = e2eEnv();
  admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}

/**
 * A signed-in user whose address is confirmed (what the payment functions
 * require: AGENTS.md, ownership = Auth-confirmed email). Returns the access
 * token the website would send.
 */
export async function confirmedUser(email: string): Promise<string> {
  const { supabaseUrl, anonKey } = e2eEnv();
  const password = `E2e-${Math.random().toString(36).slice(2)}-Aa1!`;
  const { error } = await db().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error)
    throw new Error(`could not create the test user: ${error.message}`);
  const client = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error: signInError } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (signInError || !data.session)
    throw new Error(
      `could not sign the test user in: ${signInError?.message ?? "no session"}`,
    );
  return data.session.access_token;
}

export interface FunctionResult {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}

/** POSTs JSON to an edge function, as supabase.functions.invoke does. */
export async function callFunction(
  name: string,
  body: unknown,
  accessToken?: string,
): Promise<FunctionResult> {
  const { supabaseUrl, anonKey } = e2eEnv();
  const res = await fetch(`${supabaseUrl}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: anonKey,
      Authorization: `Bearer ${accessToken ?? anonKey}`,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    /* not JSON: kept as text */
  }
  return { status: res.status, body: parsed };
}

/** Fails with the function's own answer when it is not the status expected. */
export function expectStatus(
  what: string,
  result: FunctionResult,
  status: number,
): void {
  if (result.status !== status)
    throw new Error(
      `${what}: expected HTTP ${status}, got ${result.status} ${JSON.stringify(result.body).slice(0, 300)}`,
    );
}

/** One registration row, by id (service role). */
export async function registration(
  id: string,
): Promise<Record<string, unknown>> {
  const { data, error } = await db()
    .from("registrations")
    .select("*")
    .eq("id", id)
    .single();
  if (error || !data)
    throw new Error(`registration ${id} not read: ${error?.message}`);
  return data as Record<string, unknown>;
}
