import type { ReactNode } from "react";

/** Line icons on one 24 px grid, so that they all look alike. */
const icon = (paths: ReactNode, standardSize = 16) =>
  function Icon({ size = standardSize }: { size?: number }) {
    return (
      <svg
        aria-hidden
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="shrink-0"
      >
        {paths}
      </svg>
    );
  };

export const MenuIcon = icon(<path d="M4 7h16M4 12h16M4 17h16" />, 20);
export const CloseIcon = icon(<path d="m6 6 12 12M18 6 6 18" />);
export const SidebarIcon = icon(
  <>
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <path d="M9 4v16" />
  </>,
  18,
);
export const FileIcon = icon(
  <>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5M9 13h6M9 17h4" />
  </>,
  18,
);
export const DataStoreIcon = icon(
  <>
    <ellipse cx="12" cy="5.5" rx="8" ry="2.8" />
    <path d="M4 5.5v13c0 1.5 3.6 2.8 8 2.8s8-1.3 8-2.8v-13M4 12c0 1.5 3.6 2.8 8 2.8s8-1.3 8-2.8" />
  </>,
);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);
export const UploadIcon = icon(<path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />);
export const SendIcon = icon(<path d="M12 19V5M6 11l6-6 6 6" />);
export const ReplyIcon = icon(<path d="M9 6 4 11l5 5M4.5 11H15a5 5 0 0 1 5 5v2" />);
export const TrashIcon = icon(<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />);
export const ModelsIcon = icon(
  <>
    <rect x="6" y="6" width="12" height="12" rx="2" />
    <path d="M9 2.5V6M15 2.5V6M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5" />
  </>,
);
export const UserIcon = icon(
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c.6-4 3.8-6 8-6s7.4 2 8 6" />
  </>,
);
export const SignOutIcon = icon(<path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M15 8l4 4-4 4M19 12H9" />);
export const ChevronIcon = icon(<path d="m9 6 6 6-6 6" />, 14);
export const OpenIcon = icon(<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />);
export const BulletsIcon = icon(<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />);
export const NumbersIcon = icon(
  <path d="M10 6h10M10 12h10M10 18h10M4 4.5 5.2 4v4.5M3.8 14.3c.3-1.2 2.3-1 2.3.3 0 1-1.8 1.7-2.3 3h2.5" />,
);
export const WarningIcon = icon(<path d="M12 4 2.5 20h19zM12 10v4.5M12 17.3h.01" />);
export const SunIcon = icon(
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  </>,
  18,
);
export const MoonIcon = icon(<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />, 18);
