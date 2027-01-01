// How the cash river moves (SPEC-0028 REQ-2849; D-783 C): it builds itself once when it comes into view, and a change of the year changes its
// widths smoothly. The figures are never this file's: the page holds the finished picture with the exact printed texts at every moment
// (./cash-river.ts laid it out), a moving amount is written over its exact text for the eye alone, and the end of every movement, whatever
// ends it, is the finished picture as it was laid out. First half: where everything stands at a moment, without a browser. Second half: the
// clock, which writes those places into the picture by itself, so that React is not asked on every frame.
import { curve, labelAt, type Picture, type RiverYear } from "./cash-river";

export const BUILD_MS = 2500;
export const CHANGE_MS = 900;
/** Somebody who stops with only the edge of the river on the screen does not wait for it longer than this. */
export const WAIT_MS = 1200;

// ---- where everything stands ----------------------------------------------------------------------------------------------------

/** An amount on its way: a number for the eye, and what stands around it in the text ("bn"). Null: the text holds no single number. */
type Count = { value: number; around: string } | null;
type NodeAt = { x: number; y: number; h: number; labelX: number; labelY: number; side: string; seen: number; count: Count };
type LinkAt = { x1: number; y1: number; x2: number; y2: number; width: number; /** How far it has run from left to right, 0 to 1. */ front: number };
type RowAt = { share: number; seen: number; count: Count };
export type Frame = { nodes: Record<string, NodeAt>; links: Record<string, LinkAt>; rows: Record<string, RowAt> };
type Progress = (kind: keyof Frame, id: string) => number;

const ONE_NUMBER = /^(\D*)(\d[\d,]*(?:\.\d+)?)(\D*)$/;
const countOf = (text: string): Count => {
  const found = ONE_NUMBER.exec(text);
  return found ? { value: Number(found[2].replace(/,/g, "")), around: `${found[1]}|${found[3]}` } : null;
};
/** An amount on its way, written in the form of its exact text. At the end, and wherever no single number stands, it is that text itself. */
export function countText(text: string, value: number | null): string {
  const found = ONE_NUMBER.exec(text);
  if (!found || value === null || value === countOf(text)!.value) return text;
  const [whole, part] = value.toFixed(found[2].split(".")[1]?.length ?? 0).split(".");
  const plain = /^\d{4,}/.test(found[2]);
  return `${found[1]}${plain ? whole : whole.replace(/\B(?=(\d{3})+$)/g, ",")}${part ? `.${part}` : ""}${found[3]}`;
}

/** The finished picture. */
export function finished(picture: Picture): Frame {
  return {
    nodes: Object.fromEntries(picture.nodes.map((n) => {
      const [labelX, labelY] = labelAt(n);
      return [n.id, { x: n.x, y: n.y, h: n.h, labelX, labelY, side: n.side, seen: 1, count: countOf(n.text) }];
    })),
    links: Object.fromEntries(picture.links.map((l) => [l.id, { x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2, width: l.width, front: 1 }])),
    rows: Object.fromEntries(picture.upright.map((r) => [r.id, { share: r.share, seen: 1, count: countOf(r.text) }])),
  };
}
const nought = (count: Count): Count => count && { ...count, value: 0 };
const closedNode = (n: NodeAt): NodeAt => ({ ...n, y: n.y + n.h / 2, h: 0, seen: 0, count: nought(n.count) });
const closedLink = (l: LinkAt): LinkAt => ({ ...l, width: 0, front: 0 });
const closedRow = (r: RowAt): RowAt => ({ share: 0, seen: 0, count: nought(r.count) });
const each = <T>(of: Record<string, T>, make: (one: T, id: string) => T): Record<string, T> => Object.fromEntries(Object.entries(of).map(([id, one]) => [id, make(one, id)]));
/** Before the building: every point and every flow closed, in its own place. */
export const closed = (to: Frame): Frame => ({ nodes: each(to.nodes, closedNode), links: each(to.links, closedLink), rows: each(to.rows, closedRow) });

