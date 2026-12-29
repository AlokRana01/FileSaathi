import React, { useRef, useState } from "react";
import { UploadCloud, Loader2, SlidersHorizontal } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { invalidateDocumentQueries } from "@/lib/queries";
import { useAppStore } from "@/store/useAppStore";
import { Select } from "@/components/ui/primitives";

interface UploadZoneProps {
  compact?: boolean;
  onUploaded?: () => void;
}

export const UploadZone: React.FC<UploadZoneProps> = ({ compact = false, onUploaded }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [strategy, setStrategy] = useState("structure_aware");
  const qc = useQueryClient();
  const showToast = useAppStore((s) => s.showToast);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setUploading(true);
    try {
      const res = await api.uploadDocuments(files, { chunking_strategy: strategy });
      const dupCount = res.uploaded.filter((u) => u.duplicate).length;
      const newCount = res.uploaded.length - dupCount;
      if (newCount > 0) {
        showToast(`Added ${newCount} document(s). Preparing them for questions now.`, "success");
      } else if (dupCount > 0) {
        showToast(`${dupCount} file(s) already exist in My Documents — using the saved copy.`, "info");
      }
      if (res.errors.length > 0) {
        showToast(`Could not add ${res.errors[0].filename}: ${res.errors[0].error}`, "error");
      }
      invalidateDocumentQueries(qc);
      onUploaded?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not upload file. Please try again.", "error");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void handleFiles(e.dataTransfer.files);
      }}
      onClick={() => inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      aria-label="Add your documents by clicking or dropping files"
      className={`cursor-pointer rounded-xl border-2 border-dashed transition-colors focus:outline-none focus:ring-2 focus:ring-[#6366F1]/50 ${
        dragging
          ? "border-[#6366F1] bg-[#6366F1]/10"
          : "border-slate-700/80 bg-[#141821] hover:border-[#6366F1]/60 hover:bg-[#1B2230]/60"
      } ${compact ? "p-4" : "p-5"}`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => void handleFiles(e.target.files)}
        accept=".pdf,.docx,.doc,.txt,.md,.rtf,.odt,.epub,.csv,.xlsx,.xls,.pptx,.ppt,.json,.xml,.html,.htm,.png,.jpg,.jpeg,.tiff,.tif,.webp"
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#6366F1]/15 text-[#6366F1]">
            {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <UploadCloud className="h-5 w-5" />}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#F8FAFC]">
              {uploading ? "Reading and preparing your files..." : "Add your documents — drop files here or click to browse"}
            </p>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Works with PDFs, Word, Excel, CSV, PowerPoint, web pages, notes, and scanned images (up to 50 MB each).
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#0B0D12] px-2.5 py-1.5 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
            title="Optional: choose how documents are split into searchable sections"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {showAdvanced ? "Hide Options" : "Advanced"}
          </button>

          {showAdvanced && (
            <Select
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
          )}
        </div>
      </div>
    </div>
  );
};
