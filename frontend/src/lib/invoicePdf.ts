import { jsPDF } from 'jspdf';
import { formatDateDisplay, formatQty } from './format';
import { groupItemsByMeal } from './functionMeals';
import type { FunctionOrder } from './types';

function formatPdfMoney(value: string | number | undefined | null): string {
  const num = Number(value ?? 0);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
  return `Rs. ${formatted}`;
}

export function generateFunctionInvoicePdf(
  order: FunctionOrder,
  restaurantName = 'Sri Murugabhavan',
): { blob: Blob; fileName: string } {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > 278) {
      doc.addPage();
      y = 16;
    }
  };

  // Top Branded Header Banner
  doc.setFillColor(166, 79, 60);
  doc.rect(0, 0, pageWidth, 32, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(restaurantName, margin, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(250, 236, 224);
  doc.text('FUNCTION & CATERING INVOICE', margin, 21);

  const invoiceNo = `INV-${order.id.slice(0, 8).toUpperCase()}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text(invoiceNo, pageWidth - margin, 13, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(250, 236, 224);
  doc.text(`Date: ${formatDateDisplay(new Date().toISOString().slice(0, 10))}`, pageWidth - margin, 19, {
    align: 'right',
  });
  doc.text(`Status: ${order.status}`, pageWidth - margin, 25, { align: 'right' });

  y = 40;

  // Bill To & Event Details Box
  const eventLabel = order.eventType === 'OTHER' ? (order.customEventType || 'OTHER') : order.eventType;
  const locationLines = doc.splitTextToSize(order.eventLocation || '—', contentWidth * 0.44) as string[];
  const boxHeight = Math.max(30, 22 + locationLines.length * 4.5);

  doc.setFillColor(250, 247, 242);
  doc.setDrawColor(228, 219, 208);
  doc.roundedRect(margin, y, contentWidth, boxHeight, 2.5, 2.5, 'FD');

  // Left: Bill To
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(125, 107, 94);
  doc.text('BILL TO', margin + 4, y + 6.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(45, 34, 28);
  doc.text(order.customerName, margin + 4, y + 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(92, 77, 67);
  doc.text(`Phone: ${order.customerPhone}`, margin + 4, y + 19);

  // Right: Event Details
  const rightColX = margin + contentWidth * 0.52;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(125, 107, 94);
  doc.text('EVENT DETAILS', rightColX, y + 6.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(45, 34, 28);
  doc.text(`${eventLabel}  |  ${formatDateDisplay(order.eventDate)}`, rightColX, y + 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(92, 77, 67);
  doc.text(`Members: ${order.guestCount}`, rightColX, y + 18.5);
  doc.text(locationLines, rightColX, y + 23.5);

  y += boxHeight + 8;

  // Menu Items Section
  const mealGroups = groupItemsByMeal(order.items ?? []);
  if (mealGroups.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(45, 34, 28);
    doc.text(`MENU ITEMS (${order.items?.length ?? 0})`, margin, y);
    y += 3.5;

    // Table Header
    doc.setFillColor(242, 234, 224);
    doc.rect(margin, y, contentWidth, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(92, 77, 67);
    doc.text('#', margin + 3, y + 5.2);
    doc.text('SESSION', margin + 12, y + 5.2);
    doc.text('ITEM', margin + 46, y + 5.2);
    doc.text('QTY', pageWidth - margin - 3, y + 5.2, { align: 'right' });
    y += 7.5;

    let idx = 0;
    for (const group of mealGroups) {
      for (const item of group.items) {
        idx += 1;
        const itemLines = doc.splitTextToSize(item.displayName, contentWidth - 82) as string[];
        const rowH = Math.max(7, itemLines.length * 4.5 + 2.5);
        ensureSpace(rowH + 2);

        if (idx % 2 === 0) {
          doc.setFillColor(252, 250, 247);
          doc.rect(margin, y, contentWidth, rowH, 'F');
        }
        doc.setDrawColor(236, 229, 220);
        doc.line(margin, y + rowH, pageWidth - margin, y + rowH);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(125, 107, 94);
        doc.text(String(idx), margin + 3, y + 4.8);
        doc.text(group.label.split(' ')[0], margin + 12, y + 4.8);

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(45, 34, 28);
        doc.text(itemLines, margin + 46, y + 4.8);

        doc.setFont('helvetica', 'normal');
        doc.text(`${formatQty(item.quantity)} ${item.unitLabel}`, pageWidth - margin - 3, y + 4.8, {
          align: 'right',
        });

        y += rowH;
      }
    }
    y += 8;
  }

  // Payments History (if any)
  const payments = order.payments ?? [];
  if (payments.length > 0) {
    ensureSpace(24);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(45, 34, 28);
    doc.text(`PAYMENT HISTORY (${payments.length})`, margin, y);
    y += 3.5;

    doc.setFillColor(242, 234, 224);
    doc.rect(margin, y, contentWidth, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(92, 77, 67);
    doc.text('DATE', margin + 3, y + 4.8);
    doc.text('TYPE', margin + 42, y + 4.8);
    doc.text('METHOD', margin + 84, y + 4.8);
    doc.text('AMOUNT', pageWidth - margin - 3, y + 4.8, { align: 'right' });
    y += 7;

    for (const p of payments) {
      ensureSpace(7);
      doc.setDrawColor(236, 229, 220);
      doc.line(margin, y + 6.5, pageWidth - margin, y + 6.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(45, 34, 28);
      doc.text(formatDateDisplay(p.paymentDate), margin + 3, y + 4.5);
      doc.text(p.paymentType, margin + 42, y + 4.5);
      doc.text(p.paymentMethod, margin + 84, y + 4.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(63, 118, 88);
      doc.text(formatPdfMoney(p.amount), pageWidth - margin - 3, y + 4.5, { align: 'right' });
      y += 6.5;
    }
    y += 8;
  }

  // Financial Summary Box (Right-aligned)
  ensureSpace(34);
  const summaryW = 86;
  const summaryX = pageWidth - margin - summaryW;

  doc.setFillColor(250, 247, 242);
  doc.setDrawColor(228, 219, 208);
  doc.roundedRect(summaryX, y, summaryW, 29, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(92, 77, 67);
  doc.text('Agreed Total', summaryX + 4, y + 7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(45, 34, 28);
  doc.text(formatPdfMoney(order.agreedTotal), summaryX + summaryW - 4, y + 7, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(92, 77, 67);
  doc.text('Paid / Advance', summaryX + 4, y + 14);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(63, 118, 88);
  doc.text(formatPdfMoney(order.totalPaid), summaryX + summaryW - 4, y + 14, { align: 'right' });

  doc.setDrawColor(220, 210, 198);
  doc.line(summaryX + 4, y + 18, summaryX + summaryW - 4, y + 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(45, 34, 28);
  doc.text('Balance Due', summaryX + 4, y + 24.5);
  const bal = Number(order.outstandingBalance ?? 0);
  if (bal <= 0) {
    doc.setTextColor(63, 118, 88);
  } else {
    doc.setTextColor(166, 79, 60);
  }
  doc.text(formatPdfMoney(order.outstandingBalance), summaryX + summaryW - 4, y + 24.5, {
    align: 'right',
  });

  // Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(125, 107, 94);
  doc.text(`Thank you for choosing ${restaurantName}!`, pageWidth / 2, 286, { align: 'center' });

  const safeCustomer = order.customerName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const safeDate = order.eventDate.slice(0, 10);
  const fileName = `Invoice_${safeCustomer || 'Function'}_${safeDate}.pdf`;
  const blob = doc.output('blob');
  return { blob, fileName };
}
