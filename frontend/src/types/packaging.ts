export type PackagingMaterialType = "returnable" | "consumable";
export type PackagingUnit = "piece" | "bundle" | "roll" | "kg";
export type HolderType = "warehouse" | "farmer" | "driver" | "customer" | "external";
export type PackagingMovementType =
  | "purchase_in"
  | "issue"
  | "return"
  | "consume"
  | "damaged"
  | "lost"
  | "adjustment_in"
  | "adjustment_out";

export interface PackagingSummary {
  total_materials: number;
  active_materials: number;
  low_stock_count: number;
  warehouse_total_units: string;
  held_by_farmers_units: string;
  held_by_customers_units: string;
  held_by_drivers_units: string;
}

export interface PackagingMaterial {
  id: string;
  material_code: string;
  name: string;
  hindi_name: string;
  material_type: PackagingMaterialType;
  unit: PackagingUnit;
  stock_on_hand: string;
  held_externally_qty: string;
  reorder_level: string;
  unit_cost: string;
  default_capacity_qty: string | null;
  capacity_unit: string | null;
  is_active: boolean;
  is_low_stock: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PackagingHolderBalance {
  material_id: string;
  material_code: string;
  material_name: string;
  material_type: PackagingMaterialType;
  unit: PackagingUnit;
  holder_type: HolderType;
  holder_id: string;
  holder_name: string;
  holder_code: string | null;
  quantity_held: string;
}

export interface PackagingMovement {
  id: string;
  material_id: string;
  material_code: string;
  material_name: string;
  movement_type: PackagingMovementType;
  quantity: string;
  unit: PackagingUnit;
  from_holder_type: HolderType;
  from_holder_id: string | null;
  from_holder_label: string;
  to_holder_type: HolderType;
  to_holder_id: string | null;
  to_holder_label: string;
  reference_type: string | null;
  reference_id: string | null;
  reason: string | null;
  created_at: string;
}
