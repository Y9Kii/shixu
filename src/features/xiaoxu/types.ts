interface ReplyBody {
  text: string;
  sources: Array<{ title: string; location: string; excerpt?: string }>;
}

export type SearchMode = "cloud" | "library";
// A previous question is only used for local follow-ups, never sent to a service.
export type AskOptions = string | { mode: SearchMode; previous?: string };

export type Reply = ReplyBody & { local?: ReplyBody } & (
  | { kind: "answer" | "locate" | "clarify" | "unknown" | "safety" | "library"; mode?: never }
  | { kind: "answer"; mode: "synthesis" | "model" }
);
