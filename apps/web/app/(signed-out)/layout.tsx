import { Brand } from "@/components/brand";
import { ThemeButton } from "@/components/theme-switch";

export default function SignedOutLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="relative grid min-h-dvh place-items-center px-4 py-12">
      <div className="absolute top-3 right-3">
        <ThemeButton />
      </div>
      <div className="card w-full max-w-95 p-6 shadow-over wide:p-8">
        <div className="mb-6">
          <Brand />
        </div>
        {children}
      </div>
    </main>
  );
}
