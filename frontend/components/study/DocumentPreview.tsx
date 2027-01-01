import React, { useEffect, useRef, useState } from 'react';
import { Spinner } from '../UIComponents';
import 'pdfjs-dist/legacy/web/pdf_viewer.css';

// The uploaded file as it really looks: PDF pages, Word pages, slides, a picture or a recording. Each viewer
// is a library of its own, so this file is loaded only when a note is opened.

export type PreviewKind = 'pdf' | 'word' | 'slides' | 'picture' | 'audio';

interface ViewerProps {
  file: Blob;
  /** 1 fits the width. */
  zoom: number;
  /** The page to open at, for a source an answer came from. */
  page?: number;
  onReady: () => void;
  onFail: (error: unknown) => void;
}

const SCROLL = 'absolute inset-0 overflow-auto overscroll-contain';

/** PDF.js looks up fonts and decoders here; vite.config.ts serves them from the package. */
const PDF_FILES = `${import.meta.env.BASE_URL}pdfjs/`;

const loadPdfjs = async () => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const worker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  // The viewer part reads the library from here instead of importing it.
  Object.assign(globalThis, { pdfjsLib: pdfjs });
  return { pdfjs, parts: await import('pdfjs-dist/legacy/web/pdf_viewer.mjs') };
};

const PdfView: React.FC<ViewerProps> = ({ file, zoom, page, onReady, onFail }) => {
  const container = useRef<HTMLDivElement>(null);
  const fit = useRef<((zoom: number) => void) | null>(null);
  const wanted = useRef(zoom);
  wanted.current = zoom;
  useEffect(() => { fit.current?.(zoom); }, [zoom]);

  useEffect(() => {
    const box = container.current!;
    const stop = new AbortController();
    let close: (() => void) | undefined;
    (async () => {
      const [{ pdfjs, parts }, data] = await Promise.all([loadPdfjs(), file.arrayBuffer()]);
      if (stop.signal.aborted) return;
      const task = pdfjs.getDocument({
        data, cMapUrl: `${PDF_FILES}cmaps/`, cMapPacked: true, standardFontDataUrl: `${PDF_FILES}standard_fonts/`, wasmUrl: `${PDF_FILES}wasm/`, iccUrl: `${PDF_FILES}iccs/`,
      });
      close = () => { void task.destroy(); };
      const pdf = await task.promise;
      if (stop.signal.aborted) return;
      const eventBus = new parts.EventBus();
      const linkService = new parts.PDFLinkService({ eventBus, externalLinkTarget: parts.LinkTarget.BLANK });
      const viewer = new parts.PDFViewer({ container: box, eventBus, linkService, removePageBorders: true, abortSignal: stop.signal } as ConstructorParameters<typeof parts.PDFViewer>[0]);
      linkService.setViewer(viewer);
      const setFit = (times: number) => {
        if (!box.clientWidth) return;
        viewer.currentScaleValue = 'page-width';
        if (times !== 1) viewer.currentScale = viewer.currentScale * times;
      };
      eventBus.on('pagesinit', () => {
        fit.current = setFit;
        setFit(wanted.current);
        if (page && page > 1 && page <= pdf.numPages) viewer.currentPageNumber = page;
        onReady();
      });
      viewer.setDocument(pdf);
      linkService.setDocument(pdf, null);
      let width = box.clientWidth;
      const resized = new ResizeObserver(() => { if (box.clientWidth !== width) { width = box.clientWidth; fit.current?.(wanted.current); } });
      resized.observe(box);
      close = () => { resized.disconnect(); fit.current = null; viewer.cleanup(); void task.destroy(); };
    })().catch(error => { if (!stop.signal.aborted) onFail(error); });
    return () => { stop.abort(); close?.(); };
  }, [file]); // eslint-disable-line react-hooks/exhaustive-deps -- one viewer per file

  return <div ref={container} className={SCROLL}><div className="pdfViewer" /></div>;
};

/** An empty corner of the page that the app's own styles don't reach, so a document keeps its look. */
const sealed = (host: HTMLElement) => {
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  root.replaceChildren();
  const body = document.createElement('div');
  body.style.cssText = 'color:#000;color-scheme:light;line-height:normal;letter-spacing:normal';
  root.append(body);
  return { root, body };
};

/** Links in someone's document open in a new tab, and only ordinary web and mail addresses. */
const guardLinks = (root: ShadowRoot, signal: AbortSignal) => root.addEventListener('click', event => {
  const link = (event.target as Element).closest?.('a');
  const href = link?.getAttribute('href');
  if (!href) return;
  event.preventDefault();
  if (href.startsWith('#')) root.getElementById(decodeURIComponent(href.slice(1)))?.scrollIntoView({ block: 'start' });
  else if (/^(https?:|mailto:)/i.test(href)) window.open(href, '_blank', 'noopener,noreferrer');
}, { capture: true, signal });

