interface ReplyBody {
  text: string;
  sources: Array<{ title: string; location: string; excerpt?: string }>;
}

export type Reply = ReplyBody & (
  | { kind: "answer" | "locate" | "clarify" | "unknown" | "safety"; mode?: never }
  | { kind: "answer"; mode: "synthesis"; local?: ReplyBody }
);
