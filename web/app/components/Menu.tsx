// The menu as this reader sees it (SPEC-0018 REQ-1815, REQ-1818): the server asks the role — once per request, the same
// question every page asks (lib/role.ts) — takes the role's menu from the one list (lib/menu-list.ts) and hands only
// that to the browser code (AppNav.tsx), so nothing hidden from a reader is in the answer or in the scripts. Until the
// role is known the page holds what both roles share. Hiding an entry protects nothing: the database decides (ADR-0101).
import { Suspense } from "react";
import AppNav, { NavList } from "./AppNav";
import { menuOf, SHARED_MENU } from "@/lib/menu-list";
import type { SeenSection } from "@/lib/nav";
import { roleAnswer } from "@/lib/role";
import { createClient } from "@/lib/supabase/server";

/** The reader's menu; nobody signed in: none, and the database is not asked. When the role cannot be read the shared
 *  part stands — the page itself says what went wrong. */
async function readMenu(): Promise<readonly SeenSection[]> {
  const supabase = await createClient();
  // from the cookie, for "is there anyone to ask for" only; who it is, the database checks
  const { data } = await supabase.auth.getSession();
  if (!data.session) return [];
  const role = await roleAnswer(supabase);
  return role.error ? SHARED_MENU : menuOf(role.data);
}

/** The sections in the header. */
export default function Menu() {
  return (
    // two waits: the role, and — on an address with a part of its own, /series/… — which page is open
    <Suspense
      fallback={
        <Suspense fallback={<NavList sections={SHARED_MENU} path={null} />}>
          <AppNav sections={SHARED_MENU} />
        </Suspense>
      }
    >
      <RoleMenu />
    </Suspense>
  );
}

async function RoleMenu() {
  return <AppNav sections={await readMenu()} />;
}
