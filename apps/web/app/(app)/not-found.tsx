import Link from "next/link";

export default function NotFound() {
  return (
    <div className="scroll-page">
      <h1 className="page-title">Not found</h1>
      <p className="mt-1 mb-4 text-quiet">It may have been deleted, or the link may be wrong.</p>
      <Link href="/data-store" className="button-plain">
        Go to the data store
      </Link>
    </div>
  );
}
