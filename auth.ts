import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import {
  demoAuthEnabled,
  googleClientId,
  googleClientSecret,
  googleConfigured,
} from "@/lib/auth-flags";

const providers = [];

if (googleConfigured()) {
  providers.push(
    Google({
      clientId: googleClientId(),
      clientSecret: googleClientSecret(),
    }),
  );
}

if (demoAuthEnabled()) {
  providers.push(
    Credentials({
      id: "demo",
      name: "Demo Sign-In",
      credentials: {},
      authorize: async () => ({
        id: "demo-user",
        name: "Demo User",
        email: "demo@agent-readiness.local",
      }),
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET || "dev-only-agent-readiness-secret-change-me",
  session: { strategy: "jwt" },
  providers,
  pages: {
    signIn: "/sign-in",
  },
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.email = user.email;
        token.name = user.name;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub || "unknown";
        session.user.email = token.email || session.user.email;
        session.user.name = token.name || session.user.name;
      }
      return session;
    },
  },
});
