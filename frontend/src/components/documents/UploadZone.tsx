import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FolderPlus,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  UploadCloud,
  X,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { UPLOAD_ACCEPT_ATTR } from "@/lib/constants";
import { invalidateDocumentQueries } from "@/lib/queries";
import { useAppStore } from "@/store/useAppStore";
import { Button, Select } from "@/components/ui/primitives";

interface UploadZoneProps {
  compact?: boolean;
  onUploaded?: () => void;
}

type UploadFeedback =
  | { kind: "success"; text: string }
  | { kind: "info"; text: string }
  | { kind: "error"; text: string; retryable: boolean }
  | null;

export const UploadZone: React.FC<UploadZoneProps> = ({ compact = false, onUploaded }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastFilesRef = useRef<File[]>([]);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [activeFileNames, setActiveFileNames] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<UploadFeedback>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [strategy, setStrategy] = useState("structure_aware");

  const qc = useQueryClient();
  const showToast = useAppStore((s) => s.showToast);

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    };
  }, []);

  const scheduleFeedbackClear = () => {
    if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    dismissTimerRef.current = setTimeout(() => setFeedback(null), 6000);
  };

  const uploadFiles = async (files: File[]) => {
    if (files.length === 0 || uploading) return;
    if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    lastFilesRef.current = files;
    setActiveFileNames(files.map((f) => f.name));
    setFeedback(null);
    setUploading(true);
    try {
      const res = await api.uploadDocuments(files, { chunking_strategy: strategy });
      const dupCount = res.uploaded.filter((u) => u.duplicate).length;
      const newCount = res.uploaded.length - dupCount;

      if (res.errors.length > 0) {
        const msg = `Could not add ${res.errors[0].filename}: ${res.errors[0].error}`;
        showToast(msg, "error");
        setFeedback({ kind: "error", text: msg, retryable: false });
      } else if (newCount > 0) {
        const msg = `Added ${newCount} document(s). Preparing them for questions now.`;
        showToast(msg, "success");
        setFeedback({ kind: "success", text: msg });
        scheduleFeedbackClear();
      } else if (dupCount > 0) {
        const msg = `${dupCount} file(s) already exist in My Documents — using the saved copy.`;
        showToast(msg, "info");
        setFeedback({ kind: "info", text: msg });
        scheduleFeedbackClear();
      }

      if (res.uploaded.length > 0) {
        invalidateDocumentQueries(qc);
        onUploaded?.();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not upload file. Please try again.";
      showToast(msg, "error");
      setFeedback({ kind: "error", text: msg, retryable: true });
    } finally {
      setUploading(false);
      setActiveFileNames([]);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    await uploadFiles(Array.from(fileList));
  };

  const previewLabel =
    activeFileNames.length === 1
      ? activeFileNames[0]
      : `${activeFileNames.length} files (${activeFileNames.slice(0, 2).join(", ")}${
          activeFileNames.length > 2 ? ", ..." : ""
        })`;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!uploading) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!uploading) void handleFiles(e.dataTransfer.files);
      }}
      onClick={() => {
        if (!uploading) inputRef.current?.click();
      }}
      aria-label="Add your documents by dropping files or choosing from your device"
      className={`relative overflow-hidden rounded-xl border-2 border-dashed transition-all duration-[var(--fs-duration-fast)] ease-[var(--fs-ease-out)] ${
        uploading
          ? "cursor-progress border-brand/50 bg-surface-elevated/80"
          : dragging
          ? "cursor-copy border-brand-bright bg-brand/10"
          : compact
          ? "cursor-pointer border-strong/70 bg-surface hover:border-brand/60 hover:bg-surface-hover/50"
          : "cursor-pointer border-brand/40 bg-surface-elevated/60 hover:border-brand-bright/70 hover:bg-surface-hover/60"
      } ${compact ? "p-4" : "p-4 sm:p-6"}`}
    >
      {/* Honest indeterminate bar shown ONLY while an actual upload request is in flight */}
      {uploading && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-brand/20"
        >
          <div className="fs-progress-bar h-full w-2/5 bg-brand-bright" />
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        multiple
        disabled={uploading}
        className="hidden"
        onChange={(e) => void handleFiles(e.target.files)}
        accept={UPLOAD_ACCEPT_ATTR}
      />

      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-start gap-4 md:items-center">
          <div
            aria-hidden="true"
            className={`flex shrink-0 items-center justify-center rounded-xl border transition-transform duration-[var(--fs-duration-fast)] ease-[var(--fs-ease-out)] ${
              dragging
                ? "scale-105 border-brand-bright bg-brand/20 text-brand-bright"
                : "border-brand/35 bg-brand/15 text-brand-bright"
            } ${compact ? "h-10 w-10" : "h-12 w-12"}`}
          >
            {uploading ? (
              <Loader2 className={compact ? "h-5 w-5 animate-spin" : "h-6 w-6 animate-spin"} />
            ) : (
              <UploadCloud className={compact ? "h-5 w-5" : "h-6 w-6"} />
            )}
          </div>
          <div className="min-w-0">
            <p className={`text-text-primary ${compact ? "fs-body font-semibold" : "fs-h3"}`}>
              {uploading
                ? "Uploading and preparing your files..."
                : dragging
                ? "Release to upload your documents"
                : "Drop your documents here to upload"}
            </p>
            <p className="fs-small mt-1 text-text-muted">
              {uploading && activeFileNames.length > 0
                ? previewLabel
                : "PDF, Word, Excel, CSV, PowerPoint, web pages, notes, and scanned images · Up to 50 MB each."}
            </p>
          </div>
        </div>

        <div
          className="flex shrink-0 flex-wrap items-center gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            type="button"
            variant={compact ? "secondary" : "primary"}
            size={compact ? "sm" : "md"}
            loading={uploading}
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {!uploading && <FolderPlus className="h-4 w-4" aria-hidden="true" />}
            {uploading ? "Uploading..." : "Choose Files"}
          </Button>

          <button
            type="button"
            disabled={uploading}
            onClick={() => setShowAdvanced((v) => !v)}
            className="fs-press inline-flex h-8 items-center gap-1.5 rounded-lg border border-subtle bg-canvas/80 px-2.5 text-xs font-medium text-text-muted hover:border-strong hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright disabled:pointer-events-none disabled:opacity-45"
            title="Optional: choose how documents are split into searchable sections"
            aria-expanded={showAdvanced}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            {showAdvanced ? "Hide Options" : "Advanced"}
          </button>
        </div>
      </div>

      {/* Inline Real Upload Result / Error Feedback + Retry */}
      {feedback && !uploading && (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          onClick={(e) => e.stopPropagation()}
          className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
            feedback.kind === "error"
              ? "border-danger/40 bg-danger/10 text-danger-text"
              : feedback.kind === "success"
              ? "border-success/40 bg-success/10 text-success-text"
              : "border-info/40 bg-info/10 text-info-text"
          }`}
        >
          <span className="inline-flex min-w-0 items-center gap-2">
            {feedback.kind === "error" ? (
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="break-words">{feedback.text}</span>
          </span>
          <div className="flex shrink-0 items-center gap-2">
            {feedback.kind === "error" && feedback.retryable && lastFilesRef.current.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void uploadFiles(lastFilesRef.current)}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry Upload
              </Button>
            )}
            <button
              type="button"
              aria-label="Dismiss upload message"
              onClick={() => setFeedback(null)}
              className="fs-press rounded p-1 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {showAdvanced && (
        <div
          className="mt-4 flex flex-wrap items-center gap-4 border-t border-subtle/80 pt-4"
          onClick={(e) => e.stopPropagation()}
        >
          <label htmlFor="upload-chunk-strategy" className="fs-label text-text-secondary">
            Splitting method:
          </label>
          <Select
            id="upload-chunk-strategy"
            aria-label="Document splitting method"
            value={strategy}
            onChange={(e) => setStrategy(e.target.value)}
            className="h-8 text-xs"
          >
            <option value="structure_aware">Smart Sections (Recommended)</option>
            <option value="heading_based">By Headings</option>
            <option value="recursive">Balanced Paragraphs</option>
            <option value="semantic">By Topic Shifts</option>
            <option value="fixed_size">Equal-Size Blocks</option>
          </Select>
          <span className="fs-caption text-text-muted">Applies to files added in this upload.</span>
        </div>
      )}
    </div>
  );
};
