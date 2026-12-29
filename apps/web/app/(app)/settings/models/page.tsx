import type { Metadata } from "next";
import { api } from "@/lib/api";

export const metadata: Metadata = { title: "Models" };

export default async function ModelsPage() {
  const { writer, reviewer, reader } = await api<{ writer: string; reviewer: string; reader: string }>("/models");
  return (
    <>
      <p className="max-w-150 text-quiet">
        Two models work on every answer. They run locally, so no document is sent to an outside service and there is
        nothing to pay.
      </p>
      <div className="card divide-y divide-line">
        <Role name="Worker model" job="Writes the answer." model={writer} />
        <Role name="Reviewer model" job="Checks every sentence against its source." model={reviewer} />
        <Role name="Reader model" job="Reads scanned pages." model={reader} />
        <p className="rounded-b-xl bg-subtle px-5 py-3.5 text-[0.8125rem] text-quiet">
          The models are chosen in the file .env. A change there counts after the app is started again.
        </p>
      </div>
    </>
  );
}

function Role({ name, job, model }: { name: string; job: string; model: string }) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 p-5">
      <div className="flex-[1_1_240px]">
        <h2 className="section-title">{name}</h2>
        <p className="mt-0.5 text-quiet">{job}</p>
      </div>
      <p className="control flex w-60 max-w-full items-center justify-between gap-3 rounded-lg border border-line bg-subtle px-3">
        <span className="min-w-0 truncate font-medium" title={model}>
          {model}
        </span>
        <span className="text-[0.8125rem] text-quiet">Local</span>
      </p>
    </section>
  );
}
