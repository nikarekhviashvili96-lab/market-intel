// Stand-in for next/font/google under Vitest (vitest.config.mts): every font returns empty class names.
type Font = { className: string; variable: string; style: { fontFamily: string } };
const font = (): Font => ({ className: "", variable: "", style: { fontFamily: "" } });

export const IBM_Plex_Sans = font;
export const Source_Serif_4 = font;
