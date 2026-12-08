/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The app does not use next/image. Turning the optimizer off makes /_next/image return 404,
  // which closes the Image Optimization API advisories that Next.js 14 has no patch for.
  images: { unoptimized: true },
  experimental: {
    serverComponentsExternalPackages: [
      "pdf-parse",
      "mammoth",
      "puppeteer",
      "docx",
      "@prisma/client",
      "bcryptjs",
    ],
  },
  webpack: (config) => {
    config.externals = [...(config.externals || []), { canvas: "canvas" }];
    return config;
  },
};

module.exports = nextConfig;
