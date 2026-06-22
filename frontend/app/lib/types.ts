export interface Chunk {
  score: number;
  page: number;
  text: string;
  source: string;
}

export interface AskResponse {
  answer: string;
  sources: number[];
  chunks: Chunk[];
}

export interface UploadResult {
  filename: string;
  chunks_stored: number;
}

export interface DocumentItem {
  source: string;
  chunks: number;
  pages: number;
}
