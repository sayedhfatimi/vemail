import {
  Archive,
  Inbox,
  type LucideIcon,
  Send,
  Settings,
  Star,
  Trash2,
} from "lucide-react";

export interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
}

export const SIDEBAR_PRIMARY_LINKS: readonly NavItem[] = [
  { name: "Inbox", href: "/inbox", icon: Inbox },
  { name: "Starred", href: "/inbox/starred", icon: Star },
  { name: "Sent", href: "/inbox/sent", icon: Send },
  { name: "Archived", href: "/inbox/archived", icon: Archive },
  { name: "Trash", href: "/inbox/trash", icon: Trash2 },
] as const;

export const SIDEBAR_SECONDARY_LINKS: readonly NavItem[] = [
  { name: "Settings", href: "/settings", icon: Settings },
] as const;
