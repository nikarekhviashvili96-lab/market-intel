// D-739, point 2: the photo of our own library that stands in for a story without a picture of its own — six for each
// topic, files of the site (web/public/news, so no outside request and no use of the image route). The licence and the
// source of every file: docs/domain/news-photos.md; the same facts for the page's credit line: lib/news-photos.json.
import type { CategoryName } from "./news-category";
import photos from "./news-photos.json";
import { newsTopic } from "./news-topic";
import { tbilisiDay } from "./today";

export const PHOTO_TOPICS = ["markets", "economy", "companies", "technology", "energy", "banking", "world", "conflict", "general", "ge-economy", "ge-banking", "ge-politics", "ge-general"] as const;
export type PhotoTopic = (typeof PHOTO_TOPICS)[number];
export const PER_TOPIC = 6;

/** The photo topic of every topic name a list shows. "Politics" and the like are Georgia's own set: only its lists have them. */
const OF_LABEL: Partial<Record<CategoryName, PhotoTopic>> = {
  "Markets & investing": "markets",
  "Economy & policy": "economy",
  Companies: "companies",
  "Technology & AI": "technology",
  "Energy & commodities": "energy",
  "Banking & finance": "banking",
  "World & politics": "world",
  "Conflict & security": "conflict",
  // News → Investing
  "Deals & IPOs": "companies",
  "Banks & funds": "banking",
  Markets: "markets",
  "Company news": "companies",
  // News → AI
  "Models & labs": "technology",
  "AI stocks & capex": "markets",
  "AI in finance": "banking",
  "Policy & regulation": "economy",
  // Georgia
  "Economy & finance": "ge-economy",
  Business: "ge-economy",
  Banking: "ge-banking",
  Politics: "ge-politics",
};

/** The photo topic of an item: its shown topic's; without one, what its title shows, and else a general photo. On
 *  Georgia's lists the last is its own set's. */
export function photoTopic(label: CategoryName | "", title: string, georgia = false): PhotoTopic {
  if (label && OF_LABEL[label]) return OF_LABEL[label];
  if (georgia) return "ge-general";
  const topic = newsTopic(title);
  return (topic && OF_LABEL[topic]) || "general";
}

/** FNV-1a: the same number for the same text, today and tomorrow, on the server and in a test. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
}

const name = (topic: PhotoTopic, index: number) => `${topic}-${index + 1}`;

/** Each item with its photo's name. `items`: the whole list, newest first, before the filter and the pages. The photo is
 *  the story's own (a hash of its link); walking from the oldest to the newest, an item steps to its topic's next photo
 *  when the nearest older item of the same photo topic has the same one — or the nearest older one of the same label,
 *  which stands beside it once the list is filtered. So no two neighbours are alike, in the whole list, in a filtered
 *  one or across a page's end, and a new story changes no older one. */
export function withPhotos<T extends { link: string; label: string }>(items: readonly T[], topicOf: (item: T) => PhotoTopic): (T & { photo: string })[] {
  const last = new Map<string, number>();
  return items
    .toReversed()
    .map((it) => {
      const topic = topicOf(it);
      const beside = [topic, `${topic}/${it.label}`];
      const taken = beside.map((k) => last.get(k));
      let index = hash(it.link) % PER_TOPIC;
      while (taken.includes(index)) index = (index + 1) % PER_TOPIC;
      for (const k of beside) last.set(k, index);
      return { ...it, photo: name(topic, index) };
    })
    .toReversed();
}

/** The photo of Today's main story when it has no picture of its own: its topic's photo of the day the digest was written
 *  (Tbilisi). The six are taken in turn by the number of the day, so no story gets the photo of the day before — nor of
 *  the five before that — without asking which one that was. */
export function photoOfDay(topic: PhotoTopic, writtenAt: string): string {
  const day = Date.parse(`${tbilisiDay(writtenAt)}T00:00:00Z`) / 86_400_000;
  return name(topic, day % PER_TOPIC);
}

export const smallPhoto = (photo: string) => `/news/small/${photo}.webp`;
export const largePhoto = (photo: string) => `/news/large/${photo}.webp`;

export type PhotoCredit = { author: string; page: string; licence: string; licence_url: string; changes: string };

/** The credits the licences of these photos ask for, each photo once: "cropped", or "cropped and retouched" where small
 *  marks were blurred or the colour was softened. */
export function creditsOf(names: Iterable<string>): PhotoCredit[] {
  const list = photos as Record<string, PhotoCredit & { credit_needed: boolean }>;
  const found = new Map<string, PhotoCredit>();
  for (const n of names) {
    const p = list[n];
    if (p?.credit_needed) found.set(p.page, { author: p.author, page: p.page, licence: p.licence, licence_url: p.licence_url, changes: p.changes });
  }
  return [...found.values()];
}
