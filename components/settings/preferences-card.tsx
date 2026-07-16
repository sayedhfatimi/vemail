"use client";

import { useMutation, useQuery } from "convex/react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SelectField } from "@/components/select-field";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { api } from "@/convex/_generated/api";
import { errMessage } from "@/lib/errors-client";

export function PreferencesCard() {
  const profile = useQuery(api.profiles.getMine);
  const update = useMutation(api.profiles.updateSettings);
  const { theme, setTheme } = useTheme();

  const [displayName, setDisplayName] = useState("");
  const [undoSeconds, setUndoSeconds] = useState(10);
  const [blockRemote, setBlockRemote] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (profile && !loaded) {
      setDisplayName(profile.displayName ?? "");
      setUndoSeconds(profile.settings?.undoSendSeconds ?? 10);
      setBlockRemote(profile.settings?.blockRemoteImages ?? true);
      setLoaded(true);
    }
  }, [profile, loaded]);

  async function save() {
    setBusy(true);
    try {
      await update({
        displayName: displayName.trim() || undefined,
        settings: {
          undoSendSeconds: Math.min(30, Math.max(0, undoSeconds)),
          blockRemoteImages: blockRemote,
          theme: theme ?? "system",
        },
      });
      toast.success("Preferences saved");
    } catch (err) {
      toast.error(errMessage(err, "Could not save preferences"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Preferences</CardTitle>
        <CardDescription>
          Your display name, theme, and mail behavior.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="display-name">Display name</Label>
          <Input
            id="display-name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="theme">Theme</Label>
          <SelectField
            id="theme"
            value={theme ?? "system"}
            onValueChange={setTheme}
            options={[
              { value: "system", label: "System" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="undo">Undo-send window (seconds)</Label>
          <Input
            id="undo"
            type="number"
            min={0}
            max={30}
            value={undoSeconds}
            onChange={(e) => setUndoSeconds(Number(e.target.value))}
            className="w-24"
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="block-remote" className="font-normal">
            Block remote images by default (privacy)
          </Label>
          <Switch
            id="block-remote"
            checked={blockRemote}
            onCheckedChange={setBlockRemote}
          />
        </div>

        <Button onClick={save} disabled={busy || !loaded}>
          Save preferences
        </Button>
      </CardContent>
    </Card>
  );
}
