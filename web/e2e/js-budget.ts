// SPEC-0016 M-1602: each page's first-load JavaScript, gzip, read from the build output. A page's first load is what
// every page loads (build-manifest.json `rootMainFiles`) plus the chunks of its layouts and of the page itself (its
// client-reference manifest's `entryJSFiles`), each file counted once. Chunks a page fetches later on its own
// (`next/dynamic`) are not first load and are not counted here; e2e/speed.spec.ts measures what the browser really
// downloads. The polyfill file is `nomodule` — a current browser never fetches it — and is left out.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

/** The budget (REQ-1602): 200 KB gzip, 1 KB = 1000 bytes — the stricter reading. Never raised to pass. */
export const LIMIT_BYTES = 200_000;

export type RouteSize = { route: string; bytes: number; files: number };

function manifests(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return manifests(full);
    return name === "page_client-reference-manifest.js" ? [full] : [];
  });
}

export function routeSizes(buildDir: string): RouteSize[] {
  const root = (JSON.parse(readFileSync(path.join(buildDir, "build-manifest.json"), "utf-8")) as { rootMainFiles: string[] }).rootMainFiles;
  const gz = new Map<string, number>();
  const size = (file: string) => {
    if (!gz.has(file)) gz.set(file, gzipSync(readFileSync(path.join(buildDir, file))).length);
    return gz.get(file) as number;
  };
  const out: RouteSize[] = [];
  for (const file of manifests(path.join(buildDir, "server", "app"))) {
    // the manifest is a script that assigns globalThis.__RSC_MANIFEST["<route>/page"] = {...}: run it in a sandbox object
    const scope: { __RSC_MANIFEST?: Record<string, { entryJSFiles?: Record<string, string[]> }> } = {};
    new Function("globalThis", readFileSync(file, "utf-8"))(scope);
    for (const [key, manifest] of Object.entries(scope.__RSC_MANIFEST ?? {})) {
      const route = key.replace(/\/page$/, "") || "/";
      if (route.startsWith("/_")) continue; // Next's own not-found and error pages
      const files = new Set([...root, ...Object.values(manifest.entryJSFiles ?? {}).flat()]);
      out.push({ route, bytes: [...files].reduce((s, f) => s + size(f), 0), files: files.size });
    }
  }
  return out.sort((a, b) => a.route.localeCompare(b.route));
}
