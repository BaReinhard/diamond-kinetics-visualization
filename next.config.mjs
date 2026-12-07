const isGhPages = process.env.GITHUB_PAGES === 'true';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  ...(isGhPages
    ? {
        output: 'export',
        images: { unoptimized: true },
        basePath: '/diamond-kinetics-visualization',
        assetPrefix: '/diamond-kinetics-visualization',
      }
    : {}),
};

export default nextConfig;
