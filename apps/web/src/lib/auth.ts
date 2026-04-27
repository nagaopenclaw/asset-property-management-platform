import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";

export const authOptions: NextAuthOptions = {
  secret: process.env.AUTH_SECRET,
  providers: [
    CredentialsProvider({
      name: "Admin",
      credentials: {
        password: { label: "รหัสผ่าน (Password)", type: "password" },
      },
      async authorize(credentials) {
        const password = credentials?.password as string | undefined;
        if (!password) return null;

        const raw = process.env.ADMIN_PASSWORD_HASH;
        if (!raw) return null;

        // Decode base64-encoded bcrypt hash (Next.js .env loader expands $ signs)
        const hash = Buffer.from(raw, "base64").toString("utf-8");

        const valid = await bcrypt.compare(password, hash);
        if (!valid) return null;

        return { id: "admin-1", name: "ผู้ดูแลระบบ", email: "admin@assetbrain.local" };
      },
    }),
  ],
  session: { strategy: "jwt", maxAge: 24 * 60 * 60 },
  pages: { signIn: "/login" },
};
