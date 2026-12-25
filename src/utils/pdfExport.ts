import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CATEGORY_MAP, FREQUENCY_META, isExpenseAutoPay } from '../data/catalog';
import { Expense, PersonEntry } from '../types/expense';
import {
  calculatePeriodSummary,
  findLinkedCardForExpense,
  formatDateIT,
  formatEUR,
  getCardStatementBreakdown,
  getEffectiveNextDueDate,
  getEffectiveOccurrenceAmount,
  getEffectivePayer,
  getSortedCustomDates,
  isCreditCardExpense,
  toAnnualEquivalent,
  toMonthlyEquivalent,
} from './calculations';

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch('/pwa-192x192.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function resolvePayerLabel(exp: Expense, people: PersonEntry[]): string {
  const payerId = getEffectivePayer(exp, people);
  if (payerId === 'shared') return 'In comune';
  return people.find((p) => p.id === payerId)?.name || people[0]?.name || '—';
}

export async function exportExpensesPDF(
  expenses: Expense[],
  filterLabel: string,
  people: PersonEntry[] = [],
  allExpenses?: Expense[]
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const now = new Date();
  const dateStr = now.toLocaleDateString('it-IT', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const pool = allExpenses && allExpenses.length > 0 ? allExpenses : expenses;
  const active = expenses.filter((e) => e.active);
  const monthlySummary = calculatePeriodSummary(active, 'month', now.getFullYear(), now.getMonth(), pool);
  const annualSummary = calculatePeriodSummary(active, 'year', now.getFullYear(), now.getMonth(), pool);

  const poolCards = pool.filter((e) => isCreditCardExpense(e));

  const logo = await loadLogoDataUrl();
  if (logo) {
    try {
      doc.addImage(logo, 'PNG', 14, 12, 14, 14);
    } catch {
      // Skip image if rendering fails
    }
  }

  const textX = logo ? 32 : 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(31, 35, 40);
  doc.text('Ecsy +', textX, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(110, 118, 129);
  doc.text(`Riepilogo spese fisse · ${filterLabel}`, textX, 25, { maxWidth: 158 });

  doc.setFontSize(9);
  doc.text(`Generato il ${dateStr}`, 196, 19, { align: 'right' });

  doc.setDrawColor(226, 232, 240);
  doc.line(14, 31, 196, 31);

  const monthlyEq = active.reduce((s, e) => s + toMonthlyEquivalent(e, pool), 0);
  const annualEq = active.reduce((s, e) => s + toAnnualEquivalent(e, pool), 0);

  const kpis = [
    { label: 'Media mensile', value: formatEUR(monthlyEq) },
    { label: 'Rimanente mese', value: formatEUR(monthlySummary.remaining) },
    { label: 'Totale annuale', value: formatEUR(annualEq) },
    { label: 'Rimanente anno', value: formatEUR(annualSummary.remaining) },
  ];

  const cardW = 42;
  const gap = 4.6;
  kpis.forEach((kpi, idx) => {
    const x = 14 + idx * (cardW + gap);
    doc.setFillColor(246, 247, 249);
    doc.roundedRect(x, 36, cardW, 18, 2.5, 2.5, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(110, 118, 129);
    doc.text(kpi.label, x + 3.5, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(31, 35, 40);
    doc.text(kpi.value, x + 3.5, 49.5);
  });

  const rows = expenses.map((exp) => {
    const nextDate = getEffectiveNextDueDate(exp);
    const freqLabel =
      exp.frequency === 'custom_dates'
        ? `${getSortedCustomDates(exp).length} date/anno`
        : FREQUENCY_META[exp.frequency].label;
    const payMode = isExpenseAutoPay(exp) ? 'Auto' : 'Manuale';
    const isCard = isCreditCardExpense(exp);
    const breakdown = isCard ? getCardStatementBreakdown(exp, nextDate, pool) : null;
    const linkedCardName = !isCard ? findLinkedCardForExpense(exp, poolCards)?.name : undefined;
    const nameCell =
      isCard && breakdown
        ? breakdown.linkedFixedTotal > 0
          ? `${exp.name}\nEstratto ${formatEUR(breakdown.rawAmount)} - Fisse ${formatEUR(breakdown.linkedFixedTotal)} · Ciclo ${breakdown.cycle.label}`
          : `${exp.name}\nCiclo ${breakdown.cycle.label}`
        : linkedCardName
          ? `${exp.name}\nsu ${linkedCardName}`
          : exp.name;
    return [
      nameCell,
      CATEGORY_MAP[exp.category].shortLabel,
      resolvePayerLabel(exp, people),
      `${freqLabel}\n${exp.paymentMethod} (${payMode})`,
      formatDateIT(nextDate),
      formatEUR(getEffectiveOccurrenceAmount(exp, nextDate, pool)),
      formatEUR(toAnnualEquivalent(exp, pool)),
    ];
  });

  autoTable(doc, {
    startY: 60,
    head: [['Spesa', 'Categoria', 'Chi paga', 'Frequenza / Metodo', 'Scadenza', 'Importo', 'Anno']],
    body: rows,
    styles: {
      fontSize: 8,
      cellPadding: 2.6,
      textColor: [31, 35, 40],
      lineColor: [232, 236, 242],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [31, 35, 40],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [250, 251, 253],
    },
    columnStyles: {
      5: { halign: 'right' },
      6: { halign: 'right' },
    },
  });

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(135, 143, 154);
    doc.text(
      `Ecsy + · Gestione spese fisse · Pagina ${i} di ${pageCount}`,
      105,
      289,
      { align: 'center' }
    );
  }

  const safeDate = now.toISOString().slice(0, 10);
  doc.save(`ecsy-riepilogo-${safeDate}.pdf`);
}
