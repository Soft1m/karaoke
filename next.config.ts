import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The 68 MB alignment model never changes under the same name: let browsers keep it.
  async headers() {
    return [{ source: "/align/model/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }];
  },
};

export default nextConfig;
