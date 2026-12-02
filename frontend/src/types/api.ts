export type OcrStatus =
  | "idle"
  | "queued"
  | "running"
  | "completed"
  | "cancelled"
  | "interrupted"
  | "failed";

export interface DocumentInfo {
  id: string;
  session_id: string;
  filename: string;
  size_bytes: number;
  total_pages: number;
  text_pages: number;
  scanned_pages: number;
  ocr_status: OcrStatus;
  processed_pages: number;
  ocr_pages_done: number;
  ocr_error: string | null;
  has_ocr_pdf: boolean;
  estimated_remaining_seconds: number | null;
  created_at: string;
  updated_at: string;
}

export interface OcrOptions {
  forceOcr?: boolean;
  startPage?: number;
  endPage?: number;
}

export interface SplitPart {
  part_index: number;
  start_page: number;
  end_page: number;
  pdf_filename: string;
  txt_filename: string;
  pdf_size_bytes: number;
  txt_size_bytes: number;
}

export interface SessionState {
  token?: string;
  expires_at: string | null;
  document: DocumentInfo | null;
  documents?: DocumentInfo[];
  splits: SplitPart[];
}

export interface SplitPayload {
  mode: "blocks" | "ranges";
  block_size?: number;
  ranges?: string;
}
