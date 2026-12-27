export type PackingLocationType = "farm" | "central_store";
export type PackingTaskStatus =
  | "pending"
  | "materials_issued"
  | "packing"
  | "packed"
  | "dispatched"
  | "cancelled";

export interface PackingSummary {
  default_packing_mode: PackingLocationType;
  total_tasks: number;
  pending_count: number;
  materials_issued_count: number;
  packing_count: number;
  packed_count: number;
  dispatched_count: number;
  farm_tasks_count: number;
  store_tasks_count: number;
}

export interface PackingTaskItem {
  id: string;
  product_id: string;
  order_item_id: string | null;
  packaging_material_id: string | null;
  packaging_material_name: string | null;
  packaging_material_type: string | null;
  packaging_material_unit: string | null;
  product_name_snapshot: string;
  hindi_name_snapshot: string;
  unit: string;
  target_quantity: string;
  pack_count: number;
  weight_per_pack: string | null;
  pack_label: string | null;
  expected_material_qty: string;
  material_used_qty: string | null;
  packed_qty_confirmed: string | null;
  instructions: string | null;
}

export interface PackingTask {
  id: string;
  task_code: string;
  packing_location_type: PackingLocationType;
  farmer_id: string | null;
  farmer_name: string | null;
  farmer_code: string | null;
  order_id: string | null;
  order_number: string | null;
  purchase_order_id: string | null;
  po_number: string | null;
  assigned_to_user_id: string | null;
  scheduled_date: string | null;
  status: PackingTaskStatus;
  packing_notes: string | null;
  cancellation_reason: string | null;
  materials_issued_at: string | null;
  packed_at: string | null;
  dispatched_at: string | null;
  created_at: string;
  updated_at: string;
  items: PackingTaskItem[];
}
