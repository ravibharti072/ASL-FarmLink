import type { ProductBaseUnit, ProductPriceItem, ProductStatusType } from "@/types/product";

export interface DailyMarketPriceItem {
  id: string;
  product_id: string;
  product_code: string;
  product_name: string;
  hindi_name: string;
  base_unit: ProductBaseUnit;
  price_date: string;
  farmer_existing_price: string;
  mandi_wholesale_price: string;
  customer_existing_price: string;
  market_name: string;
  source_type: string;
  notes: string | null;
  created_at: string;
}

export interface ProductPricingRuleItem {
  product_id: string;
  target_farmer_benefit_rs: string;
  target_customer_discount_rs: string;
  estimated_operating_cost_per_unit: string;
  estimated_wastage_percent: string;
  min_margin_percent: string;
  updated_at: string | null;
}

export interface PricingCalculationMetrics {
  farmer_benefit_rs: string | null;
  farmer_benefit_percent: string | null;
  customer_savings_rs: string | null;
  customer_savings_percent: string | null;
  estimated_cost_per_unit: string;
  contribution_per_unit: string;
  contribution_margin_percent: string;
  is_negative_margin: boolean;
  is_below_min_margin: boolean;
}

export interface PriceSuggestionItem {
  product_id: string;
  suggested_purchase_price: string;
  suggested_selling_price: string;
  minimum_viable_selling_price: string | null;
  objectives_met: boolean;
  warning_message: string | null;
  metrics: PricingCalculationMetrics;
}

export interface PricingWorkspaceRow {
  product_id: string;
  product_code: string;
  product_name: string;
  hindi_name: string;
  category_name: string;
  base_unit: ProductBaseUnit;
  status: ProductStatusType;
  latest_market_price: DailyMarketPriceItem | null;
  rule: ProductPricingRuleItem;
  suggestion: PriceSuggestionItem | null;
  current_price: ProductPriceItem | null;
  pending_price: ProductPriceItem | null;
  farmer_availability_count: number;
  latest_farmer_expected_price: string | null;
}

export interface PricingHistoryItem {
  price: ProductPriceItem;
  product_code: string;
  product_name: string;
  hindi_name: string;
  base_unit: ProductBaseUnit;
}

export interface PaginatedPricingResponse<T> {
  success: boolean;
  data: T[];
  meta: {
    page: number;
    page_size: number;
    total_items: number;
    total_pages: number;
  };
}
