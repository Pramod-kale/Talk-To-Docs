import Link from "next/link";

export default function NotFound() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Document not found</h1>
      <p className="my-4 text-quiet">It may have been deleted, or the link may be wrong.</p>
      <Link href="/library" className="button-plain">
        Back to the library
      </Link>
    </>
  );
}
