import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { BookingComReview } from "@prisma/client";
import { Response } from "express";

const COLUMNS = [
  "Review Date", "Guest Name", "Reservation ID", "Country", "Language",
  "Overall Score", "Headline", "Positive Review", "Negative Review",
  "Clean", "Facilities", "Location", "Services", "Staff", "Value",
  "Reply", "Replied", "Hotel",
];

function rowFor(r: BookingComReview): (string | number)[] {
  return [
    r.createdTimestamp.toISOString().slice(0, 10),
    r.guestName,
    r.reservationId ?? "",
    r.countryCode ?? "",
    r.languageCode ?? "",
    r.overallScore,
    r.headline ?? "",
    r.positiveReview ?? "",
    r.negativeReview ?? "",
    r.cleanScore ?? "",
    r.facilitiesScore ?? "",
    r.locationScore ?? "",
    r.servicesScore ?? "",
    r.staffScore ?? "",
    r.valueScore ?? "",
    r.replyText ?? "",
    r.isReplied ? "Yes" : "No",
    r.hotelId,
  ];
}

export function exportCsv(reviews: BookingComReview[], res: Response, filename: string) {
  const safe = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
  const lines = [COLUMNS.join(","), ...reviews.map((r) => rowFor(r).map(safe).join(","))];

  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename=${filename}.csv`);
  res.send(lines.join("\n"));
}

export async function exportExcel(reviews: BookingComReview[], res: Response, filename: string) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Booking.com Reviews");

  sheet.columns = COLUMNS.map((header) => ({ header, key: header, width: 20 }));
  sheet.getRow(1).font = { bold: true };

  for (const r of reviews) {
    sheet.addRow(rowFor(r));
  }

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename=${filename}.xlsx`);
  await workbook.xlsx.write(res);
  res.end();
}

export function exportPdf(reviews: BookingComReview[], res: Response, filename: string) {
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename=${filename}.pdf`);

  const doc = new PDFDocument({ margin: 30, size: "A4", layout: "landscape" });
  doc.pipe(res);

  doc.fontSize(16).text("Booking.com Reviews Export", { align: "center" });
  doc.moveDown();

  doc.fontSize(9);
  for (const r of reviews) {
    doc
      .fillColor("black")
      .text(`${r.createdTimestamp.toISOString().slice(0, 10)}  |  ${r.guestName}  |  ${r.countryCode ?? "-"}  |  Score: ${r.overallScore}/10`, { continued: false });
    if (r.headline) doc.font("Helvetica-Bold").text(r.headline, { indent: 10 }).font("Helvetica");
    doc
      .fillColor("green")
      .text(r.positiveReview ? `+ ${r.positiveReview}` : "", { indent: 10 })
      .fillColor("red")
      .text(r.negativeReview ? `- ${r.negativeReview}` : "", { indent: 10 })
      .fillColor("black");
    if (r.replyText) doc.fillColor("blue").text(`Reply: ${r.replyText}`, { indent: 10 }).fillColor("black");
    doc.moveDown(0.5);
  }

  doc.end();
}
