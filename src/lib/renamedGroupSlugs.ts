/**
 * Group page addresses that were changed, old slug → new slug.
 *
 * A group's slug is stored when it is first saved (src/lib/groupPage.ts) so a
 * link shared on WhatsApp keeps working. When the owner does change one, the
 * old address must keep working too: the group page answers it with a
 * permanent (301) redirect to the new one, in both languages
 * (src/lib/courseSlugExists.ts). The redirect only happens once no group has
 * the old slug any more, so the page never breaks while the database still
 * has it.
 */
export const RENAMED_GROUP_SLUGS: Readonly<Record<string, string>> = {
  // The English A1 online group: its start moved from 21 November 2026 to
  // 9 January 2027 (owner, 30 Nov 2026). Migration
  // 20261130120000_rename_january_2027_group_slug.sql.
  "a1-online-engleza-grupa-1-21-noiembrie-2026":
    "a1-online-engleza-grupa-1-9-ianuarie-2027",
};

/** The group's current slug when `slug` is an old one, otherwise null. */
export function renamedGroupSlug(slug: string): string | null {
  return RENAMED_GROUP_SLUGS[slug.toLowerCase()] ?? null;
}