const between = (a: number, b: number, p: number) => (p >= 1 ? b : a + (b - a) * p);
// an amount in another unit (million, billion) is not counted from: it is the new one at once
const counted = (a: Count, b: Count, p: number): Count => (a && b && a.around === b.around ? { ...b, value: between(a.value, b.value, p) } : b);
/** A moment on the way from one picture to another. What the first does not hold, or names on another side, opens from nothing. */
export function onTheWay(from: Frame, to: Frame, progress: Progress): Frame {
  return {
    nodes: each(to.nodes, (b, id) => {
      const [a, p] = [from.nodes[id]?.side === b.side ? from.nodes[id] : closedNode(b), progress("nodes", id)];
      return { x: between(a.x, b.x, p), y: between(a.y, b.y, p), h: between(a.h, b.h, p), labelX: between(a.labelX, b.labelX, p), labelY: between(a.labelY, b.labelY, p), side: b.side, seen: between(a.seen, 1, Math.min(1, p * 2.5)), count: counted(a.count, b.count, p) };
    }),
    links: each(to.links, (b, id) => {
      const [a, p] = [from.links[id] ?? closedLink(b), progress("links", id)];
      return { x1: between(a.x1, b.x1, p), y1: between(a.y1, b.y1, p), x2: between(a.x2, b.x2, p), y2: between(a.y2, b.y2, p), width: between(a.width, b.width, p), front: between(a.front, 1, Math.min(1, p * 1.5)) };
    }),
    rows: each(to.rows, (b, id) => {
      const [a, p] = [from.rows[id] ?? closedRow(b), progress("rows", id)];
      return { share: between(a.share, b.share, p), seen: between(a.seen, 1, Math.min(1, p * 2.5)), count: counted(a.count, b.count, p) };
    }),
  };
}

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** The building at a moment (0 to 1): from left to right, revenue first; a flow runs out of its point while the point it reaches opens. On a phone from top to bottom. */
export function building(to: Frame, t: number): Progress {
  const places = [...new Set(Object.values(to.nodes).map((n) => n.x))].sort((a, b) => a - b);
  const step = 0.6 / Math.max(1, places.length - 1);
  const rows = Object.keys(to.rows);
  return (kind, id) => {
    if (kind === "nodes") return ease((t - places.indexOf(to.nodes[id].x) * step) / 0.4);
    if (kind === "links") return ease((t - 0.08 - (places.filter((x) => x < to.links[id].x1).length - 1) * step) / 0.4);
    return ease((t - (rows.indexOf(id) * 0.6) / Math.max(1, rows.length - 1)) / 0.4);
  };
}
export const changing = (t: number): Progress => () => ease(t);

/** The height every year's wide picture is given: the tallest one's, so that nothing below it moves when the year changes. */
export const roomFor = (years: readonly RiverYear[]): number => Math.max(...years.map((year) => year.picture?.height ?? 0));

// ---- in the browser -------------------------------------------------------------------------------------------------------------

// a browser without the question (an old one, or a test's) is not printing
const printing = () => (typeof window.matchMedia === "function" ? window.matchMedia("print") : null);
/** Calls before the page is printed or saved as a PDF. */
export function beforePaper(call: () => void): () => void {
  const print = printing();
  const turned = () => {
    if (print?.matches) call();
  };
  window.addEventListener("beforeprint", call);
  print?.addEventListener("change", turned);
  return () => {
    window.removeEventListener("beforeprint", call);
    print?.removeEventListener("change", turned);
  };
}

/** Says when the river comes into view and leaves it, and whether enough of it stands there to begin. In a browser that cannot tell it stays still. */
export function watchView(box: Element, say: (seen: boolean, enough: boolean) => void): () => void {
  if (typeof IntersectionObserver !== "function") return () => undefined;
  const eye = new IntersectionObserver((entries) => {
    const last = entries[entries.length - 1];
    say(last.isIntersecting, last.intersectionRatio >= 0.3 || last.intersectionRect.height >= (last.rootBounds?.height ?? Infinity) / 2);
  }, { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5] });
  eye.observe(box);
  return () => eye.disconnect();
}

