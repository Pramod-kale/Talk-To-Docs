import { BarTitle, PageBar } from "@/components/shell";
import { SettingsLink } from "./settings-link";

export default function SettingsLayout({ children }: LayoutProps<"/settings">) {
  return (
    <>
      <PageBar>
        <BarTitle>Settings</BarTitle>
      </PageBar>
      <div className="scroll-page">
        <div className="mx-auto max-w-240">
          <h1 className="page-title">Settings</h1>
          <div className="mt-6 flex flex-col gap-x-10 gap-y-6 wide:flex-row">
            <nav aria-label="Settings" className="flex shrink-0 gap-1 wide:w-45 wide:flex-col">
              <SettingsLink href="/settings/models">Models</SettingsLink>
              <SettingsLink href="/settings/data-store">Data store</SettingsLink>
              <SettingsLink href="/settings/profile">Profile</SettingsLink>
            </nav>
            <div className="min-w-0 flex-1 space-y-4">{children}</div>
          </div>
        </div>
      </div>
    </>
  );
}
