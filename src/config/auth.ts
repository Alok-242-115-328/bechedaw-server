import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { jwt } from "better-auth/plugins";
import { MongoClient } from "mongodb";
import { env } from "./env";

const client = new MongoClient(env.MONGODB_URI);
export const mongoClient = client;
const db = client.db();
const trustedOrigins = Array.from(new Set([
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  env.FRONTEND_URL,
  new URL(env.FRONTEND_URL).origin,
  ...env.CLIENT_URL.split(",").map((s) => s.trim()).filter(Boolean),
]));

export const auth = betterAuth({
  database: mongodbAdapter(db),
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  basePath: "/api/auth",
  trustedOrigins,

  advanced: {
    trustedProxyHeaders: true,
    useSecureCookies: env.FRONTEND_URL.startsWith("https://"),
    defaultCookieAttributes: {
      sameSite: env.FRONTEND_URL.startsWith("https://") ? "none" : "lax",
      secure: env.FRONTEND_URL.startsWith("https://"),
      httpOnly: true,
      path: "/",
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
    // BetterAuth validates length; module-level schema also enforces upper/lowercase.
  },
  socialProviders:
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            // New Google users default to buyer; Sell-intent flow uses register endpoint.
          },
        }
      : {},
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: true,
        defaultValue: "buyer",
        input: true,
      },
      sellerStatus: {
        type: "string",
        required: false,
        defaultValue: "none",
        input: true, // controlled by our register endpoint logic
      },
      roleSelected: { type: "boolean", required: false, defaultValue: false, input: true },
      profileImage: { type: "string", required: false, input: true },
      phone: { type: "string", required: false, input: true },
      address: { type: "string", required: false, input: true },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => ({
          data: {
            ...user,
            role: user.role || "buyer",
            sellerStatus: user.sellerStatus || "none",
            roleSelected: user.roleSelected === undefined ? false : user.roleSelected,
            profileImage: user.profileImage || user.image || "",
          },
        }),
      },
    },
  },
  plugins: [jwt()],

account: {
    skipStateCookieCheck: true,
  },

});

export type AuthUser = {
  id: string;
  email: string;
  name?: string | null;
  role?: "admin" | "buyer" | "seller";
  sellerStatus?: "pending" | "approved" | "rejected" | "none";
  roleSelected?: boolean;
  profileImage?: string | null;
  photo?: string | null;
};