// What holds for one visit of the page: that the river was built, and that it is paused. A visit is the life of the page's own <main>: it
// outlives another case and a tab of the lab that was left, and Next may keep it, hidden, for the way back, which is then the same visit.
type Visit = { built: boolean; paused: boolean };
const visits = new WeakMap<Element, Record<string, Visit>>();
function visitOf(root: HTMLElement): Visit {
  const page = root.closest("main") ?? root;
  const rivers = visits.get(page) ?? {};
  visits.set(page, rivers);
  return (rivers[root.dataset.testid ?? ""] ??= { built: false, paused: false });
}
export const hasBuilt = (root: HTMLElement): boolean => visitOf(root).built;
export const isPaused = (root: HTMLElement): boolean => visitOf(root).paused;
export const keepPaused = (root: HTMLElement, paused: boolean): void => {
  visitOf(root).paused = paused;
};

const all = (root: Element, what: string) => [...root.querySelectorAll<HTMLElement | SVGElement>(what)];
// only what is another than it was is written: most of the picture stands still at most moments, and a text that is written again is laid out again
const put = (el: Element, name: string, value: string | number) => {
  if (el.getAttribute(name) !== String(value)) el.setAttribute(name, String(value));
};
const dim = (el: HTMLElement | SVGElement, seen: number) => {
  const value = seen >= 1 ? "" : seen.toFixed(3);
  if (el.style.opacity !== value) el.style.opacity = value;
};
/** Writes an amount on its way over its exact text, which stays in the page. In the wide picture a text of its own holds it, in the upright one an attribute: no reader of the page's text meets it. */
function count(el: HTMLElement | SVGElement | null, over: HTMLElement | SVGElement | null, text: string, value: Count, seen: number) {
  if (!el) return;
  const said = countText(text, value?.value ?? null);
  const shown = said === text ? "" : said;
  dim(el, seen);
  el.toggleAttribute("data-counting", shown !== "");
  if (!over) return;
  if (!(over instanceof SVGElement)) return put(over, "data-count", shown);
  dim(over, seen);
  if (over.textContent !== shown) over.textContent = shown;
}
// a bar is scaled, never given another width: the page is not laid out again on every frame. The small part keeps a bar of almost nought from growing out of the card
const scale = (now: number, end: number) => (now + 0.007) / (end + 0.007);

function paint(root: HTMLElement, picture: Picture, frame: Frame) {
  const end = finished(picture);
  const shows = (form: string) => Boolean(root.querySelector(`[data-testid="${form}"]`)?.getClientRects().length);
  if (shows("river-wide")) {
    for (const g of all(root, "[data-node]")) {
      const id = g.dataset.node!;
      const [at, to, rect] = [frame.nodes[id], end.nodes[id], g.querySelector("rect")];
      if (!at || !rect) continue;
      for (const [name, value] of [["x", at.x], ["y", at.y], ["height", at.h]] as const) put(rect, name, value);
      const over = root.querySelector<SVGElement>(`svg [data-count="${id}"]`);
      for (const text of [...all(g, "text"), ...(over ? [over] : [])]) {
        put(text, "transform", `translate(${at.labelX - to.labelX} ${at.labelY - to.labelY})`);
        dim(text, at.seen);
      }
      count(g.querySelector<SVGElement>("[data-amount]"), over, picture.nodes.find((n) => n.id === id)!.text, at.count, at.seen);
    }
    for (const g of all(root, "[data-link]")) {
      const at = frame.links[g.dataset.link!];
      if (!at) continue;
      const [flow, streak] = all(g, "path");
      const d = curve(at.x1, at.y1, at.x2, at.y2);
      put(flow, "d", d);
      put(flow, "stroke-width", at.width);
      if (at.front < 1) put(flow, "stroke-dasharray", `${at.front} 2`);
      else flow.removeAttribute("stroke-dasharray");
      if (!streak) continue;
      put(streak, "d", d);
      dim(streak, at.front < 1 ? 0 : 1);
    }
  }
  if (!shows("river-upright")) return;
  for (const li of all(root, "[data-row]")) {
    const id = li.dataset.row!;
    const [at, bar] = [frame.rows[id], li.querySelector<HTMLElement>("[data-bar]")];
    if (!at || !bar) continue;
    bar.style.transform = `scaleX(${scale(at.share, end.rows[id].share)})`;
    count(li.querySelector<HTMLElement>("[data-amount]"), li.querySelector<HTMLElement>("[data-count]"), picture.upright.find((r) => r.id === id)!.text, at.count, at.seen);
  }
}

