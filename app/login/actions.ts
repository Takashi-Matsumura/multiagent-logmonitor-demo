"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isCorrectPassword, issueSessionToken } from "@/lib/auth/session";

export async function login(formData: FormData): Promise<void> {
  const password = String(formData.get("password") ?? "");
  const expected = process.env.DASHBOARD_PASSWORD;

  if (!expected || !isCorrectPassword(password, expected)) {
    redirect("/login?error=1");
  }

  const store = await cookies();
  store.set("dashboard_auth", issueSessionToken(expected), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  redirect("/");
}
