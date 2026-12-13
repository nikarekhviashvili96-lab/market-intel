// Stand-in for next/font/google under Vitest (vitest.config.mts): every font returns empty class names.
type Font = { className: string; variable: string; style: { fontFamily: string } };
const font = (): Font => ({ className: "", variable: "", style: { fontFamily: "" } });

export const Schibsted_Grotesk = font;
export const Newsreader = font;
export const Red_Hat_Mono = font;
export const Noto_Sans_Georgian = font;
export const Noto_Serif_Georgian = font;
