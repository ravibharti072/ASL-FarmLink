import { getApiBaseUrl } from "@/config/env";
import { ApiClientError, apiClient } from "@/services/api-client";

export type DocumentEntityType = "farmer" | "customer" | "delivery_stop";

export type DocumentType =
  | "pod_photo"
  | "fssai"
  | "gst_certificate"
  | "pan"
  | "aadhaar"
  | "bank_proof"
  | "other";

export interface DocumentItem {
  id: string;
  entity_type: DocumentEntityType;
  entity_id: string;
  doc_type: DocumentType;
  original_filename: string;
  content_type: string;
  file_size: number;
  sha256_checksum: string;
  storage_backend: string;
  notes: string | null;
  uploaded_by_user_id: string | null;
  created_at: string;
  download_url: string;
}

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  pod_photo: "POD Photo",
  fssai: "FSSAI Certificate",
  gst_certificate: "GST Certificate",
  pan: "PAN Card",
  aadhaar: "Aadhaar Card",
  bank_proof: "Bank Proof / Passbook",
  other: "Other Document",
};

function getCsrfCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith("asl_csrf_token="));
  if (!match) return null;
  try {
    return decodeURIComponent(match.split("=").slice(1).join("="));
  } catch {
    return null;
  }
}

export const documentsService = {
  list: (entityType: DocumentEntityType, entityId: string) => {
    const query = new URLSearchParams({
      entity_type: entityType,
      entity_id: entityId,
    });
    return apiClient.get<DocumentItem[]>(`/documents?${query.toString()}`);
  },

  upload: async (params: {
    entityType: DocumentEntityType;
    entityId: string;
    docType: DocumentType;
    file: File;
    notes?: string;
  }): Promise<DocumentItem> => {
    const query = new URLSearchParams({
      entity_type: params.entityType,
      entity_id: params.entityId,
      doc_type: params.docType,
      filename: params.file.name,
    });
    if (params.notes?.trim()) {
      query.set("notes", params.notes.trim());
    }
    const headers: Record<string, string> = {
      "Content-Type": params.file.type || "application/octet-stream",
      Accept: "application/json",
    };
    const csrf = getCsrfCookie();
    if (csrf) {
      headers["X-CSRF-Token"] = csrf;
    }

    const res = await fetch(`${getApiBaseUrl()}/documents/upload?${query.toString()}`, {
      method: "POST",
      credentials: "include",
      headers,
      body: params.file,
    });
    if (!res.ok) {
      let message = "Failed to upload file.";
      let code = "UPLOAD_ERROR";
      try {
        const body = (await res.json()) as {
          error?: { message?: string; code?: string };
        };
        if (body.error?.message) message = body.error.message;
        if (body.error?.code) code = body.error.code;
      } catch {
        // Use fallback message
      }
      throw new ApiClientError(message, { status: res.status, code });
    }
    return (await res.json()) as DocumentItem;
  },

  remove: (documentId: string) => apiClient.delete<void>(`/documents/${documentId}`),

  downloadUrl: (documentId: string, inline = false) =>
    `${getApiBaseUrl()}/documents/${documentId}/download${inline ? "?inline=true" : ""}`,
};
