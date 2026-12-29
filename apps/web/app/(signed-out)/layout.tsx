import { Brand } from "@/components/brand";

export default function SignedOutLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-12">
      <div className="card w-full max-w-95 p-6 shadow-over wide:p-8">
        <div className="mb-6">
          <Brand />
        </div>
        {children}
      </div>
    </main>
  );
}
