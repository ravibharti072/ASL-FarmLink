"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Camera,
  Download,
  Eye,
  FileText,
  ImageIcon,
  Trash2,
  Upload,
} from "lucide-react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import {
  DOCUMENT_TYPE_LABELS,
  documentsService,
  type DocumentEntityType,
  type DocumentItem,
  type DocumentType,
} from "@/services/documents.service";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ACCEPT_TYPES = ".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface DocumentsPanelProps {
  entityType: DocumentEntityType;
  entityId: string;
  title?: string;
  description?: string;
  allowedDocTypes: DocumentType[];
  defaultDocType: DocumentType;
  canUpload: boolean;
  canDelete?: boolean;
  variant?: "card" | "compact";
}

export function DocumentsPanel({
  entityType,
  entityId,
  title = "KYC Documents",
  description = "JPEG, PNG, WebP, or PDF up to 5 MB.",
  allowedDocTypes,
  defaultDocType,
  canUpload,
  canDelete = canUpload,
  variant = "card",
}: DocumentsPanelProps) {
  const qc = useQueryClient();
  const { notify } = useToast();
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [docType, setDocType] = React.useState<DocumentType>(defaultDocType);
  const [previewDoc, setPreviewDoc] = React.useState<DocumentItem | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<DocumentItem | null>(null);

  const queryKey = React.useMemo(
    () => ["documents", entityType, entityId],
    [entityType, entityId],
  );

  const docsQuery = useQuery({
    queryKey,
    queryFn: () => documentsService.list(entityType, entityId),
  });

  const uploadMut = useMutation({
    mutationFn: (file: File) =>
      documentsService.upload({
        entityType,
        entityId,
        docType,
        file,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey });
      notify({ title: "File uploaded", variant: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Upload failed", description: err.message, variant: "destructive" });
    },
  });

  const deleteMut = useMutation({
    mutationFn: (docId: string) => documentsService.remove(docId),
    onSuccess: () => {
      setDeleteTarget(null);
      void qc.invalidateQueries({ queryKey });
      notify({ title: "Document deleted", variant: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Delete failed", description: err.message, variant: "destructive" });
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      notify({
        title: "File too large",
        description: "Maximum allowed size is 5 MB.",
        variant: "destructive",
      });
      return;
    }
    uploadMut.mutate(file);
  };

  const docs = docsQuery.data ?? [];
  const fileInput = (
    <input
      ref={inputRef}
      type="file"
      accept={ACCEPT_TYPES}
      capture={variant === "compact" ? "environment" : undefined}
      onChange={handleFileChange}
      className="hidden"
    />
  );

  const previewModal = (
    <Dialog open={previewDoc !== null} onOpenChange={(open) => !open && setPreviewDoc(null)}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="truncate">{previewDoc?.original_filename}</DialogTitle>
          <DialogDescription>
            {previewDoc ? DOCUMENT_TYPE_LABELS[previewDoc.doc_type] : ""}
          </DialogDescription>
        </DialogHeader>
        {previewDoc ? (
          <div className="flex max-h-[70vh] items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/30 p-2">
            <img
              src={documentsService.downloadUrl(previewDoc.id, true)}
              alt={previewDoc.original_filename}
              className="max-h-[65vh] w-auto rounded object-contain"
            />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );

  const confirmDeleteModal = (
    <ConfirmDialog
      open={deleteTarget !== null}
      onOpenChange={(open) => !open && setDeleteTarget(null)}
      title="Delete document?"
      description={`This will remove "${deleteTarget?.original_filename ?? ""}" permanently.`}
      variant="destructive"
      onConfirm={() => {
        if (deleteTarget) deleteMut.mutate(deleteTarget.id);
      }}
    />
  );

  if (variant === "compact") {
    return (
      <div className="space-y-2 rounded-lg border border-border/70 bg-muted/20 p-2.5">
        {fileInput}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
            <Camera className="h-3.5 w-3.5 text-primary" />
            POD Photos ({docs.length})
          </span>
          {canUpload ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={uploadMut.isPending}
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              {uploadMut.isPending ? "Uploading..." : "Upload Photo"}
            </Button>
          ) : null}
        </div>
        {docs.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {docs.map((doc) => {
              const isImage = doc.content_type.startsWith("image/");
              return (
                <div
                  key={doc.id}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-[11px]"
                >
                  {isImage ? (
                    <ImageIcon className="h-3 w-3 text-primary" />
                  ) : (
                    <FileText className="h-3 w-3 text-muted-foreground" />
                  )}
                  <span className="max-w-[140px] truncate">{doc.original_filename}</span>
                  {isImage ? (
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={() => setPreviewDoc(doc)}
                      aria-label={`Preview ${doc.original_filename}`}
                    >
                      <Eye className="h-3 w-3" />
                    </button>
                  ) : null}
                  <a
                    href={documentsService.downloadUrl(doc.id, false)}
                    className="text-muted-foreground hover:text-foreground"
                    aria-label={`Download ${doc.original_filename}`}
                  >
                    <Download className="h-3 w-3" />
                  </a>
                  {canDelete ? (
                    <button
                      type="button"
                      className="text-destructive hover:opacity-80"
                      onClick={() => setDeleteTarget(doc)}
                      aria-label={`Delete ${doc.original_filename}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
        {previewModal}
        {confirmDeleteModal}
      </div>
    );
  }

  return (
    <Card className="overflow-hidden rounded-2xl shadow-sm">
      {fileInput}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FileText className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-[15px] font-bold text-foreground">{title}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
          </div>
        </div>
        {canUpload ? (
          <div className="flex flex-wrap items-center gap-2">
            {allowedDocTypes.length > 1 ? (
              <Select value={docType} onValueChange={(v) => setDocType(v as DocumentType)}>
                <SelectTrigger className="h-9 w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {allowedDocTypes.map((type) => (
                    <SelectItem key={type} value={type}>
                      {DOCUMENT_TYPE_LABELS[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            <Button
              type="button"
              size="sm"
              disabled={uploadMut.isPending}
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              {uploadMut.isPending ? "Uploading..." : "Upload Document"}
            </Button>
          </div>
        ) : null}
      </div>
      <CardContent className="p-0">
        {docsQuery.isLoading ? (
          <p className="px-5 py-6 text-center text-xs text-muted-foreground">
            Loading documents...
          </p>
        ) : docs.length === 0 ? (
          <p className="px-5 py-6 text-center text-xs text-muted-foreground">
            No documents uploaded yet.
          </p>
        ) : (
          <div className="divide-y divide-border/70">
            {docs.map((doc) => {
              const isImage = doc.content_type.startsWith("image/");
              return (
                <div
                  key={doc.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {isImage ? (
                      <ImageIcon className="h-4 w-4 shrink-0 text-primary" />
                    ) : (
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">
                        {doc.original_filename}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <StatusBadge variant="neutral">
                          {DOCUMENT_TYPE_LABELS[doc.doc_type]}
                        </StatusBadge>
                        <span>{formatFileSize(doc.file_size)}</span>
                        <span>
                          {new Date(doc.created_at).toLocaleDateString("en-IN", {
                            timeZone: "Asia/Kolkata",
                          })}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isImage ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setPreviewDoc(doc)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Preview
                      </Button>
                    ) : null}
                    <Button type="button" size="sm" variant="outline" asChild>
                      <a href={documentsService.downloadUrl(doc.id, false)}>
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </a>
                    </Button>
                    {canDelete ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => setDeleteTarget(doc)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
      {previewModal}
      {confirmDeleteModal}
    </Card>
  );
}
