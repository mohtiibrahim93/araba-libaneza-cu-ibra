import { createFileRoute } from "@tanstack/react-router";
import type { UIMessage } from "ai";

import {
  createLovableAiGatewayRunIdFetch,
  getLovableAiGatewayResponseHeaders,
  getLovableAiGatewayRunId,
  withLovableAiGatewayRunIdHeader,
} from "@/lib/ai-gateway.server";
import { ASK_SYSTEM_PROMPT } from "@/lib/askKnowledge.server";
import { faqAnswer } from "@/lib/askFaq";
import { MAX_STORED } from "@/components/ask/copy";
import {
  clientIp,
  rateLimitClosed,
  sha256Hex,
} from "../../../supabase/functions/_shared/public-route-guards";
import { verifyRecaptchaToken } from "../../../supabase/functions/_shared/recaptcha-verify";

/** Text parts kept per message, characters per part, and in the whole prompt. */
const MAX_PARTS_PER_MESSAGE = 8;
const MAX_PART_CHARS = 4000;
// The newest message alone always fits (8 x 4000), so a valid question is
// never dropped; older turns go first.
const MAX_TOTAL_CHARS = MAX_PARTS_PER_MESSAGE * MAX_PART_CHARS;

type ChatRequestBody = { messages?: unknown };

/**
 * The course assistant's only backend. The visitor's browser holds the
 * conversation and resends it here on every turn; nothing is stored server
 * side, and the gateway key never leaves this handler.
 */
