import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  clientIp,
  escapeIlike,
  rateLimitClosed,
  sha256Hex,
} from "../../../../supabase/functions/_shared/public-route-guards";

const SITE_URL = "https://centruldearabalibaneza.com";
const TOKEN_LIFETIME_SECONDS = 30 * 60;

const requestSchema = z.object({
  email: z.string().trim().email().max(255),
  lang: z.enum(["ro", "en"]).default("ro"),
});

/**
 * The key that encrypts the private access links. A dedicated secret
 * (BOOKINGS_ACCESS_SECRET), so rotating the AI gateway key no longer voids
 * every link and the gateway key is not reused as a cipher key. Until the new
 * secret is set, LOVABLE_API_KEY keeps the feature working as before.
 */
function accessSecret(): string | undefined {
  return (
    process.env["BOOKINGS_ACCESS_SECRET"] || process.env["LOVABLE_API_KEY"]
  );
}

const noStore = { "Cache-Control": "no-store" };
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: noStore });

interface AccessPayload {
  email: string;
  exp: number;
}

async function encryptionKey(secret: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(secret),
  );
  return crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

async function createAccessToken(
  payload: AccessPayload,
  secret: string,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await encryptionKey(secret),
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  return Buffer.concat([Buffer.from(iv), Buffer.from(ciphertext)]).toString(
    "base64url",
  );
}

async function readAccessToken(
  token: string,
  secret: string,
): Promise<AccessPayload | null> {
  if (token.length < 40 || token.length > 4096) return null;
  try {
    const packed = Buffer.from(token, "base64url");
    if (packed.length <= 28) return null;
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: packed.subarray(0, 12) },
      await encryptionKey(secret),
      packed.subarray(12),
    );
    const payload = JSON.parse(
      new TextDecoder().decode(plaintext),
    ) as Partial<AccessPayload>;
    if (typeof payload.email !== "string" || typeof payload.exp !== "number")
      return null;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return { email: payload.email, exp: payload.exp };
  } catch {
    return null;
  }
}

const genericMessage = {
  ok: true,
  message:
    "If bookings exist for that address, the private link has been sent.",
};

export const Route = createFileRoute("/api/public/bookings-access")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = requestSchema.safeParse(
          await request.json().catch(() => null),
        );
        if (!parsed.success)
          return Response.json({ error: "invalid request" }, { status: 400 });

        const secret = accessSecret();
        if (!secret)
          return Response.json(
            { error: "service unavailable" },
            { status: 503 },
          );

        const email = parsed.data.email.toLowerCase();
        const { supabaseAdmin } =
          await import("@/integrations/supabase/client.server");
        const [ipBucket, emailBucket] = await Promise.all([
          sha256Hex(clientIp(request.headers)),
          sha256Hex(email),
        ]);
        const limit = await rateLimitClosed(
          supabaseAdmin,
          [
            {
              bucket: `bookings_access_ip:${ipBucket}`,
              max: 10,
              windowSeconds: 3600,
            },
            {
              bucket: `bookings_access_email:${emailBucket}`,
              max: 3,
              windowSeconds: 3600,
            },
          ],
          "bookings-access",
        );
        if (limit === "unavailable")
          return Response.json(
            { error: "service unavailable" },
            { status: 503 },
          );
        if (limit === "limited")
          return Response.json({ error: "too many requests" }, { status: 429 });

        const { data: booking } = await supabaseAdmin
          .from("bookings")
          .select("id")
          .ilike("student_email", escapeIlike(email))
          .limit(1)
          .maybeSingle();

        if (booking) {
          const token = await createAccessToken(
            {
              email,
              exp: Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_SECONDS,
            },
            secret,
          );
          const path =
            parsed.data.lang === "en" ? "/en/my-bookings" : "/rezervari";
          const accessUrl = `${SITE_URL}${path}?token=${encodeURIComponent(token)}`;
          const { sendSiteEmail } = await import("@/lib/siteEmail.server");
          try {
            const sent = await sendSiteEmail({
              template: "bookings-access",
              to: email,
              templateData: { accessUrl, lang: parsed.data.lang },
              idempotencyKey: crypto.randomUUID(),
            });
            if (!sent.ok && sent.reason !== "recipient_suppressed")
              console.error("[bookings-access] email failed", sent.reason);
          } catch (error) {
            console.error("[bookings-access] email failed", error);
          }
        }

        return Response.json(genericMessage);
      },
      GET: async ({ request }) => {
        // The answer is one person's bookings and payments: never cached.
        const secret = accessSecret();
        if (!secret) return reply({ error: "service unavailable" }, 503);
        const token = new URL(request.url).searchParams.get("token");
        if (!token) return reply({ error: "missing token" }, 400);

        const { supabaseAdmin } =
          await import("@/integrations/supabase/client.server");
        // Guessing or replaying links is slowed per connection (fails closed).
        const limit = await rateLimitClosed(
          supabaseAdmin,
          [
            {
              bucket: `bookings_access_read_ip:${await sha256Hex(clientIp(request.headers))}`,
              max: 60,
              windowSeconds: 3600,
            },
          ],
          "bookings-access",
        );
        if (limit === "unavailable")
          return reply({ error: "service unavailable" }, 503);
        if (limit === "limited")
          return reply({ error: "too many requests" }, 429);

        const access = await readAccessToken(token, secret);
        if (!access) return reply({ error: "invalid or expired link" }, 401);

        const { data, error } = await supabaseAdmin
          .from("bookings")
          .select(
            "id,event_type_slug,start_at,end_at,status,format,meet_link,manage_token,booking_event_types(name_ro,name_en,duration_min)",
          )
          .ilike("student_email", escapeIlike(access.email))
          .order("start_at", { ascending: false });
        if (error) {
          console.error("[bookings-access] booking lookup failed", error);
          return reply({ error: "service unavailable" }, 503);
        }
        // The student's own enrolments and recorded payments. Matched on the
        // stored registration email only, exactly as "Contul meu" does
        // (my-account.ts; AGENTS.md ownership rule) — not contact_email, an
        // address the owner may have typed for someone else.
        const emailFilter = escapeIlike(access.email);
        const { data: regs, error: regError } = await supabaseAdmin
          .from("registrations")
          .select(
            "id,form_type,level,created_at,payment_status,paid_at,months_total,months_paid,subscription_status,refunded_amount,registration_payments(amount_lei,paid_at,kind,method)",
          )
          .ilike("email", emailFilter)
          .is("anonymized_at", null)
          .order("created_at", { ascending: false });
        if (regError)
          console.error(
            "[bookings-access] registration lookup failed",
            regError,
          );
        const registrations = (regs ?? []).map(
          ({ registration_payments, ...r }) => ({
            ...r,
            payments: registration_payments ?? [],
          }),
        );
        return reply({
          bookings: data ?? [],
          registrations,
          expires_at: new Date(access.exp * 1000).toISOString(),
        });
      },
    },
  },
});