/** The picture exactly as it was laid out, with nothing of a movement left on it. */
function settle(root: HTMLElement, picture: Picture) {
  for (const g of all(root, "[data-node]")) {
    const node = picture.nodes.find((n) => n.id === g.dataset.node);
    const rect = g.querySelector("rect");
    if (node && rect) for (const [name, value] of [["x", node.x], ["y", node.y], ["height", node.h]] as const) rect.setAttribute(name, String(value));
    for (const text of all(g, "text")) {
      text.removeAttribute("transform");
      text.style.opacity = "";
    }
  }
  for (const g of all(root, "[data-link]")) {
    const link = picture.links.find((l) => l.id === g.dataset.link);
    const [flow, streak] = all(g, "path");
    flow.removeAttribute("stroke-dasharray");
    if (streak) streak.style.opacity = "";
    if (!link) continue;
    flow.setAttribute("d", link.d);
    flow.setAttribute("stroke-width", String(link.width));
    streak?.setAttribute("d", link.d);
  }
  for (const bar of all(root, "[data-bar]")) bar.style.transform = "";
  for (const el of all(root, "[data-amount]")) {
    el.style.opacity = "";
    el.removeAttribute("data-counting");
  }
  for (const over of all(root, "[data-count]")) {
    if (!(over instanceof SVGElement)) {
      over.dataset.count = "";
      continue;
    }
    over.textContent = over.style.opacity = "";
    over.removeAttribute("transform");
  }
}

export type Motion = {
  /** Another year: the widths change from where they stand now. The same picture again changes nothing. */
  show: (picture: Picture) => void;
  /** Closed, until enough of it is in view. */
  hold: (picture: Picture) => void;
  /** The building, which a visit has once. */
  build: (picture: Picture) => void;
  /** The component goes away or is hidden, its picture perhaps kept for the way back: finished, whatever it was doing. */
  leave: () => void;
  /** Nothing moves any more: the finished picture, at once. */
  rest: (picture: Picture | null) => void;
};
/** The clock of one river. `root` is its figure; `data-motion` on it names the movement while there is one. */
export function riverMotion(root: HTMLElement): Motion {
  let now: Frame | null = null;
  let said = "";
  let last: Picture | null = null;
  let frame = 0;
  const rest = (picture: Picture | null) => {
    window.cancelAnimationFrame(frame);
    if (picture && root.dataset.motion) settle(root, picture);
    delete root.dataset.motion;
    last = picture;
    now = picture && finished(picture);
    said = JSON.stringify(picture);
  };
  const go = (kind: string, from: Frame, picture: Picture, ms: number, progress: (to: Frame, t: number) => Progress) => {
    window.cancelAnimationFrame(frame);
    const to = finished(picture);
    const write = (t: number) => {
      now = onTheWay(from, to, progress(to, t));
      paint(root, picture, now);
    };
    said = JSON.stringify(picture);
    last = picture;
    root.dataset.motion = kind;
    // the first moment is written before the browser paints, so that the finished picture never flashes
    write(0);
    if (ms === Infinity) return;
    let start: number | null = null;
    const step = (time: number) => {
      start ??= time;
      const t = (time - start) / ms;
      if (t >= 1) return rest(picture);
      write(t);
      frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
  };
  const unlessPaper = (move: (picture: Picture) => void) => (picture: Picture) => (printing()?.matches ? rest(picture) : move(picture));
  return {
    rest,
    leave: () => rest(last),
    show: unlessPaper((picture) => {
      if (said === JSON.stringify(picture)) return;
      // from a year without a picture there is no width to come from
      if (!now) return rest(picture);
      go("change", now, picture, CHANGE_MS, (_, t) => changing(t));
    }),
    hold: unlessPaper((picture) => go("wait", closed(finished(picture)), picture, Infinity, () => () => 0)),
    build: unlessPaper((picture) => {
      visitOf(root).built = true;
      go("build", closed(finished(picture)), picture, BUILD_MS, building);
    }),
  };
}
