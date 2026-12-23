import type { Response } from 'express';

export type Report = { title: string; subtitle: string; columns: string[]; rows: (string | number)[][] };

/** Stops spreadsheet apps from running cell text such as =HYPERLINK(...) as a formula. */
const safeCell = (v: string | number) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

export async function sendReport(res: Response, format: 'csv' | 'xlsx' | 'pdf', name: string, report: Report) {
  res.setHeader('Content-Disposition', `attachment; filename="${name}.${format}"`);

  if (format === 'csv') {
    const line = (cells: (string | number)[]) => cells.map((c) => `"${String(safeCell(c)).replaceAll('"', '""')}"`).join(',');
    res.type('text/csv; charset=utf-8');
    res.send('﻿' + [report.columns, ...report.rows].map(line).join('\r\n'));
    return;
  }

  if (format === 'xlsx') {
    // Loaded on demand: exceljs/pdfkit are heavy and must not slow down server
    // cold start (or every test run that imports the app) when nobody exports.
    const { default: ExcelJS } = await import('exceljs');
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet(report.title.slice(0, 31));
    sheet.addRow(report.columns);
    report.rows.forEach((r) => sheet.addRow(r.map(safeCell)));
    const header = sheet.getRow(1);
    header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1F3A' } };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.columns.forEach((c, i) => {
      c.width = Math.min(45, Math.max(report.columns[i].length, ...report.rows.map((r) => String(r[i]).length)) + 3);
    });
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    await book.xlsx.write(res);
    res.end();
    return;
  }

  // PDF: landscape table with a repeated header row.
  // Note: the built-in PDF fonts cover Latin text only (see README).
  const { default: PDFDocument } = await import('pdfkit');
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
  res.type('application/pdf');
  doc.pipe(res);
  const width = doc.page.width - 72;
  const weights = report.columns.map((c, i) =>
    Math.min(30, Math.max(c.length, ...report.rows.map((r) => String(r[i]).length), 6)),
  );
  const total = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((w) => (w / total) * width);

  doc.font('Helvetica-Bold').fontSize(16).fillColor('#0B1F3A').text(`Workforce360: ${report.title}`);
  doc.font('Helvetica').fontSize(9).fillColor('#475569').text(report.subtitle);
  let y = doc.y + 10;

  const drawRow = (cells: (string | number)[], header = false, shade = false) => {
    doc.font(header ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
    const height = Math.max(...cells.map((c, i) => doc.heightOfString(String(c), { width: widths[i] - 8 }))) + 8;
    if (header || shade) doc.rect(36, y, width, height).fill(header ? '#0B1F3A' : '#F1F5F9');
    doc.fillColor(header ? '#FFFFFF' : '#0F172A');
    let x = 36;
    cells.forEach((c, i) => {
      doc.text(String(c), x + 4, y + 4, { width: widths[i] - 8 });
      x += widths[i];
    });
    y += height;
  };

  drawRow(report.columns, true);
  report.rows.forEach((row, i) => {
    if (y > doc.page.height - 70) {
      doc.addPage();
      y = 36;
      drawRow(report.columns, true);
    }
    drawRow(row, false, i % 2 === 1);
  });
  if (!report.rows.length) doc.fillColor('#475569').text('No records for this period.', 36, y + 10);
  doc.end();
}
