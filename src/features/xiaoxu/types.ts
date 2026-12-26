export interface Reply {
  kind: "answer" | "locate" | "clarify" | "unknown" | "safety";
  text: string;
  sources: Array<{ title: string; location: string; excerpt?: string }>;
}
