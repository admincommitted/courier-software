import { BadRequestError } from '../../core/http';
import type { DbTx } from '../../lib/prisma';

/** The bank account must exist, be active and belong to the company of the entry. */
export async function checkBankAccount(db: Pick<DbTx, 'bankAccount'>, id: string, companyId: string) {
  const a = await db.bankAccount.findUnique({ where: { id } });
  if (!a || !a.active) throw new BadRequestError('Bank account not found or inactive');
  if (a.companyId !== companyId) throw new BadRequestError('Bank account belongs to another company');
  return a;
}
