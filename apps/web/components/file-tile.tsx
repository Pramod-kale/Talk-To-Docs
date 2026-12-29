import type { DocumentSummary } from "@/lib/documents";
import { FileIcon } from "./icons";

const color: Record<DocumentSummary["kind"], string> = { pdf: "text-pdf", docx: "text-accent-ink", text: "text-quiet" };

export function FileTile({ kind }: { kind: DocumentSummary["kind"] }) {
  return (
    <span className={`grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-sheet ${color[kind]}`}>
      <FileIcon />
    </span>
  );
}
