import PDFDocument from "pdfkit";

export interface PdfSection {
  title: string;
  headers: string[];
  rows: (string | number)[][];
  /** Optional summary line rendered after the table. */
  summary?: string;
}

/**
 * Builds a branded PDF report (earnings / metrics export).
 * Returns the raw PDF bytes.
 */
export function buildPdfReport(opts: {
  title: string;
  subtitle?: string;
  generatedAt: string;
  sections: PdfSection[];
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c as Buffer));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // ── Header ──
    doc
      .fillColor("#0F172A")
      .fontSize(20)
      .font("Helvetica-Bold")
      .text(opts.title, { continued: false });
    if (opts.subtitle) {
      doc.moveDown(0.3).fontSize(11).font("Helvetica").fillColor("#64748B").text(opts.subtitle);
    }
    doc
      .moveDown(0.3)
      .fontSize(9)
      .fillColor("#94A3B8")
      .text(`Generated ${opts.generatedAt} · Creator Monetization Dashboard`);
    doc.moveDown(0.6);

    for (const section of opts.sections) {
      doc.moveDown(0.6);
      doc.fontSize(13).font("Helvetica-Bold").fillColor("#0F172A").text(section.title);
      doc.moveDown(0.3);

      const colWidth = Math.min(140, (doc.page.width - 96) / Math.max(section.headers.length, 1));
      const startX = 48;
      let y = doc.y;

      // Header row
      doc.font("Helvetica-Bold").fontSize(9).fillColor("#FFFFFF");
      section.headers.forEach((header, i) => {
        doc.rect(startX + i * colWidth, y, colWidth, 18).fill(i % 2 === 0 ? "#334155" : "#475569");
        doc.fillColor("#FFFFFF").text(header, startX + i * colWidth + 4, y + 5, { width: colWidth - 8 });
      });
      y += 18;

      // Data rows
      section.rows.forEach((row, rowIdx) => {
        if (y > doc.page.height - 80) {
          doc.addPage();
          y = 48;
        }
        doc.font("Helvetica").fontSize(9);
        row.slice(0, section.headers.length).forEach((cell, i) => {
          doc.fillColor(rowIdx % 2 === 0 ? "#F1F5F9" : "#FFFFFF").rect(startX + i * colWidth, y, colWidth, 16).fill();
          doc.fillColor("#0F172A").text(String(cell), startX + i * colWidth + 4, y + 4, { width: colWidth - 8 });
        });
        y += 16;
      });

      doc.y = y + 4;
      if (section.summary) {
        doc.moveDown(0.4).font("Helvetica-Bold").fontSize(10).fillColor("#0F172A").text(section.summary);
      }
    }

    // ── Footer with page numbers ──
    const pages = doc.bufferedPageRange();
    for (let i = pages.start; i < pages.start + pages.count; i++) {
      doc.switchToPage(i);
      doc
        .font("Helvetica")
        .fontSize(8)
        .fillColor("#94A3B8")
        .text(
          `Page ${i - pages.start + 1} of ${pages.count}`,
          48,
          doc.page.height - 40,
          { align: "right", width: doc.page.width - 96 }
        );
    }

    doc.end();
  });
}
