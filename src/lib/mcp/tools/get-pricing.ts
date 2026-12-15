import { defineTool } from "@lovable.dev/mcp-js";

import {
  GROUP_MONTHLY_ONLINE,
  KIDS_GROUP_MONTHLY,
  PRIVATE_LESSON,
  physicalPrice,
} from "../../../../supabase/functions/_shared/prices";

// The same values Stripe charges (supabase/functions/_shared/prices.ts),
// imported relatively: the Deno-bundled MCP function does not resolve the
// Vite "@/..." alias, and the bundler inlines this dependency-free module.
const ONLINE_PRICES = {
  groupMonthly: GROUP_MONTHLY_ONLINE as Record<string, number>,
  privateLesson: PRIVATE_LESSON,
  kidsPrivateLesson: PRIVATE_LESSON,
  kidsGroupMonthly: KIDS_GROUP_MONTHLY,
};

export default defineTool({
  name: "get_pricing",
  title: "Get course pricing",
  description:
    "Return current pricing (LEI) for all course formats offered by Arabă Libaneză cu Ibra: group monthly per CEFR level, private 1:1, and kids programs. Includes both online and physical (in-center) prices.",
  inputSchema: {},
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: () => {
    const groupMonthly = Object.fromEntries(
      Object.entries(ONLINE_PRICES.groupMonthly).map(([lvl, online]) => [
        lvl,
        { online, fizic: physicalPrice(online), unit: "LEI/month" },
      ]),
    );
    const pricing = {
      currency: "LEI",
      groupMonthly,
      privateLesson: {
        online: ONLINE_PRICES.privateLesson,
        fizic: physicalPrice(ONLINE_PRICES.privateLesson),
        unit: "LEI/lesson",
      },
      kidsPrivateLesson: {
        online: ONLINE_PRICES.kidsPrivateLesson,
        fizic: physicalPrice(ONLINE_PRICES.kidsPrivateLesson),
        unit: "LEI/lesson",
      },
      kidsGroupMonthly: {
        online: ONLINE_PRICES.kidsGroupMonthly,
        fizic: physicalPrice(ONLINE_PRICES.kidsGroupMonthly),
        unit: "LEI/month/child (not open yet, notify-me only; groups of max. 6, 60-minute lessons, max. 8 lessons a month)",
      },
    };
    return {
      content: [{ type: "text", text: JSON.stringify(pricing, null, 2) }],
      structuredContent: pricing,
    };
  },
});
