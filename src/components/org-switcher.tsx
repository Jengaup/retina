"use client";
import { useTransition } from "react";
import { NativeSelect } from "@/components/ui/input";
import { switchOrganization } from "@/app/(app)/actions";

export function OrgSwitcher({ orgs, activeId }: { orgs: { id: string; name: string }[]; activeId: string }) {
  const [pending, start] = useTransition();
  if (orgs.length < 2) return null;
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="sr-only">Organización activa</span>
      <NativeSelect
        value={activeId}
        disabled={pending}
        onChange={(e) => start(() => switchOrganization(e.target.value))}
        className="min-h-10 py-1 text-sm"
      >
        {orgs.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}
