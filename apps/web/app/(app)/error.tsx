"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div role="alert" className="scroll-page">
      <h1 className="page-title">Something went wrong</h1>
      <p className="mt-1 mb-4 text-quiet">The page could not be loaded. Your documents are not affected.</p>
      <button onClick={reset} className="button-plain">
        Try again
      </button>
    </div>
  );
}
