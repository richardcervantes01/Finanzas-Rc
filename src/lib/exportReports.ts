import {
  Budget,
  CurrencyCode,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  Period,
  Transaction,
  computeBudgetBalances,
  formatDisplayDate,
  formatMoney,
  getCurrencySymbol,
  getDaysInPeriod,
} from '../types/finance';

export interface ReportExportOptions {
  transactions: Transaction[];
  budgets: Budget[];
  period?: Period | null;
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
  const savingsRate = totalIncome > 0 ? (netBalance / totalIncome) * 100 : 0;

  return {
    totalIncome,
    totalExpense,
    netBalance,
    savingsRate,
    countIncome: transactions.filter((t) => t.type === 'income').length,
    countExpense: transactions.filter((t) => t.type === 'expense').length,
  };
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

export async function exportReportToExcel(options: ReportExportOptions): Promise<void> {
  // Dynamic import keeps initial page load fast and prevents heavy-bundle startup errors
  const XLSX = await import('xlsx');

  const { transactions, budgets, period, periodLabel, currency, userName } = options;
  const summary = computeSummary(transactions);
  const budgetSummaries = computeBudgetBalances(budgets, transactions);
  const symbol = getCurrencySymbol(currency);
  const sorted = [...transactions].sort((a, b) => b.date.localeCompare(a.date));

  const totalBudgetAssigned = budgetSummaries.reduce((s, b) => s + b.initialAmount, 0);
  const totalBudgetDeducted = budgetSummaries.reduce((s, b) => s + b.totalSpent, 0);
  const totalBudgetRemaining = Number((totalBudgetAssigned - totalBudgetDeducted).toFixed(2));

  const wb = XLSX.utils.book_new();

  // Sheet 1: Resumen del Periodo
  const resumenRows: (string | number)[][] = [
    ['CAUDAL — REPORTE FINANCIERO POR PERIODO Y PRESUPUESTOS'],
    ['Titular', userName],
    ['Periodo', period ? period.name : periodLabel],
    ['Fecha de inicio', period ? period.startDate : 'Según filtro'],
    ['Fecha de fin', period ? period.endDate : 'Según filtro'],
    ['Duración', period ? `${getDaysInPeriod(period.startDate, period.endDate)} días` : '—'],
    ['Moneda', `${currency} (${symbol})`],
    ['Generado el', new Date().toLocaleString('es-PE')],
    [],
    ['INDICADOR', `MONTO / VALOR (${symbol})`, 'DETALLE'],
    ['Total Ingresos', Number(summary.totalIncome.toFixed(2)), `${summary.countIncome} ingresos registrados`],
    ['Total Gastos', Number(summary.totalExpense.toFixed(2)), `${summary.countExpense} gastos registrados`],
    ['Balance Neto', Number(summary.netBalance.toFixed(2)), summary.netBalance >= 0 ? 'Superávit' : 'Déficit'],
    ['Tasa de Ahorro (%)', Number(summary.savingsRate.toFixed(2)), 'Sobre ingresos del periodo'],
    [],
    ['RESUMEN DE ETIQUETAS DE PRESUPUESTO', `MONTO (${symbol})`, 'DETALLE'],
    ['Presupuesto Total Inicial', Number(totalBudgetAssigned.toFixed(2)), `${budgetSummaries.length} etiquetas de presupuesto`],
    ['Total Descontado / Rebajado', Number(totalBudgetDeducted.toFixed(2)), 'Suma de gastos aplicados a etiquetas'],
    ['Saldo Disponible Total', Number(totalBudgetRemaining.toFixed(2)), totalBudgetRemaining >= 0 ? 'Saldo positivo' : 'Sobregiro'],
  ];
  const wsResumen = XLSX.utils.aoa_to_sheet(resumenRows);
  wsResumen['!cols'] = [{ wch: 34 }, { wch: 24 }, { wch: 38 }];
  XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen del Periodo');

  // Sheet 2: Presupuestos y Saldos
  const budgetHeader = [
    'Etiqueta de Presupuesto',
    `Monto Inicial (${symbol})`,
    `Total Descontado (${symbol})`,
    `Saldo Restante (${symbol})`,
    '% Ejecutado',
    'Estado',
    'Gastos Aplicados',
    'Observación',
  ];
  const budgetData: (string | number)[][] = budgetSummaries.map((b) => [
    b.budget.categoryName,
    Number(b.initialAmount.toFixed(2)),
    Number(b.totalSpent.toFixed(2)),
    Number(b.remainingAmount.toFixed(2)),
    Number(b.percentUsed.toFixed(1)),
    b.status,
    b.entries.length,
    b.budget.notes || '',
  ]);
  if (budgetSummaries.length > 0) {
    budgetData.push([
      'TOTAL GENERAL',
      Number(totalBudgetAssigned.toFixed(2)),
      Number(totalBudgetDeducted.toFixed(2)),
      Number(totalBudgetRemaining.toFixed(2)),
      totalBudgetAssigned > 0
        ? Number(((totalBudgetDeducted / totalBudgetAssigned) * 100).toFixed(1))
        : 0,
      totalBudgetRemaining >= 0 ? 'Disponible' : 'Excedido',
      budgetSummaries.reduce((s, b) => s + b.entries.length, 0),
      '',
    ]);
  }
  const wsBudgets = XLSX.utils.aoa_to_sheet([budgetHeader, ...budgetData]);
  wsBudgets['!cols'] = [
    { wch: 26 },
    { wch: 18 },
    { wch: 20 },
    { wch: 18 },
    { wch: 13 },
    { wch: 18 },
    { wch: 16 },
    { wch: 32 },
  ];
  XLSX.utils.book_append_sheet(wb, wsBudgets, 'Presupuestos y Saldos');

  // Sheet 3: Control de Rebajas (Ordered chronological running balance per budget tag)
  const ledgerHeader = [
    'Etiqueta de Presupuesto',
    'Fecha',
    'Gasto en',
    'Categoría',
    'Medio de Pago',
    `Saldo Anterior (${symbol})`,
    `Monto Descontado (${symbol})`,
    `Saldo Restante (${symbol})`,
    'Observaciones',
  ];
  const ledgerRows: (string | number)[][] = [];
  for (const summaryItem of budgetSummaries) {
    ledgerRows.push([
      summaryItem.budget.categoryName,
      period ? period.startDate : 'Inicio',
      'SALDO INICIAL DEL PERIODO',
      '—',
      '—',
      Number(summaryItem.initialAmount.toFixed(2)),
      0,
      Number(summaryItem.initialAmount.toFixed(2)),
      summaryItem.budget.notes || '',
    ]);
    for (const entry of summaryItem.entries) {
      ledgerRows.push([
        summaryItem.budget.categoryName,
        entry.transaction.date,
        entry.transaction.concept,
        entry.transaction.categoryName,
        PAYMENT_METHOD_LABELS[entry.transaction.paymentMethod] || entry.transaction.paymentMethod,
        Number(entry.balanceBefore.toFixed(2)),
        Number((-entry.deducted).toFixed(2)),
        Number(entry.balanceAfter.toFixed(2)),
        entry.transaction.notes || '',
      ]);
    }
    ledgerRows.push([
      `${summaryItem.budget.categoryName} — CIERRE`,
      period ? period.endDate : 'Cierre',
      `${summaryItem.entries.length} descuento(s)`,
      '—',
      '—',
      Number(summaryItem.initialAmount.toFixed(2)),
      Number((-summaryItem.totalSpent).toFixed(2)),
      Number(summaryItem.remainingAmount.toFixed(2)),
      summaryItem.status,
    ]);
    ledgerRows.push([]);
  }
  const wsLedger = XLSX.utils.aoa_to_sheet([ledgerHeader, ...ledgerRows]);
  wsLedger['!cols'] = [
    { wch: 26 },
    { wch: 12 },
    { wch: 28 },
    { wch: 22 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 34 },
  ];
  XLSX.utils.book_append_sheet(wb, wsLedger, 'Control de Rebajas');

  // Sheet 4: Movimientos
  const txHeader = [
    'Fecha',
    'Tipo',
    'Gasto en / Ingreso en',
    'Etiqueta Presupuesto',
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
    t.budgetName || '—',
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

  // Sheet 5: Medios de Pago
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

  const slug = (period ? period.name : periodLabel)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  XLSX.writeFile(wb, `caudal-reporte-${slug || 'finanzas'}.xlsx`);
}

export async function exportReportToPDF(options: ReportExportOptions): Promise<void> {
  // Dynamic import prevents jspdf/autotable from inflating the initial startup bundle
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const { transactions, budgets, period, periodLabel, currency, userName } = options;
  const summary = computeSummary(transactions);
  const budgetSummaries = computeBudgetBalances(budgets, transactions);
  const sorted = [...transactions].sort((a, b) => b.date.localeCompare(a.date));

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 36, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('Caudal', 14, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text('Reporte de Periodo, Presupuestos y Saldos', 14, 22);
  const periodMeta = period
    ? `${period.name} (${formatDisplayDate(period.startDate)} al ${formatDisplayDate(period.endDate)})`
    : periodLabel;
  doc.text(`Titular: ${userName}   ·   Periodo: ${periodMeta}`, 14, 29);

  doc.setFontSize(8.5);
  doc.text(`Emitido: ${new Date().toLocaleDateString('es-PE')}`, pageWidth - 14, 29, {
    align: 'right',
  });

  // Summary KPIs
  const cursorY = 46;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Resumen de Indicadores', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 4,
    head: [['Ingresos Totales', 'Gastos Totales', 'Balance Neto', 'Tasa de Ahorro', 'Movimientos']],
    body: [
      [
        formatMoney(summary.totalIncome, currency),
        formatMoney(summary.totalExpense, currency),
        formatMoney(summary.netBalance, currency),
        `${summary.savingsRate.toFixed(1)}%`,
        String(transactions.length),
      ],
    ],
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

  // Budget Tags Balances Section
  if (budgetSummaries.length > 0) {
    const afterSummaryY =
      (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('Saldos por Etiqueta de Presupuesto', 14, afterSummaryY);

    autoTable(doc, {
      startY: afterSummaryY + 4,
      head: [['Etiqueta', 'Monto Inicial', 'Descontado', 'Saldo Restante', '% Usado', 'Estado']],
      body: budgetSummaries.map((b) => [
        b.budget.categoryName,
        formatMoney(b.initialAmount, currency),
        formatMoney(b.totalSpent, currency),
        formatMoney(b.remainingAmount, currency),
        `${b.percentUsed.toFixed(0)}%`,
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

  // Payment Methods Breakdown
  const paymentRows = computePaymentBreakdown(sorted);
  if (paymentRows.length > 0) {
    const afterPrevY =
      (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('Desglose por Medio de Pago', 14, afterPrevY);

    autoTable(doc, {
      startY: afterPrevY + 4,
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

  // Detailed Transactions Table
  const afterTableY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`Detalle de Movimientos (${sorted.length})`, 14, afterTableY);

  autoTable(doc, {
    startY: afterTableY + 4,
    head: [['Fecha', 'Tipo', 'Gasto / Ingreso en', 'Presupuesto / Cat.', 'Medio', 'Monto', 'Obs.']],
    body: sorted.map((t) => [
      formatDisplayDate(t.date),
      t.type === 'income' ? 'Ingreso' : 'Gasto',
      t.concept,
      t.budgetName ? `${t.budgetName} · ${t.categoryName}` : t.categoryName,
      PAYMENT_METHOD_LABELS[t.paymentMethod] || t.paymentMethod,
      `${t.type === 'income' ? '+' : '-'}${formatMoney(t.amount, currency)}`,
      [t.tags.length > 0 ? t.tags.map((tag) => `#${tag}`).join(' ') : '', t.notes]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 110),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 7.6, textColor: [30, 41, 59], cellPadding: 2.2 },
    columnStyles: {
      0: { cellWidth: 21 },
      1: { cellWidth: 14 },
      2: { cellWidth: 33 },
      3: { cellWidth: 31 },
      4: { cellWidth: 20 },
      5: { halign: 'right', cellWidth: 24, fontStyle: 'bold' },
      6: { cellWidth: 39 },
    },
    margin: { left: 14, right: 14 },
  });

  const slug = (period ? period.name : periodLabel)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`caudal-reporte-${slug || 'finanzas'}.pdf`);
}
