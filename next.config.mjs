/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Service photos, portfolios and look-book images are served from Supabase Storage.
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co" },
    ],
  },
};

export default nextConfig;
