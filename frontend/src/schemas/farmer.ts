import { z } from "zod";

export const farmerFormSchema = z.object({
  full_name: z.string().trim().min(2, "Farmer name is required").max(150),
  mobile_number: z
    .string()
    .trim()
    .min(10, "Valid 10-digit or E.164 mobile number required")
    .max(20),
  alternate_mobile_number: z.string().trim().max(20).optional().or(z.literal("")),
  village: z.string().trim().min(2, "Village is required").max(120),
  district: z.string().trim().min(2, "District is required").max(120),
  pickup_address: z.string().trim().min(3, "Pickup address is required").max(500),
  preferred_communication: z.enum(["whatsapp", "phone_call"]),
  preferred_language: z.enum(["hi", "en"]),
  status: z.enum(["active", "inactive"]),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  account_holder_name: z.string().trim().max(150).optional().or(z.literal("")),
  bank_account_number: z.string().trim().max(40).optional().or(z.literal("")),
  ifsc_code: z.string().trim().max(20).optional().or(z.literal("")),
  upi_id: z.string().trim().max(100).optional().or(z.literal("")),
  preferred_payment_method: z
    .enum(["cash", "upi", "bank_transfer", ""])
    .optional(),
});

const QTY_RE = /^\d+(\.\d{1,3})?$/;
const MONEY_RE = /^\d+(\.\d{1,2})?$/;

export const produceAvailabilitySchema = z.object({
  product_id: z.string().trim().min(1, "Please select a product from the catalog"),
  product_name: z.string().trim().min(1, "Product name is required").max(150),
  available_quantity: z
    .string()
    .trim()
    .refine((v) => QTY_RE.test(v) && Number(v) > 0, {
      message: "Quantity must be greater than 0",
    }),
  unit: z.enum(["kg", "quintal", "piece", "crate"]),
  expected_purchase_price: z
    .string()
    .trim()
    .refine((v) => MONEY_RE.test(v), {
      message: "Expected price must be 0 or greater",
    }),
  availability_date: z.string().trim().min(1, "Availability date is required"),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});

export type FarmerFormValues = z.infer<typeof farmerFormSchema>;
export type ProduceAvailabilityFormValues = z.infer<typeof produceAvailabilitySchema>;
