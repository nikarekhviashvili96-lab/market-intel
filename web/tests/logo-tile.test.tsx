// The one logo tile (web/app/components/Logo.tsx; D-764): the letters go when a picture is shown and stand when none is, and an almost empty
// picture is passed over. The browser's canvas is played: jsdom draws nothing.
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TickerLogo } from "@/app/components/Logo";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const NAVY = [0, 40, 110, 255];
const WHITE = [255, 255, 255, 255];
/** Every picture that loads is a square of this ink on nothing; null: it is empty. */
function pictures(ink: number[] | null) {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: () => {},
    getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (ink && (i >> 2) % w > 4 && (i >> 2) % w < w - 4 ? ink[i % 4] : 0)) }),
  } as unknown as null);
}
/** next/image tells of a load one tick later. */
const load = async (img: HTMLImageElement) => {
  for (const side of ["naturalWidth", "naturalHeight"]) Object.defineProperty(img, side, { value: 128, configurable: true });
  await act(async () => void fireEvent.load(img));
};
const shown = (ui: React.ReactElement) => {
  const tile = render(ui).container.querySelector<HTMLElement>("[data-logo]")!;
  return { tile, letters: tile.querySelector("span")!, img: () => tile.querySelector("img") };
};
const MSFT = <TickerLogo ticker="MSFT" name="Microsoft" profile={{ website: "microsoft.com" }} />;

describe("the logo tile", () => {
  it("the letters stand until the picture is there, then they are gone", async () => {
    pictures(NAVY);
    const { tile, letters, img } = shown(MSFT);
    expect([tile.dataset.logo, letters.textContent, letters.className.includes("opacity-0")]).toEqual(["initials", "MI", false]);
    await load(img()!);
    expect([tile.dataset.logo, tile.dataset.logoTile, letters.className.includes("opacity-0"), img()!.className.includes("opacity-100")]).toEqual(["picture", "light", true, true]);
  });
  it("a white mark gets the dark tile", async () => {
    pictures(WHITE);
    const { tile, img } = shown(MSFT);
    await load(img()!);
    expect([tile.dataset.logoTile, tile.className.includes("--logo-dark")]).toEqual(["dark", true]);
  });
  it("an empty picture counts as failed: the next source, and after the last one the letters", async () => {
    pictures(null);
    const { tile, letters, img } = shown(MSFT);
    expect(decodeURIComponent(img()!.src)).toContain("logos.hunter.io/microsoft.com");
    await load(img()!);
    expect(decodeURIComponent(img()!.src)).toContain("image-stock/MSFT.png");
    await load(img()!);
    expect([img(), tile.dataset.logo, letters.className.includes("opacity-0")]).toEqual([null, "initials", false]);
  });
  it("a picture that fails: the letters", () => {
    const { tile, img } = shown(<TickerLogo ticker="ZZTOOL" name="Invented Tools" />);
    fireEvent.error(img()!);
    expect([img(), tile.dataset.logo, tile.textContent]).toEqual([null, "initials", "IT"]);
  });
  it("a browser that gives no pixels still shows the picture", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const { tile, img } = shown(MSFT);
    await load(img()!);
    expect([tile.dataset.logo, tile.dataset.logoTile]).toEqual(["picture", "light"]);
  });
  it("one address for every size, through the site's own image route", () => {
    const at = (size: number) => shown(<TickerLogo ticker="AAPL" size={size} />).img()!.src.replace(location.origin, "");
    expect(at(20)).toBe("/_next/image?url=https%3A%2F%2Ffinancialmodelingprep.com%2Fimage-stock%2FAAPL.png&w=256&q=75");
    expect(at(52)).toBe(at(20));
  });
});
