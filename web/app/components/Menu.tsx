// The menu as this reader sees it (SPEC-0018 REQ-1815, REQ-1818): the server asks the role — once per request, the same
// question every page asks (lib/role.ts) — takes the role's menu from the one list (lib/menu-list.ts) and hands only
// that to the browser code (AppNav.tsx), so nothing hidden from a reader is in the answer or in the scripts. Until the
// role is known the page holds what both roles share. Hiding an entry protects nothing: the database decides (ADR-0101).
import { Suspense } from "react";
import AppNav, { NavList, SectionTabList, SectionTabs } from "./AppNav";
import { flagsOf } from "@/lib/country-faces";
import { menuOf, SHARED_MENU } from "@/lib/menu-list";
import { type MenuPlace, SEGMENT_ROW_HEIGHT, tabRow, type SeenSection } from "@/lib/nav";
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

/** The sections, in one of their two places: the header, or the bar at the bottom of a phone (app/layout.tsx draws both,
 *  the width shows one). The role is asked once for both. */
export default function Menu({ place }: { place: MenuPlace }) {
  return (
    // two waits: the role, and — on an address with a part of its own, /series/… — which page is open
    <Suspense
      fallback={
        <Suspense fallback={<NavList sections={SHARED_MENU} path={null} place={place} />}>
          <AppNav sections={SHARED_MENU} place={place} />
        </Suspense>
      }
    >
      <RoleMenu place={place} />
    </Suspense>
  );
}

async function RoleMenu({ place }: { place: MenuPlace }) {
  return <AppNav sections={await readMenu()} place={place} />;
}

/** A section's tabs as one row above its pages (the section's layout draws it; `section` is its address in the list). A
 *  reader who sees one tab of the section, or none, gets no row. */
export function TabRow({ section }: { section: string }) {
  return (
    <Suspense
      fallback={
        <Suspense fallback={<Row section={section} menu={SHARED_MENU} waiting />}>
          <Row section={section} menu={SHARED_MENU} live waiting />
        </Suspense>
      }
    >
      <RoleRow section={section} />
    </Suspense>
  );
}

async function RoleRow({ section }: { section: string }) {
  return <Row section={section} menu={await readMenu()} live />;
}

/** `live`: with the open tab marked. `waiting`: the role is not known yet, so where the owner has a row and the shared
 *  part has none its height is kept free, without a word of what may come. */
function Row({ section, menu, live = false, waiting = false }: { section: string; menu: readonly SeenSection[]; live?: boolean; waiting?: boolean }) {
  const rowOf = (m: readonly SeenSection[]) => {
    const s = m.find((x) => x.href === section);
    return s && tabRow(s).length ? s : null;
  };
  const seen = rowOf(menu);
  if (seen) {
    const row = { label: seen.name, tabs: seen.tabs, flags: flagsOf(seen.tabs) };
    return live ? <SectionTabs {...row} /> : <SectionTabList path={null} {...row} />;
  }
  return waiting && rowOf(menuOf("owner")) ? <div aria-hidden="true" className={SEGMENT_ROW_HEIGHT} /> : null;
}
