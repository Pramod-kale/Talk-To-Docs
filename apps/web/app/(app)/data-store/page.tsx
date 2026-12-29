import type { Metadata } from "next";
import Link from "next/link";
import { FileTile } from "@/components/file-tile";
import { BarTitle, PageBar } from "@/components/shell";
import { UploadArea } from "@/components/upload-area";
import { api } from "@/lib/api";
import { countOf, day, type DocumentSummary, isWaiting, kindName, pageWord, statusText } from "@/lib/documents";

export const metadata: Metadata = { title: "Data store" };

export default async function DataStorePage() {
  const { documents } = await api<{ documents: DocumentSummary[] }>("/documents");
  const empty = documents.length === 0;
  return (
    <>
      <PageBar>
        <BarTitle>Data store</BarTitle>
      </PageBar>
      <div className={`scroll-page ${empty ? "flex flex-col pb-5 wide:pb-7" : ""}`}>
        <div className={empty ? "flex flex-1 flex-col" : "mx-auto max-w-260"}>
          <UploadArea empty={empty} />
          {!empty && <Documents documents={documents} />}
        </div>
      </div>
    </>
  );
}

const dot: Record<DocumentSummary["status"], string> = {
  queued: "bg-faint",
  reading: "bg-busy",
  ready: "bg-ok",
  failed: "bg-danger",
};

function Documents({ documents }: { documents: DocumentSummary[] }) {
  const heading = "border-b border-line bg-subtle px-4 py-2 text-left text-[0.8125rem] font-medium text-quiet";
  const onlyWide = "hidden wide:table-cell";
  return (
    <div className="card mt-5 overflow-hidden">
      <table className="w-full table-fixed border-separate border-spacing-0 [&_tr:last-child>*]:border-b-0">
        <thead>
          <tr className="[&>*]:!border-b">
            <th scope="col" className={`${heading} w-[58%] wide:w-[44%]`}>
              Document
            </th>
            <th scope="col" className={`${heading} ${onlyWide} w-[14%]`}>
              Length
            </th>
            <th scope="col" className={`${heading} ${onlyWide} w-[16%]`}>
              Added
            </th>
            <th scope="col" className={heading}>
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {documents.map((doc) => (
            <tr key={doc.id} className="hover:bg-subtle">
              <th scope="row" className="border-b border-line px-4 text-left font-normal">
                <Link href={`/documents/${doc.id}`} className="flex min-h-15 items-center gap-3 py-2.5">
                  <FileTile kind={doc.kind} />
                  <span className="min-w-0">
                    <span className="block font-medium break-words">{doc.name}</span>
                    <span className="block text-[0.8125rem] text-quiet">{kindName[doc.kind]}</span>
                  </span>
                </Link>
              </th>
              <td className={`${onlyWide} border-b border-line px-4 text-quiet`}>
                {doc.pageCount ? countOf(doc.pageCount, pageWord(doc)) : ""}
              </td>
              <td className={`${onlyWide} border-b border-line px-4 text-quiet`}>
                {day.format(new Date(doc.createdAt))}
              </td>
              <td className="border-b border-line px-4 py-2.5 max-wide:pl-0">
                <span className="inline-flex min-h-6 items-center gap-1.5 rounded-md border border-line bg-sheet px-2 py-0.5 text-[0.8125rem] font-medium">
                  <span aria-hidden className={`size-1.75 shrink-0 rounded-full ${dot[doc.status]}`} />
                  {statusText(doc)}
                </span>
                {isWaiting(doc) && (
                  <span aria-hidden className="mt-1.75 block h-1 max-w-45 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full bg-accent"
                      style={{ width: `${doc.pageCount ? (100 * doc.pagesRead) / doc.pageCount : 0}%` }}
                    />
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
