import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Budget,
  CurrencyCode,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  Transaction,
  formatDisplayDate,
  formatMoney,
  getCurrencySymbol,
} from '../types/finance';

export interface ReportExportOptions {
  transactions: Transaction[];
  budgets: Budget[];
  periodLabel: string;
  currency: CurrencyCode;
  userName: string;
}

function computeSummary(transactions: Transaction[]) {
  const totalIncome = transactions
    .filter((t) => t.type === 'income')
    .reduce((acc, t) => acc + t.amount, 0);
  const totalExpense = transactions
    .filter((t) => t.type === 'expense')
    .reduce((acc, t) => acc + t.amount, 0);
  const netBalance = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? ((netBalance / totalIncome) * 100) : 0;

  return {
    totalIncome,
    totalExpense,
    netBalance,
    savingsRate,
    countIncome: transactions.filter((t) => t.type === 'income').length,
    countExpense: transactions.filter((t) => t.type === 'expense').length,
  };
}

function computeBudgetRows(budgets: Budget[], transactions: Transaction[]) {
  const expenses = transactions.filter((t) => t.type === 'expense');
  const totalExpenses = expenses.reduce((sum, t) => sum + t.amount, 0);

  return budgets.map((b) => {
    const spent =
      b.categoryId === 'global'
        ? totalExpenses
        : expenses
            .filter((t) => t.categoryId === b.categoryId)
            .reduce((sum, t) => sum + t.amount, 0);
    const remaining = b.limitAmount - spent;
    const pct = b.limitAmount > 0 ? (spent / b.limitAmount) * 100 : 0;
    const status =
      pct >= 100
        ? 'Excedido'
        : pct >= b.alertThreshold
        ? 'Cerca del límite'
        : 'Dentro de límite';
    return {
      categoryName: b.categoryName,
      period: b.month === 'monthly' ? 'Mensual recurrente' : b.month,
      limitAmount: b.limitAmount,
      spent,
      remaining,
      pct,
      status,
    };
  });
}

function computePaymentBreakdown(transactions: Transaction[]) {
  return PAYMENT_METHODS.map((pm) => {
    const items = transactions.filter((t) => t.paymentMethod === pm.id);
    const income = items.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const expense = items.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    return {
      method: pm.label,
      count: items.length,
      income,
      expense,
      net: income - expense,
    };
  }).filter((row) => row.count > 0);
}

