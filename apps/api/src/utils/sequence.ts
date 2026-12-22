import { Prisma, type DbTx } from '../lib/prisma';

/**
 * Atomically takes the next number of a named series (AWB, bag, manifest...).
 * One UPDATE ... OUTPUT on the series row: SQL Server locks the row, so two users never get the same number.
 */
export async function nextNumber(tx: Pick<DbTx, 'awbSeries' | '$queryRaw'>, prefix: string, width = 8): Promise<string> {
  await tx.awbSeries.upsert({ where: { prefix }, create: { prefix, width }, update: {} });
  const rows = await tx.$queryRaw<{ no: number; width: number }[]>(Prisma.sql`
    UPDATE [AwbSeries] SET [nextNo] = [nextNo] + 1
    OUTPUT deleted.[nextNo] AS [no], inserted.[width] AS [width]
    WHERE [prefix] = ${prefix}`);
  const { no, width: w } = rows[0];
  return prefix + String(Number(no)).padStart(Number(w), '0');
}
