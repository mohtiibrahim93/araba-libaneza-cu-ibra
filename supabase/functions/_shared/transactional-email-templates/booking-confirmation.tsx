import * as React from "npm:react@19.3.1";
import {
  Body,
  Button,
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

const SITE_NAME = "Arabă Libaneză cu Ibra";

interface Props {
  name?: string;
  whenLabel?: string;
  durationMin?: number;
  format?: string;
  meetLink?: string;
  manageUrl?: string;
  lang?: "ro" | "en";
  /**
   * The free trial's no-show fee in lei. booking-create passes it for a trial
   * only, and the email then restates the 24-hour rule from /trial.
   */
  noShowFee?: number;
}

const T = {
  ro: {
    preview: "Programarea ta este confirmată.",
    hi: (n?: string) => (n ? `Salut, ${n}!` : "Salut!"),
    confirmed: "Programarea ta este confirmată. Detaliile mai jos:",
    when: "Când",
    duration: "Durată",
    format: "Format",
    online: "Online (Zoom)",
    onlineWithLink: "Online",
    physical: "Fizic, în București",
    meet: "Link-ul Zoom pentru lecție",
    manageCta: "Gestionează programarea",
    footer: "Pe curând,",
    min: "minute",
    addedCal: "Ai primit deja invitația în Google Calendar.",
    // The rule as /trial states it beside the calendar (NativeScheduler).
    ruleTitle: "Regula de 24 de ore",
    rule: (fee: number) =>
      `Poți anula sau reprograma gratuit cu cel puțin 24 de ore înainte. Dacă anulezi cu mai puțin de 24 de ore înainte, sau nu te prezinți, se încasează ${fee} lei, pentru că ora a fost rezervată pentru tine. Dacă a apărut o urgență reală, scrie-ne pe WhatsApp și vedem cazul.`,
  },
  en: {
    preview: "Your booking is confirmed.",
    hi: (n?: string) => (n ? `Hi, ${n}!` : "Hi!"),
    confirmed: "Your booking is confirmed. Details below:",
    when: "When",
    duration: "Duration",
    format: "Format",
    online: "Online (Zoom)",
    onlineWithLink: "Online",
    physical: "In-person, Bucharest",
    meet: "Zoom link for your lesson",
    manageCta: "Manage booking",
    footer: "See you soon,",
    min: "minutes",
    addedCal: "A Google Calendar invite has been sent.",
    ruleTitle: "The 24-hour rule",
    rule: (fee: number) =>
      `You can cancel or reschedule free of charge at least 24 hours before. If you cancel less than 24 hours before, or you do not show up, ${fee} lei is charged, because the time was kept for you. If a real emergency came up, write to us on WhatsApp and we will look at that case.`,
  },
} as const;

const Email = ({
  name,
  whenLabel,
  durationMin,
  format,
  meetLink,
  manageUrl,
  lang = "ro",
  noShowFee,
}: Props) => {
  const t = T[lang];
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
          <Text style={text}>{t.confirmed}</Text>
          <Section style={detailsBox}>
            {whenLabel && (
              <Text style={infoText}>
                <strong>{t.when}:</strong> {whenLabel}
              </Text>
            )}
            {durationMin && (
              <Text style={infoText}>
                <strong>{t.duration}:</strong> {durationMin} {t.min}
              </Text>
            )}
            {format && (
              <Text style={infoText}>
                <strong>{t.format}:</strong>{" "}
                {/* With the link below, "Zoom" is said there, not twice. */}
                {format === "online"
                  ? meetLink
                    ? t.onlineWithLink
                    : t.online
                  : t.physical}
              </Text>
            )}
            {meetLink && (
              <Text style={infoText}>
                <strong>{t.meet}:</strong>{" "}
                <Link href={meetLink} style={link}>
                  {meetLink}
                </Link>
              </Text>
            )}
          </Section>
          <Text style={text}>{t.addedCal}</Text>
          {typeof noShowFee === "number" && (
            <Section style={ruleBox}>
              <Text style={ruleTitle}>{t.ruleTitle}</Text>
              <Text style={ruleText}>{t.rule(noShowFee)}</Text>
            </Section>
          )}
          {/* Each link once (owner, 30 Nov 2026): the Zoom link in the details
              above, the booking behind this button. Its address used to be
              printed again underneath, a second link to the same page. */}
          {manageUrl && (
            <Section style={ctaSection}>
              <Button style={button} href={manageUrl}>
                {t.manageCta}
              </Button>
            </Section>
          )}
          <Hr style={hr} />
          <Text style={footer}>
            {t.footer} {SITE_NAME}
          </Text>
        </Container>
      </Body>
    </Html>
  );
};

export const template = {
  component: Email,
  subject: (d: Props) =>
    d.lang === "en" ? "Booking confirmed" : "Programare confirmată",
  displayName: "Booking — confirmare",
  previewData: {
    name: "Maria",
    whenLabel: "12 iun. 2026, 14:00",
    durationMin: 60,
    format: "online",
    meetLink: "https://us02web.zoom.us/j/1234567890",
    manageUrl: "https://example.com/booking/manage/xxx",
    lang: "ro",
    noShowFee: 150,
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
const detailsBox = {
  backgroundColor: "#fef2f2",
  border: "1px solid #fecaca",
  borderRadius: "12px",
  padding: "18px",
  margin: "20px 0",
};
const infoText = {
  fontSize: "14px",
  color: "#4a4a5a",
  lineHeight: "1.6",
  margin: "0 0 8px",
};
const link = { color: "#dc2626", textDecoration: "underline" };
const ruleBox = {
  backgroundColor: "#fffbeb",
  border: "1px solid #fde68a",
  borderRadius: "12px",
  padding: "14px 18px",
  margin: "20px 0",
};
const ruleTitle = {
  fontSize: "14px",
  fontWeight: "700" as const,
  color: "#92400e",
  margin: "0 0 6px",
};
const ruleText = {
  fontSize: "14px",
  color: "#4a4a5a",
  lineHeight: "1.6",
  margin: "0",
};
const ctaSection = { textAlign: "center" as const, margin: "28px 0" };
const button = {
  backgroundColor: "#dc2626",
  color: "#ffffff",
  padding: "14px 28px",
  borderRadius: "8px",
  fontSize: "15px",
  fontWeight: "600" as const,
  textDecoration: "none",
  display: "inline-block",
};
const hr = { borderColor: "#e5e5e5", margin: "28px 0 20px" };
const footer = { fontSize: "14px", color: "#666", margin: "0 0 4px" };
const logoMark = {
  display: "inline-block",
  verticalAlign: "middle",
  borderRadius: "5px",
  marginRight: "8px",
};
