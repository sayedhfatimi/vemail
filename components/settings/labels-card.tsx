"use client";

import { useMutation, useQuery } from "convex/react";
import { X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/convex/_generated/api";
import { errMessage } from "@/lib/errors-client";

const COLORS = [
  "#3E5F8B",
  "#0EA5E9",
  "#10B981",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#EC4899",
];

export function LabelsCard() {
  const labels = useQuery(api.labels.listMine);
  const create = useMutation(api.labels.create);
  const remove = useMutation(api.labels.remove);
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [busy, setBusy] = useState(false);

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await create({ name, color });
      setName("");
    } catch (err) {
      toast.error(errMessage(err, "Could not create the label"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Labels</CardTitle>
        <CardDescription>
          Organize mail with colored labels. Apply them from a message.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={onAdd} className="flex items-end gap-2">
          <div className="flex-1 space-y-1.5">
            <label className="font-medium text-sm" htmlFor="label-name">
              Label name
            </label>
            <Input
              id="label-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Receipts"
              required
            />
          </div>
          <div className="flex items-center gap-1 pb-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                onClick={() => setColor(c)}
                className={`size-5 rounded-full ${color === c ? "ring-2 ring-ring ring-offset-1" : ""}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <Button type="submit" disabled={busy || !name}>
            Add
          </Button>
        </form>

        {labels && labels.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {labels.map((l) => (
              <span
                key={l._id}
                className="flex items-center gap-1 rounded-full px-2 py-0.5 text-xs"
                style={{ backgroundColor: `${l.color}22`, color: l.color }}
              >
                {l.name}
                <button
                  type="button"
                  title="Delete label"
                  onClick={async () => {
                    try {
                      await remove({ labelId: l._id });
                    } catch (err) {
                      toast.error(errMessage(err));
                    }
                  }}
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
