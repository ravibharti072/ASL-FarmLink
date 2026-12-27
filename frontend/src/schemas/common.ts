import { z } from "zod";

export const paginationSchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(20),
});

export const searchFilterSchema = z.object({
  query: z.string().trim().max(120).optional(),
});

export type PaginationInput = z.infer<typeof paginationSchema>;
export type SearchFilterInput = z.infer<typeof searchFilterSchema>;
