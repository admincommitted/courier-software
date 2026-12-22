import { z } from 'zod';
import { optStr } from '../operations.validation';

export const masterEventBody = z.object({
  masterNo: z.string().trim().min(3).max(40).transform((v) => v.toUpperCase()),
  eventAt: z.coerce.date(),
  description: z.string().trim().min(2).max(300),
  location: optStr(120),
});
export type MasterEventBody = z.infer<typeof masterEventBody>;

export const listMasterEventsQuery = z.object({ masterNo: z.string().trim().min(1).max(40) });
export type ListMasterEventsQuery = z.infer<typeof listMasterEventsQuery>;
