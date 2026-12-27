/** Text colour for a cosine distance (lower = more similar). */
export function scoreClass(score: number): string {
  if (score < 0.45) return "text-emerald-400";
  if (score <= 0.65) return "text-amber-400";
  return "text-red-400";
}
