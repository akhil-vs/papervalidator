import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "pg", "exceljs"],
  outputFileTracingIncludes: {
    "/**": ["./migrations/**/*"],
  },
};

export default nextConfig;
