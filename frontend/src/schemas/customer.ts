import { z } from "zod";

export const customerFormSchema = z.object({
  business_name: z.string().trim().min(2, "Business name is required").max(200),
  contact_person_name: z
    .string()
    .trim()
    .min(2, "Contact person name is required")
    .max(150),
  mobile_number: z
    .string()
    .trim()
    .min(10, "Valid 10-digit or E.164 mobile number required")
    .max(20),
  alternate_mobile_number: z.string().trim().max(20).optional().or(z.literal("")),
  email: z.string().trim().email("Enter a valid email").optional().or(z.literal("")),
  customer_type: z.enum([
    "restaurant",
    "hotel",
    "cafe",
    "caterer",
    "street_food_vendor",
    "vegetable_seller",
    "fruit_seller",
    "other",
  ]),
  delivery_address: z.string().trim().min(3, "Delivery address is required").max(500),
  gps_location: z.string().trim().max(120).optional().or(z.literal("")),
  gstin: z.string().trim().max(20).optional().or(z.literal("")),
  preferred_ordering_method: z.enum(["whatsapp", "phone_call", "web_portal"]),
  status: z.enum(["active", "inactive"]),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  preferred_delivery_time: z.string().trim().max(64).optional().or(z.literal("")),
  delivery_instructions: z.string().trim().max(500).optional().or(z.literal("")),
  preferred_payment_method: z.enum(["cash", "upi", "bank_transfer"]),
  payment_terms: z.enum(["immediate", "daily", "weekly", "credit"]),
  credit_limit: z.string().trim().optional().or(z.literal("")),
  payment_due_days: z.string().trim().optional().or(z.literal("")),
});

export type CustomerFormValues = z.infer<typeof customerFormSchema>;