const WordView: React.FC<ViewerProps> = ({ file, zoom, page, onReady, onFail }) => {
  const scroller = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const fit = useRef<(() => void) | null>(null);
  const wanted = useRef(zoom);
  wanted.current = zoom;
  useEffect(() => { fit.current?.(); }, [zoom]);

  useEffect(() => {
    const stop = new AbortController();
    const box = scroller.current!;
    const { root, body } = sealed(host.current!);
    guardLinks(root, stop.signal);
    const resized = new ResizeObserver(() => fit.current?.());
    (async () => {
      const { renderAsync } = await import('docx-preview');
      const styles = document.createElement('div');
      // Embedded web pages (altChunks) could run their own scripts, so they stay out.
      await renderAsync(file, body, styles, { inWrapper: false, ignoreLastRenderedPageBreak: false, renderAltChunks: false, useBase64URL: true });
      if (stop.signal.aborted) return;
      const frame = document.createElement('style');
      frame.textContent = 'section.docx{background:#fff;margin:0 auto 12px;box-sizing:border-box}';
      root.prepend(styles, frame);
      // A page break the writer typed is followed by Word's own record of it, and the library turns
      // the pair into an extra blank page, which would also put every later page number out by one.
      const all = [...body.querySelectorAll<HTMLElement>('section.docx')];
      const blank = (p: HTMLElement) => [...p.querySelectorAll('article')].every(a => !a.textContent?.trim() && !a.querySelector('img, svg, canvas, table'));
      const pages = all.every(blank) ? all : all.filter(p => !blank(p) || p.remove());
      if (!pages.length) throw new Error('No pages');
      const natural = Math.max(...pages.map(p => p.offsetWidth));
      fit.current = () => { body.style.setProperty('zoom', String(Math.min(1.4, box.clientWidth / natural) * wanted.current)); };
      fit.current();
      resized.observe(box);
      const target = page && page > 1 ? pages[page - 1] : undefined;
      if (target) box.scrollTop += target.getBoundingClientRect().top - box.getBoundingClientRect().top;
      onReady();
    })().catch(error => { if (!stop.signal.aborted) onFail(error); });
    return () => { stop.abort(); resized.disconnect(); fit.current = null; };
  }, [file]); // eslint-disable-line react-hooks/exhaustive-deps -- one viewer per file

  return <div ref={scroller} className={SCROLL}><div ref={host} /></div>;
};

const SlidesView: React.FC<ViewerProps> = ({ file, zoom, page, onReady, onFail }) => {
  const scroller = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<{ setZoom: (percent: number) => Promise<void> } | null>(null);
  useEffect(() => { void viewer.current?.setZoom(zoom * 100); }, [zoom]);

  useEffect(() => {
    const stop = new AbortController();
    const { root, body } = sealed(host.current!);
    guardLinks(root, stop.signal);
    let close: (() => void) | undefined;
    (async () => {
      const { PptxViewer, RECOMMENDED_ZIP_LIMITS } = await import('@aiden0z/pptx-renderer');
      if (stop.signal.aborted) return;
      const deck = await PptxViewer.open(file, body, {
        zipLimits: RECOMMENDED_ZIP_LIMITS, externalMedia: 'block', pdfjs: false, lazyMedia: true, lazySlides: true, scrollContainer: scroller.current!,
        zoomPercent: zoom * 100, listOptions: { windowed: true, initialSlides: 4, batchSize: 4, showSlideLabels: false }, signal: stop.signal,
      });
      if (stop.signal.aborted) { deck.destroy(); return; }
      close = () => deck.destroy();
      viewer.current = deck;
      if (page && page > 1 && page <= deck.slideCount) await deck.goToSlide(page - 1, { block: 'start', behavior: 'auto' });
      onReady();
    })().catch(error => { if (!stop.signal.aborted) onFail(error); });
    return () => { stop.abort(); viewer.current = null; close?.(); };
  }, [file]); // eslint-disable-line react-hooks/exhaustive-deps -- one viewer per file

  return <div ref={scroller} className={SCROLL}><div ref={host} /></div>;
};

const PictureView: React.FC<ViewerProps> = ({ file, zoom, onReady, onFail }) => {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return <div className={SCROLL}>{url && <img src={url} alt="The picture you added" className="mx-auto max-w-none" style={{ width: `${zoom * 100}%` }} onLoad={onReady} onError={onFail} />}</div>;
};

const VIEWS = { pdf: PdfView, word: WordView, slides: SlidesView, picture: PictureView };

export const DocumentPreview: React.FC<{ file: Blob; kind: Exclude<PreviewKind, 'audio'>; zoom: number; page?: number; onFail: () => void }> = ({ file, kind, zoom, page, onFail }) => {
  const [ready, setReady] = useState(false);
  const View = VIEWS[kind];
  return (
    <div className="relative h-full w-full overflow-hidden rounded-card bg-field">
      <View file={file} zoom={zoom} page={page} onReady={() => setReady(true)} onFail={error => { console.error('Preview failed:', error); onFail(); }} />
      {!ready && <p role="status" className="absolute inset-0 flex items-center justify-center gap-2.5 bg-field text-muted"><Spinner />Opening the file</p>}
    </div>
  );
};

export default DocumentPreview;
