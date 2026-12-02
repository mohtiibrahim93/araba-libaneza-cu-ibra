/**
 * Where a floating button may sit without covering the page.
 *
 * The "Întreabă despre cursuri" button floats over every page, and it covered
 * the /trial time slots and the prices on a phone, and the next-lesson row of
 * a running group on a computer (QA, 28 Nov 2026). The owner's answer: move it
 * to the right and keep it off what people read and write. So it steps aside
 * while someone types, and shows only where nothing a reader needs is under
 * it: no text, no link, button or field, no icon.
 */

/** Anything that can be pressed, ticked or typed into. */
const INTERACTIVE = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "label",
  "summary",
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="option"]',
  '[contenteditable=""]',
  '[contenteditable="true"]',
].join(",");

/** Fields that open a keyboard: while one has the focus, the visitor writes. */
const TEXT_ENTRY = [
  "textarea",
  "select",
  '[contenteditable=""]',
  '[contenteditable="true"]',
  "input:not([type])",
  ...[
    "text",
    "email",
    "tel",
    "search",
    "url",
    "number",
    "password",
    "date",
    "time",
    "datetime-local",
    "month",
    "week",
  ].map((t) => `input[type="${t}"]`),
].join(",");

/** True while the visitor is typing into a field. */
export function isTyping(active: Element | null | undefined): boolean {
  return !!active && typeof active.matches === "function"
    ? active.matches(TEXT_ENTRY)
    : false;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const inside = (r: Box, x: number, y: number, slack = 2) =>
  x >= r.left - slack &&
  x <= r.right + slack &&
  y >= r.top - slack &&
  y <= r.bottom + slack;

/** Does `el`'s own text have a letter drawn at (x, y)? */
function textAt(el: Element, x: number, y: number, doc: Document): boolean {
  if (typeof doc.createRange !== "function") return false;
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType !== 3 || !node.textContent?.trim()) continue;
    const range = doc.createRange();
    range.selectNodeContents(node);
    if (typeof range.getClientRects !== "function") continue;
    for (const r of Array.from(range.getClientRects()))
      if (inside(r, x, y)) return true;
  }
  return false;
}

/** A picture that says something: an icon or a small image, not a backdrop. */
function smallMedia(el: Element): boolean {
  if (!el.matches("img,svg,video,canvas,iframe,picture")) return false;
  if (el.matches("video,canvas,iframe")) return true;
  const r = el.getBoundingClientRect();
  return r.width < 160 || r.height < 160;
}

/**
 * Is anything a reader needs under `box`? Samples a grid of points every
 * 12px and looks at the topmost element under each, ignoring `self` (the
 * floating button). Without layout (a test, an old browser) it answers no,
 * so the button stays where it was.
 */
export function coversContent(
  box: Box,
  self: Element,
  doc: Document = document,
): boolean {
  if (typeof doc.elementsFromPoint !== "function") return false;
  const steps = (from: number, to: number) => {
    const out: number[] = [];
    for (let v = from + 1; v < to - 1; v += 12) out.push(v);
    out.push(to - 1);
    return out;
  };
  for (const y of steps(box.top, box.bottom)) {
    for (const x of steps(box.left, box.right)) {
      const under = doc
        .elementsFromPoint(x, y)
        .find((el) => !self.contains(el));
      if (!under || under === doc.documentElement || under === doc.body)
        continue;
      if (under.closest(INTERACTIVE)) return true;
      if (smallMedia(under)) return true;
      if (textAt(under, x, y, doc)) return true;
    }
  }
  return false;
}