export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Invalid JSON used to throw and serve a 500 page (audit P0-6).
        const body = (await request
          .json()
          .catch(() => null)) as ChatRequestBody | null;
        if (!body) return new Response("Invalid JSON", { status: 400 });
        const { messages } = body;
        if (!Array.isArray(messages) || messages.length === 0) {
          return new Response("Messages are required", { status: 400 });
        }
        // A marketing-site widget has no reason to carry a long transcript.
        // The browser keeps MAX_STORED turns and sends fewer; anything longer
        // is cut to its most recent turns rather than refused.
        const recent = messages.slice(-MAX_STORED);

        // Never trust caller-supplied roles or part types: only plain-text
        // user/assistant turns reach the model, so a visitor cannot inject
        // "system" instructions or tool results into the conversation.
        const cleaned = (recent as UIMessage[])
          .filter(
            (m) =>
              m &&
              typeof m === "object" &&
              (m.role === "user" || m.role === "assistant"),
          )
          .map((m) => ({
            id: typeof m.id === "string" ? m.id.slice(0, 100) : "",
            // The browser owns the transcript, not the assistant identity.
            // Preserve its text as untrusted user context; never grant an
            // invented prior answer the model's authoritative assistant role.
            role: "user" as const,
            parts: (Array.isArray(m.parts) ? m.parts : [])
              .filter(
                (p) => p && p.type === "text" && typeof p.text === "string",
              )
              .slice(0, MAX_PARTS_PER_MESSAGE)
              .map((p) => ({
                type: "text" as const,
                text: (p as { text: string }).text.slice(0, MAX_PART_CHARS),
              })),
          }))
          .filter((m) => m.parts.length > 0) as UIMessage[];
        // Total prompt budget: keep the newest turns that fit.
        const sanitizedMessages: UIMessage[] = [];
        let budget = MAX_TOTAL_CHARS;
        for (let i = cleaned.length - 1; i >= 0; i--) {
          const size = textLength(cleaned[i]!);
          if (size > budget) break;
          budget -= size;
          sanitizedMessages.unshift(cleaned[i]!);
        }
        if (
          (recent.at(-1) as UIMessage | undefined)?.role !== "user" ||
          sanitizedMessages.length === 0
        ) {
          return new Response("Invalid messages", { status: 400 });
        }

        // Invisible bot check: the visitor's browser sends a reCAPTCHA token
        // with every question. Scripts without a real browser are refused
        // before any paid AI call. No sign-in, no puzzle for real visitors.
        const human = await verifyRecaptchaToken({
          secret: process.env["RECAPTCHA_SECRET_KEY"],
          token: request.headers.get("x-recaptcha-token"),
          minScore: 0.3,
        });
        if (!human.ok) {
          return new Response(
            human.status === 503
              ? "Service unavailable"
              : "Verification failed",
            { status: human.status },
          );
        }

        // Suggested questions get an instant fixed answer: no AI credits.
        const lastText = textOfLast(sanitizedMessages);
        const faq = sanitizedMessages.length === 1 ? faqAnswer(lastText) : null;
        if (faq) {
          const { createUIMessageStream, createUIMessageStreamResponse } =
            await import("ai");
          const stream = createUIMessageStream({
            execute: ({ writer }) => {
              writer.write({ type: "text-start", id: "faq" });
              writer.write({ type: "text-delta", id: "faq", delta: faq });
              writer.write({ type: "text-end", id: "faq" });
            },
          });
          return createUIMessageStreamResponse({ stream });
        }

        const key = process.env["LOVABLE_API_KEY"];
        if (!key) {
          return new Response("Missing LOVABLE_API_KEY", { status: 500 });
        }

        // Every turn spends paid AI credits, so a visitor gets 30 an hour
        // (audit P0-6), the same guard as the contact form. If the guard
        // cannot be checked, the assistant declines rather than spends.
        const bucket = await sha256Hex(clientIp(request.headers));
        const { supabaseAdmin } =
          await import("@/integrations/supabase/client.server");
        // check_and_record_rate_limit, failing closed (public-route-guards.ts).
        const limit = await rateLimitClosed(
          supabaseAdmin,
          [{ bucket: `chat_ip:${bucket}`, max: 30, windowSeconds: 3600 }],
          "chat",
        );
        if (limit === "unavailable") {
          return new Response("Service unavailable", { status: 503 });
        }
        if (limit === "limited") {
          return new Response("Too many requests", { status: 429 });
        }

        // The SDK is loaded here rather than at the top of the file. Imported
        // normally, the provider and the AI SDK sat in the module graph the
        // worker parses before it can render *any* page — and a cold start
        // spent on this handler's dependencies is the first byte of a page that
        // never calls it. Warm requests already serve HTML as fast as a static
        // file; the slow ones are the isolate booting.
        const [{ createOpenAI }, { convertToModelMessages, streamText }] =
          await Promise.all([import("@ai-sdk/openai"), import("ai")]);

        const initialRunId = getLovableAiGatewayRunId(request);
        const runIdFetch = createLovableAiGatewayRunIdFetch(initialRunId);
        const lovable = createOpenAI({
          baseURL: "https://ai.gateway.lovable.dev/v1",
          apiKey: key, // satisfies the SDK; the gateway authenticates on the header
          headers: {
            "Lovable-API-Key": key,
            "X-Lovable-AIG-SDK": "vercel-ai-sdk",
          },
          fetch: runIdFetch.fetch,
        });

        const result = streamText({
          model: lovable.responses("openai/gpt-6-astra"),
          system: ASK_SYSTEM_PROMPT,
          messages: await convertToModelMessages(sanitizedMessages),
          abortSignal: request.signal,
          providerOptions: {
            openai: {
              forceReasoning: true,
              reasoningEffort: "low",
              reasoningSummary: "auto",
              // The gateway is stateless: prior turns are resent as content,
              // never as item references.
              store: false,
              include: ["reasoning.encrypted_content"],
            },
          },
        });

        return withLovableAiGatewayRunIdHeader(
          result.toUIMessageStreamResponse({
            // Only the sanitized transcript is echoed back, never the raw
            // caller-supplied one.
            originalMessages: sanitizedMessages,
            headers: getLovableAiGatewayResponseHeaders(undefined, {
              ...(initialRunId ? { "X-Lovable-AIG-Run-ID": initialRunId } : {}),
            }),
          }),
          runIdFetch,
        );
      },
    },
  },
});

function textOfLast(messages: UIMessage[]): string {
  const last = messages.at(-1);
  if (!last) return "";
  return last.parts
    .map((p) => (p.type === "text" ? p.text : ""))
    .join("")
    .trim();
}

function textLength(message: UIMessage): number {
  return message.parts.reduce(
    (n, p) => n + (p.type === "text" ? p.text.length : 0),
    0,
  );
}
