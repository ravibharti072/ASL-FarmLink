import { apiClient } from "@/services/api-client";
import type { HealthResponse, ReadinessResponse } from "@/types/api";

export const healthService = {
  getLiveness: () => apiClient.get<HealthResponse>("/health"),
  getReadiness: () => apiClient.get<ReadinessResponse>("/ready"),
};
