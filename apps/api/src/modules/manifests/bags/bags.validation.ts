import { z } from 'zod';

export const createBagBody = z.object({ hubId: z.string(), destination: z.string().trim().max(60).optional(), sortingCode: z.string().trim().max(30).optional() });
export type CreateBagBody = z.infer<typeof createBagBody>;

export const scanBody = z.object({ awbNo: z.string().trim().min(1) });
export type ScanBody = z.infer<typeof scanBody>;

export const closeBagBody = z.object({ weight: z.coerce.number().positive().optional() });
export type CloseBagBody = z.infer<typeof closeBagBody>;

export const listBagsQuery = z.object({ status: z.enum(['OPEN', 'CLOSED', 'MANIFESTED']).optional(), hubId: z.string().optional() });
export type ListBagsQuery = z.infer<typeof listBagsQuery>;
