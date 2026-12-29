export interface AuthUser {
  id: string;
  email: string;
  display_name: string;
  role: string;
  is_active: boolean;
  created_at: string;
}

export interface AuthResponse {
  user: AuthUser;
  access_token: string;
  refresh_token: string;
  csrf_token: string;
  token_type: string;
}

export interface DocumentMetadata {
  title?: string | null;
  author?: string | null;
  ocr_used: boolean;
  sheets: string[];
  top_keywords: Array<{ keyword: string; count: number }>;
  topics: string[];
  structure_outline: Array<{
    heading: string;
    page_number?: number | null;
    slide_number?: number | null;
    sheet_name?: string | null;
  }>;
  extracted_tables: Array<{
    page_number?: number;
    slide_number?: number;
    sheet_name?: string;
    headers?: string[];
    rows: string[][];
  }>;
  extra_meta: Record<string, unknown>;
}

export interface DocumentItem {
  id: string;
  filename: string;
  original_filename: string;
  file_type: string;
  file_size: number;
  sha256_hash: string;
  status: "pending" | "processing" | "indexed" | "failed" | string;
  error_message?: string | null;
  page_count: number;
  word_count: number;
  char_count: number;
  section_count: number;
  table_count: number;
  chunk_count: number;
  chunking_strategy: string;
  chunk_size: number;
  chunk_overlap: number;
  created_at: string;
  updated_at: string;
  metadata_record?: DocumentMetadata | null;
}

export interface DocumentChunk {
  id: string;
  document_id: string;
  chunk_index: number;
  text: string;
  page_number?: number | null;
  slide_number?: number | null;
  sheet_name?: string | null;
  row_range?: string | null;
  section_heading?: string | null;
  char_start: number;
  char_end: number;
  token_count: number;
}

export interface Citation {
  id?: string;
  document_id?: string | null;
  chunk_id: string;
  citation_label: string;
  citation_tag: string;
  filename: string;
  file_type: string;
  page_number?: number | null;
  slide_number?: number | null;
  sheet_name?: string | null;
  row_range?: string | null;
  section_heading?: string | null;
  quoted_passage: string;
  char_start: number;
  char_end: number;
  confidence: number;
  verified: boolean;
  verification_status?: "verified" | "unsupported" | "contradicted" | "not_checked";
  verification_reason?: string | null;
  verification_method?: string | null;
}

export interface Conversation {
  id: string;
  title: string;
  document_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  role: "user" | "assistant" | string;
  content: string;
  model_used?: string | null;
  rewritten_query?: string | null;
  verification_summary: Record<string, unknown>;
  created_at: string;
  citations: Citation[];
}

export interface IntelligenceResponse {
  title: string;
  mode: string;
  content: string;
  structured_data: Record<string, unknown>;
  citations: Citation[];
  model_used: string;
}

export interface ProviderStatus {
  name: string;
  configured: boolean;
  model: string;
  requires_api_key: boolean;
  env_var?: string | null;
}

export interface AppSettings {
  llm_provider: string;
  llm_model: string;
  retrieval_top_k: number;
  similarity_threshold: number;
  hybrid_alpha: number;
  reranker_enabled: boolean;
  chunking_strategy: string;
  chunk_size: number;
  chunk_overlap: number;
  providers: ProviderStatus[];
  active_provider: string;
  ocr_available: boolean;
  database_backend: string;
  qdrant_mode: string;
  celery_enabled: boolean;
}

export interface ExportRecord {
  id: string;
  title: string;
  export_type: string;
  format: string;
  file_size: number;
  download_url: string;
  created_at: string;
}
