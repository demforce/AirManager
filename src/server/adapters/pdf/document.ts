import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import { readPdfStationery } from '../../../lib/pdf-stationery.mjs';
import { AIRMANAGER_MARK } from '../../../lib/airmanager-mark';

/** Preformatted report cell. A width is a relative column weight. */
export type PdfColumn<T> = {
  header: string;
  value: (row: T) => string;
  color?: (row: T) => string | undefined;
  width?: number;
};

export type PdfTotal = { label: string; value: string };

export type PdfReportDocumentProps<T> = {
  branding: { name: string };
  title: string;
  subtitle?: string | null;
  columns: PdfColumn<T>[];
  /** Horizontal inset, in points, inside each table cell. */
  cellPadding?: number;
  rows: T[];
  totals?: PdfTotal[];
  generatedAtLabel: string;
  pageLabel: (pageNumber: number, totalPages: number) => string;
};

// Local assets traced into the five server-side PDF routes by next.config.ts.
const REGULAR = join(process.cwd(), 'src/server/adapters/pdf/fonts/LiberationSans-Regular.ttf');
const BOLD = join(process.cwd(), 'src/server/adapters/pdf/fonts/LiberationSans-Bold.ttf');

const COLOR = {
  text: '#111111', muted: '#787774', border: '#EAEAEA', headerBg: '#F7F6F3',
};
const PAGE_MARGIN = 36;
const CONTENT_BOTTOM_MARGIN = 76;
const CLUB_INK = '#193746';
const ROW_PADDING = 5;
const BORDER = 1;
// Preserve the compact line box of the original report for ordinary cells.
const LINE_BOX_ADJUSTMENT = 0.5;
const REACT_LINE_HEIGHT = 9.9;
const CONTINUATION_ROW_ADJUSTMENT = 0.5;

/**
 * Draws the report with embedded, subsetted Liberation Sans fonts. Rows are measured
 * before drawing; ordinary rows stay together and oversized fields can continue on a new page. The HTTP
 * contract remains a Buffer, so render errors are handled before the route
 * sends a response. `bufferPages` lets the footer include the final total.
 */
