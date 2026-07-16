import { authedMutationV } from "./lib/functions";

// Signed URL for the composer to upload an attachment directly to Convex file
// storage. The returned storageId is then passed to the draft/send.
export const generateUploadUrl = authedMutationV({
  args: {},
  handler: async (ctx) => ctx.storage.generateUploadUrl(),
});
