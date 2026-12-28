"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div role="alert">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="my-4 text-quiet">The page could not be loaded. Your documents are not affected.</p>
      <button onClick={reset} className="button-plain">
        Try again
      </button>
    </div>
  );
}
