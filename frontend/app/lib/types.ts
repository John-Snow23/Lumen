export interface Chunk {
  score: number;
  page: number;
  text: string;
  source: string;
}

/** One labelled piece of the user message. All parts joined = the exact message. */
export type PromptPart =
  | { type: "frame"; text: string }
  | { type: "chunk"; text: string; chunk: number }
  | { type: "question"; text: string };

export interface AskResponse {
  status: "answered" | "below_threshold" | "no_api_key";
  answer: string | null;
  sources: { source: string; page: number }[];
  chunks: Chunk[];
  threshold: number;
  system_prompt: string | null;
  prompt_parts: PromptPart[] | null;
  model: string | null;
  usage: { input_tokens: number; output_tokens: number } | null;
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
