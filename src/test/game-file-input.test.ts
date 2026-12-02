import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

/**
 * The game's file pickers (QA, 28 Nov 2026, item 23): the browser drew its
 * own "Choose File / No file chosen", in the browser's language, whatever the
 * game's. A button and the file's name, in the game's language, show instead;
 * the real input stays, hidden, for the click, the keyboard and screen readers.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const i18n = read("public/yalla/i18n.js");

type GameI18n = {
  fileField: (label: string, attrs: string) => string;
};
/** Runs public/yalla/i18n.js as the game frame would, with ?lang=. */
function loadI18n(lang: "ro" | "en"): GameI18n {
  window.history.replaceState({}, "", `/yalla/index.html?lang=${lang}`);
  new Function(i18n)();
  return (window as unknown as { YallaI18n: GameI18n }).YallaI18n;
}

afterEach(() => {
  document.body.innerHTML = "";
  document.documentElement.classList.remove("focus");
  window.history.replaceState({}, "", "/");
});

describe("the game's file picker", () => {
  it("speaks Romanian in the Romanian game", () => {
    const html = loadI18n("ro").fileField(
      "Încarcă progresul",
      'id="progress-import" accept=".json"',
    );
    expect(html).toContain("Alege fișierul");
    expect(html).toContain("Niciun fișier ales");
    expect(html).toContain('<input type="file" id="progress-import"');
  });

  it("speaks English in the English game", () => {
    const html = loadI18n("en").fileField(
      "Upload your progress",
      'id="progress-import"',
    );
    expect(html).toContain("Choose a file");
    expect(html).toContain("No file chosen");
    expect(html).not.toContain("Alege fișierul");
  });

  it("shows the chosen file's name", () => {
    const game = loadI18n("en");
    document.body.innerHTML = game.fileField("Upload", 'id="pick"');
    const input = document.getElementById("pick") as HTMLInputElement;
    const file = new File(["{}"], "Yalla-progres.json", {
      type: "application/json",
    });
    Object.defineProperty(input, "files", { value: [file] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.querySelector(".file-name")?.textContent).toBe(
      "Yalla-progres.json",
    );
  });

  it("is used for every file input in the game", () => {
    const transfer = read("public/yalla/transfer.js");
    const academy = read("public/yalla/academy.js");
    expect(transfer).toMatch(/fileField\([^)]*\), 'id="progress-import"/);
    for (const id of ["assignment-import", "edits-import"])
      expect(academy).toMatch(new RegExp(`fileField\\([^)]*\\), 'id="${id}"`));
    // The only bare file inputs left are the fallbacks for a missing i18n.js.
    for (const src of [transfer, academy])
      expect(src.match(/<input type="file"/g)?.length).toBe(1);
  });

  it("hides the browser's own control but keeps it usable", () => {
    const css = read("public/yalla/styles.css");
    expect(css).toContain(".file-action input[type=file]");
    expect(css).toContain("clip:rect(0,0,0,0)");
    expect(css).not.toMatch(
      /\.file-action input\[type=file\][^}]*display:none/,
    );
    expect(css).toContain(".file-action:focus-within .file-pick");
  });
});
