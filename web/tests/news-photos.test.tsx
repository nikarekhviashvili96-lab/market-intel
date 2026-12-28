// D-739, points 1 to 3: which stored picture is a story's own, which photo of our library stands in for it, and
// the title without its publisher's name.
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import FeedCards, { type CardItem } from "@/app/components/FeedCards";
import StoryPicture from "@/app/components/StoryPicture";
import { loadPictureStories } from "@/lib/load-feed";
import { titleKey } from "@/lib/news-investing";
import { shownByAddress, shownTitle } from "@/lib/shown-title";
import { isOwnPicture, withOwnPictures } from "@/lib/story-picture";
import { PER_TOPIC, photoOfDay, photoTopic, withPhotos } from "@/lib/topic-photo";

afterEach(cleanup);
const LOGO = "https://static2.finnhub.io/sample/wire.png";
const story = (n: number, image_url: string | null, publisher = "Reuters") => ({ link: `https://example.test/${n}`, publisher, image_url });

describe("a story's own picture", () => {
  const own = (items: ReturnType<typeof story>[]) => withOwnPictures(items).map((it) => it.image_url !== null);

  it("an address on three different stories of one publisher is none of theirs; on two it may be", () => {
    expect(own([story(1, LOGO), story(2, LOGO), story(3, LOGO)])).toEqual([false, false, false]);
    expect(own([story(1, LOGO), story(2, LOGO)])).toEqual([true, true]);
  });
  it("one story read three times is one story, and other publishers' stories are counted for themselves", () => {
    expect(own([story(1, LOGO), story(1, LOGO), story(1, LOGO)])).toEqual([true, true, true]);
    expect(own([story(1, LOGO), story(2, LOGO), story(3, LOGO, "CNBC")])).toEqual([true, true, true]);
  });
  it("addresses that differ in their query alone are different photos", () => {
    const at = (n: number) => `https://s.yimg.com/image?id=${n}`;
    expect(own([story(1, at(1)), story(2, at(2)), story(3, at(3))])).toEqual([true, true, true]);
  });
  it("a file called logo is one on Finnhub's own host, and may be a photo on a publisher's", () => {
    expect(isOwnPicture("https://static2.finnhub.io/file/reuters_logo.png", 1)).toBe(false);
    expect(isOwnPicture("https://static.finnhub.io/logo/2026/photo.jpg", 1)).toBe(true);
    expect(isOwnPicture("https://image.cnbcfm.com/apple-logo-on-a-store.jpg", 1)).toBe(true);
  });
  it("no picture, or one on a host the site does not show, is none; the items given are not changed", () => {
    const items = [story(1, null), story(2, "https://pictures.example.test/a.jpg"), story(3, "http://s.yimg.com/a.jpg")];
    expect(own(items)).toEqual([false, false, false]);
    expect(items[1].image_url).not.toBeNull();
  });
  it("Today's extra read asks for three links of the same publisher and address at most, and counts different ones", async () => {
    const calls: unknown[][] = [];
    const chain: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [{ link: "a" }, { link: "b" }, { link: "b" }], error: null }).then(ok) };
    for (const m of ["from", "select", "eq", "limit"]) chain[m] = (...args: unknown[]) => (calls.push([m, ...args]), chain);
    expect(await loadPictureStories({ schema: () => chain } as never, "Reuters", LOGO)).toBe(2);
    expect(calls).toEqual([["from", "feed_items"], ["select", "link"], ["eq", "kind", "news"], ["eq", "publisher", "Reuters"], ["eq", "image_url", LOGO], ["limit", 3]]);
  });
});

describe("the topic photo of a list", () => {
  const LABELS = ["Deals & IPOs", "Company news", "Banks & funds", "Markets"] as const;
  /** Newest first; many of one topic, so that neighbours often want the same photo. */
  const items = Array.from({ length: 200 }, (_, i) => ({ link: `https://example.test/story/${i * 7}`, label: LABELS[(i * i * 3 + i) % 13 % 4], title: "x" }));
  const topicOf = (it: { label: (typeof LABELS)[number]; title: string }) => photoTopic(it.label, it.title);
  const all = withPhotos(items, topicOf);
  const equalNeighbours = (list: { photo: string }[]) => list.filter((it, i) => i > 0 && it.photo === list[i - 1].photo).length;

  it("two neighbours never have the same one: in the whole list, across a page's end, and in every filtered list", () => {
    expect(equalNeighbours(all)).toBe(0);
    for (let end = 10; end < 200; end += 10) expect(all[end - 1].photo).not.toBe(all[end].photo);
    for (const label of LABELS) {
      const filtered = all.filter((it) => it.label === label);
      expect(filtered.length).toBeGreaterThan(20);
      expect(equalNeighbours(filtered), label).toBe(0);
    }
  });
  it("is the story's own: the same again, and new stories change no older one", () => {
    expect(withPhotos(items, topicOf)).toEqual(all);
    expect(withPhotos(items.slice(25), topicOf).map((it) => it.photo)).toEqual(all.slice(25).map((it) => it.photo));
  });
  it("stays when the oldest stories leave the read: a country's page reads 60 and shows 8", () => {
    for (let end = 60; end < 120; end++) expect(withPhotos(items.slice(0, end), topicOf).slice(0, 8).map((it) => it.photo)).toEqual(all.slice(0, 8).map((it) => it.photo));
  });
  it("uses all six of a topic, and keeps the order and the items", () => {
    expect(new Set(all.filter((it) => it.photo.startsWith("companies-")).map((it) => it.photo)).size).toBe(PER_TOPIC);
    expect(all.map((it) => it.link)).toEqual(items.map((it) => it.link));
  });
  it("the photo topic follows the shown topic, and without one the title", () => {
    expect(photoTopic("Banks & funds", "x")).toBe("banking");
    expect(photoTopic("Banking", "x", true)).toBe("ge-banking");
    expect(photoTopic("Business", "x", true)).toBe("ge-economy");
    expect(photoTopic("", "Oil slips")).toBe("energy");
    expect(photoTopic("", "Local festival draws crowds")).toBe("general");
    expect(photoTopic("", "Local festival draws crowds", true)).toBe("ge-general");
  });
});

