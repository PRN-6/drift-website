export interface ArchitecturalGlyph {
  ha: number;
  o: string;
}

export interface ArchitecturalFontData {
  familyName: string;
  resolution: number;
  boundingBox: {
    xMin: number;
    yMin: number;
    xMax: number;
    yMax: number;
  };
  ascender: number;
  descender: number;
  underlineThickness: number;
  glyphs: Record<string, ArchitecturalGlyph>;
}

declare const boldFontData: ArchitecturalFontData;
export default boldFontData;
