import { SettingsTabs } from "@/components/settings/settings-tabs";

export default function SettingsPage() {
  return (
    <div className="space-y-4">
      <h1 className="font-semibold text-xl">Settings</h1>
      <SettingsTabs />
    </div>
  );
}
