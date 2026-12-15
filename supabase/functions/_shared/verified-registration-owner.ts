interface AuthLookup {
  getUser: (token: string) => Promise<{
    data: {
      user: {
        id?: string;
        email?: string;
        email_confirmed_at?: string | null;
        is_anonymous?: boolean;
      } | null;
    };
    error: unknown;
  }>;
}

/**
 * The Auth user behind a session token, only if its address is confirmed and
 * the account is not anonymous; null otherwise (or if Auth errors/throws).
 * The one rule for "who is asking" (AGENTS.md: ownership = Auth-confirmed
 * email matched to the stored registration email), used by the edge functions
 * below and by the website's signed-in routes (my-account, early-start).
 */
export async function confirmedAuthUser(
  token: string | null | undefined,
  auth: AuthLookup,
): Promise<{ id: string; email: string } | null> {
  if (!token) return null;
  try {
    const { data, error } = await auth.getUser(token);
    const user = data?.user;
    const email = user?.email?.trim().toLowerCase();
    if (
      error ||
      !user ||
      !email ||
      !user.email_confirmed_at ||
      user.is_anonymous
    )
      return null;
    return { id: user.id ?? "", email };
  } catch {
    return null;
  }
}

/** Verify mailbox control through Auth, never through caller-supplied email. */
export async function verifiedRegistrationOwner(
  request: Request,
  registration: { email?: string | null },
  auth: AuthLookup,
): Promise<boolean> {
  const match = /^Bearer\s+(\S+)$/i.exec(
    request.headers.get("authorization") ?? "",
  );
  const email = registration.email?.trim().toLowerCase();
  if (!match?.[1] || !email) return false;
  const user = await confirmedAuthUser(match[1], auth);
  return user?.email === email;
}
