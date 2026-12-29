export function Logo() {
  return (
    <svg aria-hidden width="26" height="26" viewBox="0 0 26 26" className="shrink-0">
      <rect width="26" height="26" rx="7" className="fill-accent" />
      <path
        d="M7.5 8.2a1.7 1.7 0 0 1 1.7-1.7h7.6a1.7 1.7 0 0 1 1.7 1.7v6.6a1.7 1.7 0 0 1-1.7 1.7h-4.3l-3.3 3v-3a1.7 1.7 0 0 1-1.7-1.7z"
        fill="#fff"
      />
      <path d="M10.2 10h5.6M10.2 13h3.6" className="stroke-accent" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="flex items-center gap-2.5 text-[0.9375rem] font-semibold tracking-tight whitespace-nowrap">
      <Logo />
      Talk to Docs
    </span>
  );
}
