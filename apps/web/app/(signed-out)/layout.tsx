export default function SignedOutLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-12">
      <p className="mb-8 font-medium text-quiet">Chat with your documents</p>
      {children}
    </main>
  );
}