export function exportReportToExcel(options: ReportExportOptions): void {
  const { transactions, budgets, periodLabel, currency, userName } = options;
  const summary = computeSummary(transactions);
  const symbol = getCurrencySymbol(currency);
  const sorted = [...transactions].sort((a, b) => b.date.localeCompare(a.date));

  const wb = XLSX.utils.book_new();

  // Sheet 1: Resumen Financiero
  const resumenRows = [
    ['CAUDAL — REPORTE FINANCIERO PERSONAL'],
    ['Titular', userName],
    ['Periodo', periodLabel],
    ['Moneda', `${currency} (${symbol})`],
    ['Generado el', new Date().toLocaleString('es-PE')],
    [],
    ['INDICADOR', 'VALOR', 'DETALLE'],
    ['Total Ingresos', Number(summary.totalIncome.toFixed(2)), `${summary.countIncome} movimientos`],
    ['Total Gastos', Number(summary.totalExpense.toFixed(2)), `${summary.countExpense} movimientos`],
    ['Balance Neto', Number(summary.netBalance.toFixed(2)), summary.netBalance >= 0 ? 'Superávit' : 'Déficit'],
    ['Tasa de Ahorro (%)', Number(summary.savingsRate.toFixed(2)), 'Sobre ingresos del periodo'],
    ['Total Movimientos', transactions.length, 'Registros incluidos en este reporte'],
  ];
  const wsResumen = XLSX.utils.aoa_to_sheet(resumenRows);
  wsResumen['!cols'] = [{ wch: 24 }, { wch: 22 }, { wch: 34 }];
  XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen');

  // Sheet 2: Movimientos
  const txHeader = [
    'Fecha',
    'Tipo',
    'Gasto en / Ingreso en',
    'Categoría',
    'Medio de Pago',
    `Monto (${symbol})`,
    `Monto con Signo (${symbol})`,
    'Etiquetas',
    'Estado',
    'N° Operación / Ref.',
    'Recurrente',
    'Observaciones',
  ];
  const txData = sorted.map((t) => [
    t.date,
    t.type === 'income' ? 'Ingreso' : 'Gasto',
    t.concept,
    t.categoryName,
    PAYMENT_METHOD_LABELS[t.paymentMethod] || t.paymentMethod,
    Number(t.amount.toFixed(2)),
    Number((t.type === 'income' ? t.amount : -t.amount).toFixed(2)),
    t.tags.join(', '),
    t.status === 'confirmed' ? 'Confirmado' : 'Pendiente',
    t.referenceCode || '',
    t.isRecurring ? 'Sí' : 'No',
    t.notes || '',
  ]);
  const wsTx = XLSX.utils.aoa_to_sheet([txHeader, ...txData]);
  wsTx['!cols'] = [
    { wch: 12 },
    { wch: 10 },
    { wch: 28 },
    { wch: 22 },
    { wch: 18 },
    { wch: 14 },
    { wch: 18 },
    { wch: 24 },
    { wch: 12 },
    { wch: 16 },
    { wch: 11 },
    { wch: 38 },
  ];
  XLSX.utils.book_append_sheet(wb, wsTx, 'Movimientos');

  // Sheet 3: Medios de Pago
  const paymentRows = computePaymentBreakdown(sorted);
  const pmSheet = XLSX.utils.aoa_to_sheet([
    ['Medio de Pago', 'Movimientos', `Ingresos (${symbol})`, `Gastos (${symbol})`, `Neto (${symbol})`],
    ...paymentRows.map((r) => [
      r.method,
      r.count,
      Number(r.income.toFixed(2)),
      Number(r.expense.toFixed(2)),
      Number(r.net.toFixed(2)),
    ]),
  ]);
  pmSheet['!cols'] = [{ wch: 22 }, { wch: 14 }, { wch: 16 }, { wch: 16 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, pmSheet, 'Medios de Pago');

  // Sheet 4: Presupuestos
  if (budgets.length > 0) {
    const budgetRows = computeBudgetRows(budgets, sorted);
    const wsBudget = XLSX.utils.aoa_to_sheet([
      ['Categoría', 'Frecuencia', `Presupuesto (${symbol})`, `Gastado (${symbol})`, `Disponible (${symbol})`, '% Usado', 'Estado'],
      ...budgetRows.map((b) => [
        b.categoryName,
        b.period,
        Number(b.limitAmount.toFixed(2)),
        Number(b.spent.toFixed(2)),
        Number(b.remaining.toFixed(2)),
        Number(b.pct.toFixed(1)),
        b.status,
      ]),
    ]);
    wsBudget['!cols'] = [{ wch: 24 }, { wch: 18 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 10 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, wsBudget, 'Presupuestos');
  }

  const slug = periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  XLSX.writeFile(wb, `caudal-reporte-${slug || 'finanzas'}.xlsx`);
}

export function exportReportToPDF(options: ReportExportOptions): void {
  const { transactions, budgets, periodLabel, currency, userName } = options;
  const summary = computeSummary(transactions);
  const sorted = [...transactions].sort((a, b) => b.date.localeCompare(a.date));

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(15, 23, 42); // Slate 900
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('Caudal', 14, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text('Reporte de Gastos, Ingresos y Presupuesto', 14, 22);
  doc.text(`Titular: ${userName}   ·   Periodo: ${periodLabel}`, 14, 28);

  doc.setFontSize(8.5);
  doc.text(
    `Emitido: ${new Date().toLocaleDateString('es-PE')}`,
    pageWidth - 14,
    28,
    { align: 'right' }
  );

  // Summary KPIs
  let cursorY = 44;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Resumen de Indicadores', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 4,
    head: [['Ingresos Totales', 'Gastos Totales', 'Balance Neto', 'Tasa de Ahorro', 'Movimientos']],
    body: [[
      formatMoney(summary.totalIncome, currency),
      formatMoney(summary.totalExpense, currency),
      formatMoney(summary.netBalance, currency),
      `${summary.savingsRate.toFixed(1)}%`,
      String(transactions.length),
    ]],
    theme: 'grid',
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [51, 65, 85],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    bodyStyles: {
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 9.5,
    },
    margin: { left: 14, right: 14 },
  });

  // Payment Methods Breakdown
  const paymentRows = computePaymentBreakdown(sorted);
  if (paymentRows.length > 0) {
    const afterSummaryY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('Desglose por Medio de Pago', 14, afterSummaryY);

    autoTable(doc, {
      startY: afterSummaryY + 4,
      head: [['Medio de Pago', 'Movimientos', 'Ingresos', 'Gastos', 'Neto']],
      body: paymentRows.map((r) => [
        r.method,
        String(r.count),
        formatMoney(r.income, currency),
        formatMoney(r.expense, currency),
        formatMoney(r.net, currency),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
      margin: { left: 14, right: 14 },
    });
  }

  // Budgets Section
  if (budgets.length > 0) {
    const afterPayY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
    const budgetRows = computeBudgetRows(budgets, sorted);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('Ejecución de Presupuestos', 14, afterPayY);

    autoTable(doc, {
      startY: afterPayY + 4,
      head: [['Categoría', 'Límite', 'Gastado', 'Disponible', '% Usado', 'Estado']],
      body: budgetRows.map((b) => [
        b.categoryName,
        formatMoney(b.limitAmount, currency),
        formatMoney(b.spent, currency),
        formatMoney(b.remaining, currency),
        `${b.pct.toFixed(0)}%`,
        b.status,
      ]),
      theme: 'striped',
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
      margin: { left: 14, right: 14 },
    });
  }

  // Detailed Transactions Table
  const afterBudgetY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`Detalle de Movimientos (${sorted.length})`, 14, afterBudgetY);

  autoTable(doc, {
    startY: afterBudgetY + 4,
    head: [['Fecha', 'Tipo', 'Gasto / Ingreso en', 'Categoría', 'Medio', 'Monto', 'Etiquetas / Obs.']],
    body: sorted.map((t) => [
      formatDisplayDate(t.date),
      t.type === 'income' ? 'Ingreso' : 'Gasto',
      t.concept,
      t.categoryName,
      PAYMENT_METHOD_LABELS[t.paymentMethod] || t.paymentMethod,
      `${t.type === 'income' ? '+' : '-'}${formatMoney(t.amount, currency)}`,
      [t.tags.length > 0 ? t.tags.map((tag) => `#${tag}`).join(' ') : '', t.notes]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 120),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 7.8, textColor: [30, 41, 59], cellPadding: 2.2 },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 15 },
      2: { cellWidth: 34 },
      3: { cellWidth: 26 },
      4: { cellWidth: 22 },
      5: { halign: 'right', cellWidth: 24, fontStyle: 'bold' },
      6: { cellWidth: 39 },
    },
    margin: { left: 14, right: 14 },
  });

  const slug = periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  doc.save(`caudal-reporte-${slug || 'finanzas'}.pdf`);
}
