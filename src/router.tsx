/**
 * Search params are read and written as plain text.
 *
 * TanStack's default stringifier JSON-encodes any string value that happens to
 * parse as JSON, so that it round-trips back as a string. `page=2` therefore
 * became `?page=%222%22`, and the blog's own "2" button led to a URL whose
 * page parameter was the three characters `"2"`. Dropping the parser argument
 * keeps objects JSON-encoded and leaves strings alone, so `?page=2` stays
 * `?page=2` (src/test/search-params.test.ts).
 *
 * The default parser JSON-parses every value that looks like JSON, which can
 * change a value on the way in: a token such as `1234e5` becomes the number
 * 123400000. Parsing with an identity function leaves only the query decoder's
 * own exact conversions ("2" -> 2, "true" -> true, and only when the text
 * round-trips unchanged). Each page declares what it reads on its route's
 * validateSearch (src/lib/searchSchemas.ts), which turns those back into text.
 */
import { QueryClient } from "@tanstack/react-query";
import {
  createRouter,
  parseSearchWith,
  stringifySearchWith,
} from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    parseSearch: parseSearchWith((value) => value),
    stringifySearch: stringifySearchWith(JSON.stringify),
    defaultPreloadStaleTime: 0,
  });

  return router;
};
