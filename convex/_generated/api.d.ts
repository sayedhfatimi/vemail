/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as addresses from "../addresses.js";
import type * as auth from "../auth.js";
import type * as crons from "../crons.js";
import type * as drafts from "../drafts.js";
import type * as files from "../files.js";
import type * as http from "../http.js";
import type * as inbound from "../inbound.js";
import type * as instance from "../instance.js";
import type * as invites from "../invites.js";
import type * as labels from "../labels.js";
import type * as lib_constants from "../lib/constants.js";
import type * as lib_crypto from "../lib/crypto.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_functions from "../lib/functions.js";
import type * as lib_owner from "../lib/owner.js";
import type * as messages from "../messages.js";
import type * as outbound from "../outbound.js";
import type * as profiles from "../profiles.js";
import type * as resend from "../resend.js";
import type * as resendConfig from "../resendConfig.js";
import type * as signatures from "../signatures.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  addresses: typeof addresses;
  auth: typeof auth;
  crons: typeof crons;
  drafts: typeof drafts;
  files: typeof files;
  http: typeof http;
  inbound: typeof inbound;
  instance: typeof instance;
  invites: typeof invites;
  labels: typeof labels;
  "lib/constants": typeof lib_constants;
  "lib/crypto": typeof lib_crypto;
  "lib/errors": typeof lib_errors;
  "lib/functions": typeof lib_functions;
  "lib/owner": typeof lib_owner;
  messages: typeof messages;
  outbound: typeof outbound;
  profiles: typeof profiles;
  resend: typeof resend;
  resendConfig: typeof resendConfig;
  signatures: typeof signatures;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  betterAuth: import("@convex-dev/better-auth/_generated/component.js").ComponentApi<"betterAuth">;
};
