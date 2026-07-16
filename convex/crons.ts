import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Permanently delete mail that has been in the trash for over 30 days.
crons.daily(
  "purge trashed mail",
  { hourUTC: 3, minuteUTC: 0 },
  internal.messages.purgeTrashed,
  { olderThanDays: 30 },
);

export default crons;
