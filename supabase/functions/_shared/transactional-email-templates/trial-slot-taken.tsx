import * as React from "npm:react@19.3.1";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Text,
} from "npm:@react-email/components@1.0.12";
import type { TemplateEntry } from "./registry.ts";

/**
 * To the visitor, when their free trial could not be booked after the card
 * was saved (stripe-webhook): the time was taken while they were on Stripe's
 * page, or the email or card had already had a trial. The owner gets
 * admin-trial-booking-failed at the same moment; this one tells the person,
 * who otherwise believed the lesson was booked. Nothing was charged.
 */
interface Props {
  name?: string;
  /** booking-create's refusal code: conflict, trial_used, trial_card_used… */
  reason?: string;
  lang?: "ro" | "en";
}

const T = {
  ro: {
    subject: "Lecția de probă nu s-a putut programa",
    hi: (n?: string) => (n ? `Bună, ${n}!` : "Bună!"),
    taken:
      "Cât timp erai pe pagina Stripe, ora aleasă pentru lecția de probă a fost rezervată de altcineva, așa că nu am putut-o programa. Cardul tău este salvat, dar nu s-a încasat nimic.",
    used: "Lecția de probă nu s-a putut programa: proba gratuită a mai fost folosită pentru această adresă de email sau pentru acest card. Nu s-a încasat nimic.",
    failed:
      "Lecția de probă nu s-a putut programa din cauza unei erori. Te rugăm să încerci din nou. Cardul tău este salvat, dar nu s-a încasat nimic.",
    pick: "Alege altă oră",
    retry: "Încearcă din nou",
    help: "Dacă ai întrebări, scrie-ne pe WhatsApp la +40 763 124 514 sau răspunde la acest email.",
    url: "https://centruldearabalibaneza.com/trial",
  },
  en: {
    subject: "Your trial lesson could not be booked",
    hi: (n?: string) => (n ? `Hi, ${n}!` : "Hi!"),
    taken:
      "While you were on Stripe's page, the time you chose for your trial lesson was booked by someone else, so we could not book it for you. Your card is saved, but nothing was charged.",
    used: "Your trial lesson could not be booked: the free trial was already used for this email address or this card. Nothing was charged.",
    failed:
      "Your trial lesson could not be booked because of an error. Please try again. Your card is saved, but nothing was charged.",
    pick: "Pick another time",
    retry: "Try again",
    help: "Any questions? Message us on WhatsApp at +40 763 124 514 or reply to this email.",
    url: "https://centruldearabalibaneza.com/en/trial",
  },
} as const;

const usedReason = (reason?: string) =>
  reason === "trial_used" || reason === "trial_card_used";
/** The time was taken while the visitor was on Stripe's page. */
const takenReason = (reason?: string) => reason === "conflict";

const TrialSlotTakenEmail = ({ name, reason, lang }: Props) => {
  const c = T[lang === "en" ? "en" : "ro"];
  const used = usedReason(reason);
  const taken = takenReason(reason);
  // Three cases (owner, 16 Dec 2026): the time was taken → pick another;
  // the trial was already used → say so, no button; anything else failed →
  // try again.
  return (
    <Html lang={lang === "en" ? "en" : "ro"} dir="ltr">
      <Head />
      <Preview>{c.subject}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>{c.subject}</Heading>
          <Text style={text}>{c.hi(name)}</Text>
          <Text style={text}>{used ? c.used : taken ? c.taken : c.failed}</Text>
          {!used && (
            <Button href={c.url} style={button}>
              {taken ? c.pick : c.retry}
            </Button>
          )}
          <Text style={text}>{c.help}</Text>
          <Hr style={hr} />
          <Text style={footerSmall}>centruldearabalibaneza.com</Text>
        </Container>
      </Body>
    </Html>
  );
};

export const template = {
  component: TrialSlotTakenEmail,
  subject: (data: Record<string, any>) =>
    T[data?.lang === "en" ? "en" : "ro"].subject,
  displayName: "Proba nu s-a programat (către cursant)",
  previewData: { name: "Maria", reason: "conflict", lang: "ro" },
} satisfies TemplateEntry;

const main = {
  backgroundColor: "#ffffff",
  fontFamily: "'Inter', Arial, sans-serif",
};
const container = { padding: "20px 25px", maxWidth: "560px", margin: "0 auto" };
const h1 = {
  fontSize: "22px",
  fontWeight: "700" as const,
  color: "#1a1a2e",
  margin: "20px 0 16px",
};
const text = {
  fontSize: "15px",
  color: "#4a4a5a",
  lineHeight: "1.6",
  margin: "0 0 16px",
};
const button = {
  backgroundColor: "#1a1a2e",
  borderRadius: "8px",
  color: "#ffffff",
  fontSize: "15px",
  fontWeight: "600" as const,
  padding: "12px 20px",
  textDecoration: "none",
  display: "inline-block",
  margin: "4px 0 20px",
};
const hr = { borderColor: "#e5e5e5", margin: "28px 0 20px" };
const footerSmall = { fontSize: "12px", color: "#999", margin: "0" };
