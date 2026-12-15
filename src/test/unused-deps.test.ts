import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * shadcn scaffolding pulled in packages no page ever used. They were removed
 * from package.json; this keeps them from drifting back unnoticed.
 */
const REMOVED = [
  "@radix-ui/react-aspect-ratio",
  "@radix-ui/react-avatar",
  "@radix-ui/react-collapsible",
  "@radix-ui/react-context-menu",
  "@radix-ui/react-menubar",
  "@radix-ui/react-navigation-menu",
  "@radix-ui/react-progress",
  "@radix-ui/react-radio-group",
  "@radix-ui/react-scroll-area",
  "@radix-ui/react-slider",
  "@radix-ui/react-toggle",
  "@radix-ui/react-toggle-group",
  "@hookform/resolvers",
  "react-hook-form",
  "embla-carousel-react",
  "input-otp",
  "recharts",
  "vaul",
  "react-resizable-panels",
];

describe("unused dependencies", () => {
  it("are not declared in package.json", () => {
    const pkg = JSON.parse(
      readFileSync(resolve(process.cwd(), "package.json"), "utf8"),
    );
    const declared = {
      ...pkg.dependencies,
      ...pkg.devDependencies,
    };
    for (const name of REMOVED) {
      expect(declared[name], name).toBeUndefined();
    }
  });
});
