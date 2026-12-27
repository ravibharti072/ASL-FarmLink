import { z } from "zod";

const SAFE_URL_RE = /^(https?:\/\/|\/(?!\/))/i;
const MONEY_RE = /^\d+(\.\d{1,2})?$/;

export const productFormSchema = z.object({
  name: z.string().trim().min(2, "Product name is required").max(150),
  hindi_name: z.string().trim().min(1, "Hindi product name is required").max(150),
  category_id: z.string().min(1, "Category is required"),
  base_unit: z.enum(["kg", "gram", "quintal", "piece", "bunch", "crate"]),
  status: z.enum(["active", "inactive"]),
  image_url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || SAFE_URL_RE.test(v), {
      message: "Must be a valid http(s) URL or relative path",
    })
    .optional()
    .or(z.literal("")),
  alternative_names_text: z.string().trim().optional().or(z.literal("")),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
  crate_to_base_factor: z.string().trim().optional().or(z.literal("")),
  bunch_to_base_factor: z.string().trim().optional().or(z.literal("")),
});

export const productPriceSchema = z.object({
  farmer_purchase_price: z
    .string()
    .trim()
    .refine((v) => MONEY_RE.test(v), {
      message: "Enter a valid non-negative purchase price",
    }),
  customer_selling_price: z
    .string()
    .trim()
    .refine((v) => MONEY_RE.test(v), {
      message: "Enter a valid non-negative selling price",
    }),
  reference_mandi_price: z.string().trim().optional().or(z.literal("")),
  effective_date: z.string().trim().min(1, "Effective date is required"),
});

export type ProductFormValues = z.infer<typeof productFormSchema>;
export type ProductPriceFormValues = z.infer<typeof productPriceSchema>;
