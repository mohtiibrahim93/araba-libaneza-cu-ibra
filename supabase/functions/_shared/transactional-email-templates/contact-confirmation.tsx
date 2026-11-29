import * as React from "npm:react@19.3.1";
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from "npm:@react-email/components@1.0.12";
import type { TemplateEntry } from "./registry.ts";

/**
 * Sent to the visitor right after they use the contact form (owner, 28-29 Nov
 * 2026): proof that the message arrived and a promise of an answer within 48
 * hours at most. It quotes their message back, and names the school's email
 * and WhatsApp for anything urgent. Replies go to the school's inbox, not to
 * the no-reply sender. Sent by site-email from the /api/public/contact route.
 */
interface Props {
  name?: string;
  message?: string;
  lang?: "ro" | "en";
}

const SITE_NAME = "Centrul de Arabă Libaneză";
const CONTACT_EMAIL = "marhaba@centruldearabalibaneza.com";
const WHATSAPP_URL = "https://wa.me/40763124514";

const T = {
  ro: {
    preview: "Am primit mesajul tău",
    hi: (n?: string) => (n ? `Bună, ${n}!` : "Bună!"),
    body: "Am primit mesajul tău și îți răspundem în cel mult 48 de ore.",
    yourMessage: "Mesajul tău",
    urgent: "Pentru ceva urgent, ne găsești și aici:",
    whatsapp: "WhatsApp",
  },
  en: {
    preview: "We received your message",
    hi: (n?: string) => (n ? `Hi, ${n}!` : "Hi!"),
    body: "We received your message and will reply within 48 hours at most.",
    yourMessage: "Your message",
    urgent: "If it is urgent, you can also reach us here:",
    whatsapp: "WhatsApp",
  },
} as const;

const Email = ({ name, message, lang = "ro" }: Props) => {
  const t = T[lang] ?? T.ro;
  return (
    <Html lang={lang} dir="ltr">
      <Head />
      <Preview>{t.preview}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Section style={headerSection}>
            <Text style={logo}>
              <Img
                src="https://centruldearabalibaneza.com/logo-mark.png"
                width="24"
                height="24"
                alt=""
                style={logoMark}
              />
              {SITE_NAME}
            </Text>
          </Section>
          <Heading style={h1}>{t.hi(name)}</Heading>
          <Text style={text}>{t.body}</Text>
          {message && (
            <Section style={quoteBox}>
              <Text style={quoteLabel}>{t.yourMessage}</Text>
              <Text style={quoteText}>{message}</Text>
            </Section>
          )}
          <Hr style={hr} />
          <Text style={footerNote}>{t.urgent}</Text>
          <Text style={footer}>
            <Link href={`mailto:${CONTACT_EMAIL}`} style={link}>
              {CONTACT_EMAIL}
            </Link>
            {" · "}
            <Link href={WHATSAPP_URL} style={link}>
              {t.whatsapp} +40 763 124 514
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
  );
};

export const template = {
  component: Email,
  subject: (d: Props) =>
    d.lang === "en" ? "We received your message" : "Am primit mesajul tău",
  replyTo: CONTACT_EMAIL,
  displayName: "Confirmare — mesaj de contact primit",
  previewData: {
    name: "Ana",
    message: "Bună! Vreau să știu când începe următoarea grupă de nivel A1.",
    lang: "ro",
  },
} satisfies TemplateEntry;

const main = {
  backgroundColor: "#ffffff",
  fontFamily: "'Inter', Arial, sans-serif",
};
const container = { padding: "20px 25px", maxWidth: "560px", margin: "0 auto" };
const headerSection = { textAlign: "center" as const, padding: "20px 0 10px" };
const logo = {
  fontSize: "18px",
  fontWeight: "700" as const,
  color: "#1a1a2e",
  margin: "0",
};
const h1 = {
  fontSize: "24px",
  fontWeight: "700" as const,
  color: "#1a1a2e",
  margin: "20px 0 16px",
  lineHeight: "1.3",
};
const text = {
  fontSize: "15px",
  color: "#4a4a5a",
  lineHeight: "1.6",
  margin: "0 0 16px",
};
const quoteBox = {
  backgroundColor: "#fafafa",
  borderLeft: "4px solid #e5e5e5",
  padding: "12px 16px",
  margin: "0 0 16px",
};
const quoteLabel = {
  fontSize: "12px",
  textTransform: "uppercase" as const,
  letterSpacing: "0.04em",
  color: "#999",
  margin: "0 0 6px",
};
const quoteText = {
  fontSize: "14px",
  color: "#4a4a5a",
  lineHeight: "1.6",
  margin: "0",
  whiteSpace: "pre-wrap" as const,
};
const link = { color: "#dc2626", textDecoration: "underline" };
const hr = { borderColor: "#e5e5e5", margin: "28px 0 20px" };
const footerNote = { fontSize: "13px", color: "#666", margin: "0 0 6px" };
const footer = { fontSize: "14px", color: "#666", margin: "0 0 4px" };
const logoMark = {
  display: "inline-block",
  verticalAlign: "middle",
  borderRadius: "5px",
  marginRight: "8px",
};
