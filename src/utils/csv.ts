import type { Expense, Member, Site } from '../types/models';

export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.indexOf('"') !== -1 || str.indexOf(',') !== -1 || str.indexOf('\n') !== -1 || str.indexOf('\r') !== -1) {
    return '"' + str.split('"').join('""') + '"';
  }
  return str;
}

export function expensesToCsv(
  expenses: Expense[],
  sitesById: Record<string, Site>,
  membersById: Record<string, Member>
): string {
  const headers = [
    'Date',
    'Site',
    'Category',
    'Vendor / Title',
    'Amount (INR)',
    'Payment Mode',
    'Added By',
    'Notes',
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(',')];

  for (let i = 0; i < expenses.length; i++) {
    const e = expenses[i];
    const siteName = sitesById[e.site_id] ? sitesById[e.site_id].name : 'Unknown Site';
    const creatorName = membersById[e.created_by] ? membersById[e.created_by].name : 'Unknown';
    rows.push(
      [
        e.date,
        siteName,
        e.category,
        e.vendor,
        e.amount,
        e.payment_mode,
        creatorName,
        e.notes,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return rows.join('\r\n');
}
