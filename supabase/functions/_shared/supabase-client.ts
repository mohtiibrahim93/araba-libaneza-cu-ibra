// The one supabase-js import for every edge function: one version (audit F6),
// one specifier. Functions import createClient from here, never the package.
//
// npm: rather than esm.sh (22 Dec 2026). esm.sh's build of 2.57.2 now hands
// out type declarations that point at a storage-js file that does not exist
// (storage-js resolves to its latest 2.x, whose layout changed), and the edge
// runtime follows those declarations while it builds a function's module
// graph: every function importing supabase-js failed to boot ("Module not
// found https://esm.sh/@supabase/storage-js@2.99.1/dist/module/StorageClient"),
// first seen in the e2e-payments workflow. The npm registry serves the same
// package, version and code, without esm.sh's rebuild in between.
export { createClient } from "npm:@supabase/supabase-js@2.57.2";
export type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.2";
