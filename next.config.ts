import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // nodemailer は動的 require を含むため Route Handler バンドルへの取り込み対象から外す
  serverExternalPackages: ["nodemailer"],
};

export default nextConfig;
