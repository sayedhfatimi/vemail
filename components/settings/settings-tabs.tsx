"use client";

import { useQuery } from "convex/react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/convex/_generated/api";
import { AddressOversightCard } from "./address-oversight-card";
import { AddressesCard } from "./addresses-card";
import { DomainsCard } from "./domains-card";
import { InvitesCard } from "./invites-card";
import { LabelsCard } from "./labels-card";
import { PreferencesCard } from "./preferences-card";
import { ResendCard } from "./resend-card";
import { SecurityCard } from "./security-card";
import { SessionsCard } from "./sessions-card";
import { SignaturesCard } from "./signatures-card";

const panel = "mt-4 max-w-3xl space-y-6";

export function SettingsTabs() {
  const profile = useQuery(api.profiles.getMine);
  const isAdmin = profile?.role === "admin";

  return (
    <Tabs defaultValue="preferences">
      <TabsList variant="line" className="flex-wrap">
        <TabsTrigger value="preferences">Preferences</TabsTrigger>
        <TabsTrigger value="addresses">Addresses</TabsTrigger>
        <TabsTrigger value="signatures">Signatures</TabsTrigger>
        <TabsTrigger value="labels">Labels</TabsTrigger>
        <TabsTrigger value="security">Security</TabsTrigger>
        {isAdmin && <TabsTrigger value="admin">Administration</TabsTrigger>}
      </TabsList>

      <TabsContent value="preferences" className={panel}>
        <PreferencesCard />
      </TabsContent>
      <TabsContent value="addresses" className={panel}>
        <AddressesCard />
      </TabsContent>
      <TabsContent value="signatures" className={panel}>
        <SignaturesCard />
      </TabsContent>
      <TabsContent value="labels" className={panel}>
        <LabelsCard />
      </TabsContent>
      <TabsContent value="security" className={panel}>
        <SecurityCard />
        <SessionsCard />
      </TabsContent>
      {isAdmin && (
        <TabsContent value="admin" className={panel}>
          <ResendCard />
          <DomainsCard />
          <InvitesCard />
          <AddressOversightCard />
        </TabsContent>
      )}
    </Tabs>
  );
}
