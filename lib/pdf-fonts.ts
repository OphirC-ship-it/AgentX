export type PdfFontBytes = {
  regular: Uint8Array;
  semibold: Uint8Array;
  bold: Uint8Array;
  mono: Uint8Array;
  hebrew: Uint8Array;
};

const FONT_PATHS = {
  regular: "/fonts/Inter-Regular.ttf",
  semibold: "/fonts/Inter-SemiBold.ttf",
  bold: "/fonts/Inter-Bold.ttf",
  mono: "/fonts/JetBrainsMono-Regular.ttf",
  hebrew: "/fonts/NotoSansHebrew-Regular.ttf",
} as const;

export async function loadPdfFonts(): Promise<PdfFontBytes> {
  const entries = await Promise.all(
    Object.entries(FONT_PATHS).map(async ([key, path]) => {
      const response = await fetch(path);
      if (!response.ok) throw new Error(`Could not load PDF font ${path}.`);
      return [key, new Uint8Array(await response.arrayBuffer())] as const;
    }),
  );
  return Object.fromEntries(entries) as PdfFontBytes;
}
