interface Position {
  title: string;
  location: string;
}

interface ReplyBody {
  text: string;
  sources: Array<Position & { excerpt?: string }>;
}

export type SearchMode = "cloud" | "library";
export type AskOptions = { mode: SearchMode } | { local: { action: "total"; ranges: string[]; meals: []; nutrients: string[] } };

export type Reply = ReplyBody & { local?: ReplyBody; positions?: Position[] } & (
  | { kind: "answer" | "locate" | "clarify" | "unknown" | "safety" | "library"; mode?: never }
  | { kind: "guidance"; mode?: never; sources: [] }
  | { kind: "answer"; mode: "synthesis" }
  | { kind: "answer"; mode: "model"; guidance?: string }
);
