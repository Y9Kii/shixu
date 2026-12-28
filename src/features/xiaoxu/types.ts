interface Position {
  title: string;
  location: string;
}

interface ReplyBody {
  text: string;
  sources: Array<Position & { excerpt?: string }>;
}

export type SearchMode = "cloud" | "library";
// A previous question is only used for local follow-ups, never sent to a service.
export type AskOptions = string | { mode: SearchMode; previous?: string };

export type Reply = ReplyBody & { local?: ReplyBody; positions?: Position[] } & (
  | { kind: "answer" | "locate" | "clarify" | "unknown" | "safety" | "library"; mode?: never }
  | { kind: "guidance"; mode?: never; sources: [] }
  | { kind: "answer"; mode: "synthesis" }
  | { kind: "answer"; mode: "model"; guidance?: string }
);