describe("the photo of Today's main story", () => {
  it("is never the one of the day before, over the ends of months and years and a leap day", () => {
    let before = "";
    for (let day = Date.parse("2026-12-20T05:00:00Z"); day < Date.parse("2028-03-10T00:00:00Z"); day += 86_400_000) {
      const photo = photoOfDay("markets", new Date(day).toISOString());
      expect(photo).toMatch(/^markets-[1-6]$/);
      expect(photo).not.toBe(before);
      before = photo;
    }
  });
  it("is the day's in Tbilisi: the same at every hour of it", () => {
    expect(photoOfDay("world", "2026-12-30T20:30:00Z")).toBe(photoOfDay("world", "2026-12-31T19:30:00Z")); // both 31 December there
    expect(photoOfDay("world", "2026-12-31T19:30:00Z")).not.toBe(photoOfDay("world", "2026-12-31T20:30:00Z"));
  });
});

describe("the cards", () => {
  const item = (over: Partial<CardItem>): CardItem => ({ link: "https://example.test/a", title: "A headline - Reuters", publisher: "Reuters", category: "", published_at: "2026-12-20T10:00:00Z", source_id: "finnhub", image_url: null, label: "", photo: "general-1", ...over });
  const draw = (over: Partial<CardItem>) => render(<FeedCards items={[item(over)]} now={new Date("2026-12-21T00:00:00Z")} label="Market news" />).container;
  const picture = (root: HTMLElement) => root.querySelector("li > [aria-hidden=true]")!;

  it("without a picture of its own: the photo, a file of the site, hidden from a screen reader, and no initials", () => {
    const root = draw({});
    const img = picture(root).querySelector("img")!;
    expect([img.getAttribute("src"), img.alt, img.getAttribute("loading")]).toEqual(["/news/small/general-1.webp", "", "lazy"]);
    expect(picture(root).textContent).toBe("");
    expect(root.querySelector("li a")!.textContent).toBe("A headline");
    expect(root.querySelector('[data-slot="badge"]')).toBeNull();
    expect(root.querySelector("li [data-logo]"), "the small mark beside the name stays").not.toBeNull();
  });
  it("its own picture, and the photo when that does not load", () => {
    const root = draw({ image_url: "https://image.cnbcfm.com/a.jpg", label: "Companies" });
    const img = picture(root).querySelector("img")!;
    expect(decodeURIComponent(img.src)).toContain("/_next/image?url=https://image.cnbcfm.com/a.jpg");
    fireEvent.error(img);
    expect(picture(root).querySelector("img")!.getAttribute("src")).toBe("/news/small/general-1.webp");
    expect(root.querySelector('[data-slot="badge"]')!.textContent).toBe("Companies");
  });
  it("Today's picture that does not load gives way to the photo, and its item's title goes with it", () => {
    const { container } = render(<StoryPicture src="https://image.cnbcfm.com/a.jpg" photo="/news/large/world-1.webp" credit="Photo: A">The title</StoryPicture>);
    expect(container.textContent).toBe("The title");
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")!.getAttribute("src")).toBe("/news/large/world-1.webp");
    expect(container.textContent).toBe("Photo: A");
  });
});

describe("a title as it is shown", () => {
  it.each([
    ["Oil slips - Reuters", "Reuters", "Oil slips"],
    ["Oil slips – Reuters", "Reuters", "Oil slips"],
    ["Oil slips — REUTERS ", "Reuters", "Oil slips"],
    ["Oil slips | The Wall Street Journal", "The Wall Street Journal", "Oil slips"],
    ["Alpha - Beta talks fail - Reuters", "Reuters", "Alpha - Beta talks fail"],
    ["Alpha in talks to sell a unit - Bloomberg", "Reuters", "Alpha in talks to sell a unit - Bloomberg"],
    ["Reuters", "Reuters", "Reuters"],
    ["— - Reuters", "Reuters", "— - Reuters"],
    ["Oil slips-Reuters", "Reuters", "Oil slips-Reuters"],
    ["Oil slips - ", "", "Oil slips - "],
  ])("%s by %s → %s", (title, publisher, shown) => expect(shownTitle(title, publisher)).toBe(shown));

  it("of the digest's headlines, which have no publisher: only a wire's, on its own site", () => {
    expect(shownByAddress("Oil slips - Reuters", "https://www.reuters.com/a")).toBe("Oil slips");
    expect(shownByAddress("Oil slips - Reuters", "https://notreuters.com/a")).toBe("Oil slips - Reuters");
    expect(shownByAddress("Alpha in talks - Bloomberg", "https://www.reuters.com/a")).toBe("Alpha in talks - Bloomberg");
    expect(shownByAddress("Oil slips - Reuters", "nothing")).toBe("Oil slips - Reuters");
  });
  it("the key two titles are compared by is what it was", () => expect(titleKey("Oil slips - Reuters", "Reuters")).toBe("oil slips"));
});
