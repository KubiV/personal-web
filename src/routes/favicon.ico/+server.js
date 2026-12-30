import fs from 'node:fs';
import path from 'node:path';
import { getContentPath, getSiteConfig, resolveLocalAssetFile } from '$lib/server/config.js';

export async function GET({ locals }) {
	const contentDir = getContentPath();
	const subData = locals?.subdomainData;
	const siteConfig = getSiteConfig();

	const candidates = [
		...(subData
			? [
					resolveLocalAssetFile(subData.favicon?.png),
					path.join(contentDir, 'assets', `favicon-${subData.subdomain}.ico`),
					path.join(contentDir, 'assets', `favicon-${subData.subdomain}.png`)
				]
			: []),
		path.join(contentDir, 'assets', 'favicon.ico'),
		resolveLocalAssetFile(siteConfig?.favicon?.png),
		path.join(contentDir, 'assets', 'favicon.png'),
		path.resolve('build/client/favicon-default.png'),
		path.resolve('static/favicon-default.png')
	].filter(Boolean);

	for (const candidate of candidates) {
		if (fs.existsSync(candidate)) {
			try {
				const buffer = await fs.promises.readFile(candidate);
				const contentType = candidate.toLowerCase().endsWith('.png')
					? 'image/png'
					: 'image/x-icon';
				return new Response(buffer, {
					headers: {
						'Content-Type': contentType,
						'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400'
					}
				});
			} catch (err) {}
		}
	}

	return new Response('Not found', { status: 404 });
}
