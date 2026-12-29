import { MapLayout } from './tree';

// Saves the whole map as a picture, whatever part of it is on screen.

const PAD = 32;
const SCALE = 2;

const dataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** The site's font, to carry inside the picture: a drawn SVG can't use the page's fonts. */
const fontRules = async () => {
  const faces = [...document.styleSheets]
    .flatMap(sheet => { try { return [...sheet.cssRules]; } catch { return []; } })
    .filter((rule): rule is CSSFontFaceRule => rule instanceof CSSFontFaceRule && rule.style.getPropertyValue('font-family').includes('Gabarito'));
  const rules = await Promise.all(faces.map(async face => {
    const url = /url\("?([^")]+)"?\)/.exec(face.style.getPropertyValue('src'))?.[1];
    if (!url) return '';
    const file = await fetch(new URL(url, face.parentStyleSheet?.href ?? location.href)).then(r => r.blob());
    return `@font-face{font-family:"Gabarito Variable";font-weight:400 900;src:url(${await dataUrl(file)});unicode-range:${face.style.getPropertyValue('unicode-range') || 'U+0-10FFFF'}}`;
  }));
  return rules.join('');
};

export const downloadMap = async (svg: SVGSVGElement, shape: MapLayout, background: string, name: string) => {
  const make = (tag: string, attrs: Record<string, string | number>) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, String(value)));
    return el;
  };
  const width = shape.width + PAD * 2, height = shape.height + PAD * 2;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  Object.entries({ width: width * SCALE, height: height * SCALE, viewBox: `${-PAD} ${-PAD} ${width} ${height}` }).forEach(([key, value]) => clone.setAttribute(key, String(value)));
  clone.querySelector('[data-viewport]')?.setAttribute('transform', '');
  const style = make('style', {});
  style.textContent = await fontRules().catch(() => ''); // without it, the picture uses the device's font
  clone.prepend(style, make('rect', { x: -PAD, y: -PAD, width, height, fill: background }));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = reject; img.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = width * SCALE;
    canvas.height = height * SCALE;
    canvas.getContext('2d')?.drawImage(img, 0, 0);
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Subject'} mind map.png`;
    link.click();
  } finally {
    URL.revokeObjectURL(url);
  }
};
