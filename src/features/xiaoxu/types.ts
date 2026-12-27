interface ReplyBody {
  text: string;
  sources: Array<{ title: string; location: string; excerpt?: string }>;
}

// A previous question is always plain text. Only an explicit option can select cloud mode.
export type AskOptions = string | { mode: "cloud" };

export type Reply = ReplyBody & { local?: ReplyBody } & (
  | { kind: "answer" | "locate" | "clarify" | "unknown" | "safety" | "chat"; mode?: never }
  | { kind: "answer"; mode: "synthesis" | "model" }
);
