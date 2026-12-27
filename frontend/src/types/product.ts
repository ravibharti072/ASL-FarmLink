export type ProductBaseUnit = "kg" | "gram" | "quintal" | "piece" | "bunch" | "crate";
export type ProductStatusType = "active" | "inactive";

export interface ProductCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ProductPriceItem {
  id: string;
  product_id: string;
  farmer_purchase_price: string | null;
  customer_selling_price: string;
  reference_mandi_price: string | null;
  effective_date: string;
  is_current: boolean;
  approval_status?: string;
  farmer_existing_price?: string | null;
  customer_existing_price?: string | null;
  operating_cost_per_unit?: string | null;
  wastage_percent?: string | null;
  min_margin_percent?: string | null;
  estimated_cost_per_unit?: string | null;
  contribution_per_unit?: string | null;
  contribution_margin_percent?: string | null;
  is_override?: boolean;
  override_reason?: string | null;
  approved_at?: string | null;
  created_at: string;
}

export interface ProductListItem {
  id: string;
  product_code: string;
  name: string;
  hindi_name: string;
  category_id: string;
  category_name: string;
  base_unit: ProductBaseUnit;
  status: ProductStatusType;
  image_url: string | null;
  alternative_names: string[];
  current_selling_price: string | null;
  current_purchase_price: string | null;
  created_at: string;
}

export interface ProductDetail {
  id: string;
  product_code: string;
  name: string;
  hindi_name: string;
  category_id: string;
  category_name: string;
  base_unit: ProductBaseUnit;
  status: ProductStatusType;
  image_url: string | null;
  alternative_names: string[];
  description: string | null;
  crate_to_base_factor: string | null;
  bunch_to_base_factor: string | null;
  current_price: ProductPriceItem | null;
  price_history: ProductPriceItem[];
  created_at: string;
  updated_at: string;
}

export interface ProductCSVImportResult {
  created_count: number;
  skipped_count: number;
  errors: { row: number; message: string }[];
}
