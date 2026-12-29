export type SummarizerTab = "summarize" | "explain" | "extract";

export type SummarizerExportType = "summary" | "explain" | "extract";

/** Maps SummarizerPage tab state to valid backend ExportRequest.export_type values. */
export function getSummarizerExportType(tab: SummarizerTab): SummarizerExportType {
  if (tab === "summarize") return "summary";
  return tab;
}

export interface DocumentFormatOption {
  /** Canonical normalized file_type stored by backend extract_extension(). */
  value: string;
  label: string;
}

/**
 * Raw upload extensions accepted by backend/app/core/security.py SUPPORTED_EXTENSIONS.
 * Note: .markdown -> md, .htm -> html, and .tif -> tiff after backend normalization.
 */
export const UPLOAD_SUPPORTED_EXTENSIONS = [
  "pdf",
  "docx",
  "doc",
  "txt",
  "md",
  "markdown",
  "rtf",
  "odt",
  "epub",
  "csv",
  "xlsx",
  "xls",
  "pptx",
  "ppt",
  "json",
  "xml",
  "html",
  "htm",
  "png",
  "jpg",
  "jpeg",
  "tiff",
  "tif",
  "webp",
] as const;

export const UPLOAD_ACCEPT_ATTR = UPLOAD_SUPPORTED_EXTENSIONS.map((ext) => `.${ext}`).join(",");

/** Canonical filterable file_type values stored by the backend database. */
export const DOCUMENT_FORMAT_FILTERS: DocumentFormatOption[] = [
  { value: "pdf", label: "PDF" },
  { value: "docx", label: "Word (DOCX)" },
  { value: "doc", label: "Word (DOC)" },
  { value: "odt", label: "OpenDocument (ODT)" },
  { value: "rtf", label: "Rich Text (RTF)" },
  { value: "epub", label: "eBook (EPUB)" },
  { value: "xlsx", label: "Excel (XLSX)" },
  { value: "xls", label: "Excel (XLS)" },
  { value: "csv", label: "Spreadsheet (CSV)" },
  { value: "pptx", label: "Slides (PPTX)" },
  { value: "ppt", label: "Slides (PPT)" },
  { value: "md", label: "Markdown (MD)" },
  { value: "txt", label: "Plain Text (TXT)" },
  { value: "html", label: "Web Page (HTML)" },
  { value: "json", label: "JSON Data" },
  { value: "xml", label: "XML Data" },
  { value: "png", label: "Image (PNG)" },
  { value: "jpg", label: "Image (JPG)" },
  { value: "jpeg", label: "Image (JPEG)" },
  { value: "tiff", label: "Image (TIFF)" },
  { value: "webp", label: "Image (WebP)" },
];
