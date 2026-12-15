import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { code } from "./helpers/sourceText";

/**
 * The level test, /test-de-nivel (QA, 28 Nov 2026, item 21).
 *
 *  - It showed both "Progres salvat în acest browser… pe alt dispozitiv începi
 *    cu un pașaport nou" (the game's footer) and "Progresul se salvează în
 *    contul…" (the account box). For a signed-in student the second is true:
 *    useStudentSync keeps the progress in step with the account. For a
 *    visitor without an account only the first is, and the box offers an
 *    account instead. Each now shows only its own.
 *  - The intro said you write the answers; 18 of the 24 questions are
 *    multiple choice.
 *  - "Publică corecturile" must be the owner's alone.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("one progress message at a time", () => {
  it("tells the game when a student is signed in", () => {
    for (const p of ["src/pages/TestDeNivel.tsx", "src/pages/Joaca.tsx"]) {
      expect(code(read(p)), p).toContain(code("accountSync={!!user}"));
    }
    const game = code(read("src/components/YallaGame.tsx"));
    expect(game).toContain(code("win.YALLA_ACCOUNT = accountSync;"));
    expect(game).toContain(
      code('win.dispatchEvent(new win.Event("yalla-account"));'),
    );
    // Again on every load of the frame: a reload is a new document.
    expect(game).toContain(code("onLoad={applyAccountFlag}"));
  });

  it("drops the game's 'new passport on another device' line for an account", () => {
    const app = code(read("public/yalla/app.js"));
    expect(app).toContain(
      code(
        "const accountNoteHidden = () => window.YALLA_ACCOUNT === true && !saveFailed;",
      ),
    );
    expect(app).toContain(
      code('<span class="save-note"${accountNoteHidden() ? " hidden" : ""}>'),
    );
    expect(app).toContain(code('window.addEventListener("yalla-account"'));
  });

  it("keeps the 'stays in your browser' line off the page for an account", () => {
    expect(code(read("src/pages/TestDeNivel.tsx"))).toContain(
      code(".filter((line, i) => !(user && i === c.honest.length - 1))"),
    );
  });
});

describe("the intro says what the test asks", () => {
  it("is mostly multiple choice, as the question bank is", () => {
    const plus = read("public/yalla/plus.js");
    const questions = plus.split(/\n {2}q\(\n/).slice(1);
    expect(questions).toHaveLength(24);
    const typed = questions.filter((q) => /\n {4}null,\n/.test(q)).length;
    expect(typed).toBeLessThan(24 - typed);
  });

  it("no longer says you write the answers", () => {
    const page = read("src/pages/TestDeNivel.tsx");
    expect(page).not.toContain("scrii răspunsul în arabizi");
    expect(page).not.toContain("write your answer in Arabizi");
    expect(page).toContain("la cele mai multe alegi răspunsul dintre variante");
    expect(page).toContain("most questions are multiple choice");
    const plus = read("public/yalla/plus.js");
    expect(plus).not.toContain("Citești situații și scrii expresii scurte");
    expect(plus).toContain("Most are multiple choice");
  });
});

describe("'Publică corecturile' is the owner's alone", () => {
  it("shows only for a confirmed admin", () => {
    const game = code(read("src/components/YallaGame.tsx"));
    expect(game).toContain(
      code('invokeAdmin<{ isAdmin?: boolean }>({ action: "whoami" })'),
    );
    expect(game).toContain(code("setSignedIn(Boolean(who?.isAdmin))"));
    expect(game).toContain(code("{signedIn && (<button"));
  });

  it("is refused by the server for anyone else", () => {
    const fn = read("supabase/functions/admin-registrations/index.ts");
    const gate = fn.indexOf("if (!isAdmin) {");
    expect(gate).toBeGreaterThan(-1);
    // Only a confirmed, non-anonymous mailbox on the ADMIN_EMAILS list.
    expect(fn).toContain(
      "const callerEmail = await confirmedCallerEmail(supabase, req);",
    );
    expect(
      readFileSync("supabase/functions/_shared/auth.ts", "utf8"),
    ).toContain("caller.email_confirmed_at && !caller.is_anonymous");
    expect(fn.indexOf('action === "whoami"')).toBeGreaterThan(gate);
    expect(fn.indexOf('action === "save_card_overrides"')).toBeGreaterThan(
      gate,
    );
  });
});