export async function renderReportPdf<T>(props: PdfReportDocumentProps<T>): Promise<Buffer> {
  const raw = process.env.AIRMANAGER_PDF_STATIONERY_JSON;
  const requireStationery = process.env.AIRMANAGER_COMPILED_PREVIEW_PROFILE === 'email-stage';
  const stationery = readPdfStationery(requireStationery ? raw ?? '' : raw, props.branding.name);
  const doc = new PDFDocument({ info: { Title: props.title, Author: stationery.name, Subject: props.branding.name }, font: REGULAR, autoFirstPage: false, size: 'A4', margins: { top: PAGE_MARGIN, bottom: CONTENT_BOTTOM_MARGIN, left: PAGE_MARGIN, right: PAGE_MARGIN }, bufferPages: true, compress: true });
  const chunks: Buffer[] = [];
  const complete = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const cellPadding = props.cellPadding ?? 4;
  const tableWidth = pageWidth - PAGE_MARGIN * 2;
  const contentBottom = pageHeight - CONTENT_BOTTOM_MARGIN;
  const weightSum = props.columns.reduce((sum, col) => sum + (col.width ?? 1), 0);
  const widths = props.columns.map((col) => tableWidth * (col.width ?? 1) / weightSum);
  let y = PAGE_MARGIN;
  let continuationPage = false;
  let rowsOnPage = 0;
  let bodyTop = y;

  const measure = (text: string, width: number, bold: boolean, size: number): number => {
    doc.font(bold ? BOLD : REGULAR).fontSize(size);
    return doc.heightOfString(text, { width: Math.max(1, width - cellPadding * 2), lineGap: 0 });
  };
  const rowHeight = (values: string[]): number => {
    const lineHeight = measure('M', tableWidth, false, 9);
    return Math.max(ROW_PADDING * 2 + BORDER, ...values.map((value, i) => {
      const measured = measure(value, widths[i], false, 9);
      const lines = Math.round(measured / lineHeight);
      // The old renderer hyphenates long words. In a multi-line cell this
      // can cost another line compared with pdfkit's character break.
      const available = Math.max(1, widths[i] - cellPadding * 2);
      const longWord = lines >= 4 && value.split(/\s+/).some((word) => doc.widthOfString(word) > available && /[A-Za-zÀ-ÿ]{5}/.test(word));
      const compactHeight = ROW_PADDING * 2 + BORDER + (lines + (longWord ? 1 : 0)) * REACT_LINE_HEIGHT;
      // A many-line Unicode cell can exhaust the compact layout's spare padding.
      // Keep the actual text above the rule, including on continuation pages.
      return Math.max(compactHeight, ROW_PADDING + measured + BORDER + CONTINUATION_ROW_ADJUSTMENT);
    }));
  };
  const drawCells = (values: string[], colors: (string | undefined)[], height: number, header: boolean) => {
    if (header) doc.rect(PAGE_MARGIN, y, tableWidth, height).fill(COLOR.headerBg);
    let x = PAGE_MARGIN;
    for (let i = 0; i < values.length; i++) {
      doc.font(header ? BOLD : REGULAR).fontSize(9).fillColor(colors[i] ?? COLOR.text);
      doc.text(values[i], x + cellPadding, y + ROW_PADDING, { width: Math.max(1, widths[i] - cellPadding * 2), lineGap: 0 });
      x += widths[i];
    }
    y += height;
    doc.moveTo(PAGE_MARGIN, y - BORDER / 2).lineTo(PAGE_MARGIN + tableWidth, y - BORDER / 2).lineWidth(BORDER).strokeColor(COLOR.border).stroke();
  };
  const drawTableHeader = () => {
    doc.moveTo(PAGE_MARGIN, y + BORDER / 2).lineTo(PAGE_MARGIN + tableWidth, y + BORDER / 2).lineWidth(BORDER).strokeColor(COLOR.border).stroke();
    const values = props.columns.map((col) => col.header);
    const height = Math.max(0, ...values.map((value, i) => measure(value, widths[i], true, 9))) + ROW_PADDING * 2 + BORDER - LINE_BOX_ADJUSTMENT;
    drawCells(values, values.map(() => undefined), height, true);
    bodyTop = y;
  };
  const drawHeading = (firstPage: boolean) => {
    const top = PAGE_MARGIN - 8;
    // Light-theme .brand-mark: 30 pt tile around an 18 pt SVG, centred.
    const nameX = PAGE_MARGIN + 40;
    doc.save().roundedRect(PAGE_MARGIN, top, 30, 30, 8).fill('#0e1217');
    doc.translate(PAGE_MARGIN + 6, top + 6).scale(18 / AIRMANAGER_MARK.size);
    doc.path(AIRMANAGER_MARK.chevron).fill('#f9fafc');
    doc.path(AIRMANAGER_MARK.underline).lineWidth(AIRMANAGER_MARK.strokeWidth)
      .lineCap(AIRMANAGER_MARK.lineCap).stroke('#f9fafc');
    doc.restore();
    const showAirfield = firstPage && props.branding.name !== stationery.name;
    doc.font(BOLD).fontSize(13).fillColor(CLUB_INK).text(stationery.name, nameX, top + (showAirfield ? 1 : 7),
      { width: pageWidth - PAGE_MARGIN - nameX });
    if (showAirfield) {
      doc.font(REGULAR).fontSize(9).fillColor('#50636b').text(props.branding.name, nameX, doc.y + 1,
        { width: pageWidth - PAGE_MARGIN - nameX });
    }
    y = Math.max(doc.y, top + 32) + 8;
    doc.moveTo(PAGE_MARGIN, y).lineTo(PAGE_MARGIN + tableWidth, y).lineWidth(1).strokeColor(CLUB_INK).stroke();
    doc.font(BOLD).fontSize(firstPage ? 19 : 14).fillColor(CLUB_INK).text(props.title, PAGE_MARGIN, y + 6, { width: tableWidth });
    y = doc.y + 6;
    if (firstPage && props.subtitle) {
      doc.font(REGULAR).fontSize(10).fillColor('#50636b').text(props.subtitle, PAGE_MARGIN, y, { width: tableWidth });
      y = doc.y + 8;
    }
  };
  const addPage = async () => {
    doc.addPage();
    continuationPage = true;
    rowsOnPage = 0;
    drawHeading(false);
    drawTableHeader();
    // pdfkit's drawing API is synchronous. Let other requests run per page.
    await new Promise<void>((resolve) => setImmediate(resolve));
  };

  const drawExpandedRow = async (values: string[], colors: (string | undefined)[]) => {
    const width = tableWidth - cellPadding * 2;
    const textOptions = { width, lineGap: 0 };
    const style = (color: string | undefined) => doc.font(REGULAR).fontSize(9).fillColor(color ?? COLOR.text);
    const textHeight = (text: string) => doc.heightOfString(text || ' ', textOptions);
    const nextFieldPage = async () => { await addPage(); y += ROW_PADDING; };
    y += ROW_PADDING;
    for (const [i, value] of values.entries()) {
      // Keep ordinary paragraphs together. A field can also contain enough explicit
      // line breaks to span several sheets, even below the input's character limit.
      for (const paragraph of `${props.columns[i].header}: ${value}`.split(/\r\n?|\n/)) {
        style(colors[i]);
        let remaining = paragraph;
        if (y + textHeight(remaining) + ROW_PADDING > contentBottom && y > bodyTop + ROW_PADDING) {
          await nextFieldPage();
          style(colors[i]);
        }
        while (y + textHeight(remaining) + ROW_PADDING > contentBottom) {
          // A single paragraph can exceed a whole page. Split on a grapheme boundary
          // so an accented name or a surrogate pair survives the page break.
          const characters = Array.from(new Intl.Segmenter().segment(remaining), part => part.segment);
          let low = 0;
          let high = characters.length;
          while (low < high) {
            const mid = Math.ceil((low + high) / 2);
            if (y + textHeight(characters.slice(0, mid).join('')) + ROW_PADDING <= contentBottom) low = mid;
            else high = mid - 1;
          }
          if (low) {
            const prefix = characters.slice(0, low).join('');
            doc.text(prefix, PAGE_MARGIN + cellPadding, y, textOptions);
            remaining = remaining.slice(prefix.length);
          }
          await nextFieldPage();
          style(colors[i]);
        }
        const height = textHeight(remaining);
        doc.text(remaining, PAGE_MARGIN + cellPadding, y, textOptions);
        y += height;
      }
      y += 2;
    }
    y += ROW_PADDING;
    doc.moveTo(PAGE_MARGIN, y).lineTo(PAGE_MARGIN + tableWidth, y).lineWidth(BORDER).strokeColor(COLOR.border).stroke();
  };

  doc.addPage();
  drawHeading(true);
  drawTableHeader();

  if (props.rows.length === 0) {
    doc.font(REGULAR).fontSize(9).fillColor(COLOR.muted);
    doc.text('—', PAGE_MARGIN, y + 12, { width: tableWidth, align: 'center' });
    y = doc.y + 12;
  }
  for (const row of props.rows) {
    const values = props.columns.map((col) => col.value(row));
    const colors = props.columns.map((col) => col.color?.(row));
    // The repeated heading consumes the spare space of the base renderer's
    // continuation pages. Half a point per row keeps their cell breaks.
    const height = rowHeight(values) - (continuationPage ? CONTINUATION_ROW_ADJUSTMENT : 0);
    // Move an ordinary row intact. When a row already needs the full-width layout
    // on an empty sheet, start its fields in the space left on this one.
    if (y + height > contentBottom && rowsOnPage > 0 && height <= contentBottom - bodyTop) await addPage();
    if (y + height > contentBottom) {
      await drawExpandedRow(values, colors);
      rowsOnPage++;
      continue;
    }
    drawCells(values, colors, height, false);
    rowsOnPage++;
  }

  if (props.totals?.length) {
    y += 10;
    doc.font(BOLD).fontSize(10);
    let x = PAGE_MARGIN;
    let lineHeight = 0;
    for (const total of props.totals) {
      const value = `${total.label}: ${total.value}`;
      const width = Math.min(tableWidth, doc.widthOfString(value) + 1);
      const height = doc.heightOfString(value, { width });
      if (x !== PAGE_MARGIN && x + width > PAGE_MARGIN + tableWidth) { x = PAGE_MARGIN; y += lineHeight + 6; lineHeight = 0; }
      if (y + height > contentBottom) { await addPage(); x = PAGE_MARGIN; }
      doc.fillColor(COLOR.text).text(value, x, y, { width });
      x += width + 20;
      lineHeight = Math.max(lineHeight, height);
    }
  }

  const pages = doc.bufferedPageRange().count;
  for (let index = 0; index < pages; index++) {
    doc.switchToPage(index);
    doc.page.margins.bottom = 0;
    const top = contentBottom + 9;
    doc.moveTo(PAGE_MARGIN, top).lineTo(PAGE_MARGIN + tableWidth, top).lineWidth(1).strokeColor(CLUB_INK).stroke();
    doc.font(BOLD).fontSize(8.5).fillColor(CLUB_INK).text(stationery.legalName, PAGE_MARGIN, top + 7, { lineBreak: false });
    doc.font(REGULAR).fontSize(8).fillColor('#405761');
    if (stationery.address) doc.text(stationery.address, PAGE_MARGIN, top + 20, { lineBreak: false });
    if (stationery.contact) doc.text(stationery.contact, PAGE_MARGIN, top + 32, { lineBreak: false });
    doc.text(`${props.generatedAtLabel} — ${props.pageLabel(index + 1, pages)}`, PAGE_MARGIN, top + 7,
      { width: tableWidth, align: 'right', lineBreak: false });
  }
  doc.end();
  return complete;
}
