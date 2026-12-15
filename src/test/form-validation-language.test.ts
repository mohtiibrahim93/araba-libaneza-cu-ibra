import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { code } from "./helpers/sourceText";

vi.mock("@/hooks/useSiteTexts", () => ({ useSiteTexts: () => [] }));

/**
 * The group sign-up form and the contact form showed the browser's own
 * "Please fill out this field" bubbles, in the browser's language (QA, 28 Nov
 * 2026, item 15). They check themselves now (noValidate) and say what is
 * wrong under the field, in the page's language, as /trial does.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const { contactFieldErrors } = await import("@/pages/Contact");

describe("the contact form", () => {
  it("turns the browser's bubbles off", () => {
    expect(code(read("src/pages/Contact.tsx"))).toContain(
      code("<form onSubmit={submit} noValidate"),
    );
  });

  it("says what is wrong under each field, in Romanian", () => {
    expect(
      contactFieldErrors({ name: "", email: "", phone: "", message: "" }, "ro"),
    ).toEqual({
      name: "Te rugăm să scrii numele.",
      email: "Te rugăm să scrii un email valid.",
      message: "Scrie te rugăm câteva cuvinte în mesaj.",
    });
  });

  it("and in English", () => {
    expect(
      contactFieldErrors(
        { name: "Ana", email: "ana@", phone: "123", message: "Bună ziua" },
        "en",
      ),
    ).toEqual({
      email: "Please enter a valid email address.",
      phone: "That phone number doesn't look valid.",
    });
  });

  it("lets a complete message through, phone optional", () => {
    expect(
      contactFieldErrors(
        {
          name: "Ana",
          email: "ana@example.com",
          phone: "",
          message: "Vreau detalii despre A1.",
        },
        "ro",
      ),
    ).toEqual({});
  });

  it("marks the field, describes it and sends the reCAPTCHA token to the server", () => {
    const src = read("src/pages/Contact.tsx");
    expect(src).toContain(
      '"aria-invalid": fieldErrors[field] ? true : undefined',
    );
    expect(src).toContain("`${FIELD_IDS[field]}-error`");
    expect(src).toContain("document.getElementById(FIELD_IDS[first])?.focus()");
    expect(src).not.toContain("toast.error(c.errName)");
    expect(src).toContain('getRecaptchaToken("contact")');
    // Audit D4: the route verifies the token; the page only forwards it.
    expect(src).toContain("recaptchaToken ? { recaptchaToken }");
  });
});

describe("the group sign-up form", () => {
  const form = read("src/components/RegistrationFormSection.tsx");

  it("turns the browser's bubbles off", () => {
    expect(code(form)).toContain(
      code("<form onSubmit={handleSubmit} noValidate"),
    );
  });

  it("checks the child's name and age itself, which only the browser did", () => {
    expect(form).toContain('courseType === "kids" && !childName.trim()');
    expect(form).toContain('courseType === "kids" && !childAge.trim()');
    expect(form).toContain('"Completează numele copilului."');
    expect(form).toContain('"Fill in the child\'s name."');
    expect(form).toContain("showErrors={submitAttempted}");
    const kids = read("src/components/RegistrationForm/KidsFields.tsx");
    expect(kids).toContain('age: "Completează vârsta copilului."');
    expect(kids).toContain('age: "Fill in the child\'s age."');
    expect(kids).toContain('aria-describedby={nameError ? "childName-error"');
  });

  it("does not add the child's fields to the analytics events", () => {
    expect(code(form)).toContain(
      code(`field !== "early_start" &&
      field !== "child_name" &&
      field !== "child_age"`),
    );
  });

  it("already says under name, phone and email what is wrong", () => {
    const lead = read("src/components/RegistrationForm/LeadFields.tsx");
    for (const m of [
      "t.nameRequiredError",
      "t.validPhoneError",
      "t.validEmailError",
    ])
      expect(lead).toContain(m);
  });
});
