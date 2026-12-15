import { createHash } from 'node:crypto';
import type { TransactionRowDto } from '@/lib/schemas/transactions';

/** The exact identities, order and printable values of one rendered ledger page. */
export function billingExportFingerprint(rows: TransactionRowDto[]): string {
  const values = rows.map(row => [
    row.source, row.id, row.date, row.personName, row.kind, row.bookType, row.description,
    row.method, row.amountCents, row.reversal, row.reversed,
  ]);
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}
