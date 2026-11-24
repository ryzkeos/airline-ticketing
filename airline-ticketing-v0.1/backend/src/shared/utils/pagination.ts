import { z } from "zod";

export const page_query_schema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
});

export interface PageMeta {
  page: number;
  page_size: number;
  total: number;
}

export function page_offset(query: { page: number; page_size: number }): number {
  return (query.page - 1) * query.page_size;
}

/** list responses look like { data: [...], meta: { page, page_size, total } }. */
export function page_response<T>(rows: T[], query: { page: number; page_size: number }, total: number) {
  const meta: PageMeta = { page: query.page, page_size: query.page_size, total };
  return { data: rows, meta };
}
