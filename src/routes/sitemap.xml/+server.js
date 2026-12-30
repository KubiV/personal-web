import { getAllPosts, getAllCategories, getPostsByCategory, slugifyCategory } from '$lib/server/content';
import { getSiteConfig } from '$lib/server/config.js';

export const prerender = false;

export async function GET({ url, locals }) {
	const siteConfig = getSiteConfig();
	const subdomainData = locals?.subdomainData;
	const hostInfo = locals?.hostInfo;

	const rawOrigin = subdomainData
		? subdomainData.origin
		: process.env.PUBLIC_SITE_URL ||
			process.env.ORIGIN ||
			(hostInfo?.hostname && hostInfo.hostname !== 'localhost' ? hostInfo.origin : null) ||
			siteConfig?.url ||
			url.origin;
	const origin = String(rawOrigin).replace(/\/+$/, '');

	const subdomainCategory = subdomainData?.category || null;
	const [rawPosts, rawCategories] = await Promise.all([
		subdomainCategory ? getPostsByCategory(subdomainCategory) : getAllPosts(),
		getAllCategories(subdomainCategory)
	]);

	// Na hlavním webu vyřadíme ze sitemapy články a kategorie, jejichž kanonická doména je na subdoméně
	const subdomainCategorySlugs = new Set();
	if (!subdomainData && siteConfig?.subdomains) {
		for (const [subKey, subRule] of Object.entries(siteConfig.subdomains)) {
			if (subKey === '_comment' || !subRule || typeof subRule !== 'object') continue;
			subdomainCategorySlugs.add(slugifyCategory(subRule.category || subKey));
		}
	}

	const posts =
		!subdomainData && subdomainCategorySlugs.size > 0
			? rawPosts.filter(
					(post) =>
						!(post.categories || []).some((c) => subdomainCategorySlugs.has(slugifyCategory(c)))
				)
			: rawPosts;

	// Vyřadíme kategorie patřící na subdoménu a málo obsazené archivy (< 2 články), aby se neplýtvalo crawl budgetem
	const categories = rawCategories.filter((cat) => {
		if (!subdomainData && subdomainCategorySlugs.has(cat.slug)) return false;
		const postCount = cat.count ?? cat.posts?.length ?? 0;
		return postCount >= 2;
	});

	const latestPostDate = posts.length > 0 ? posts[0].date : null;

	const staticPages = [
		{ loc: '/', lastmod: latestPostDate, changefreq: 'daily', priority: '1.0' },
		{ loc: '/blog', lastmod: latestPostDate, changefreq: 'daily', priority: '0.9' },
		{ loc: '/category', lastmod: latestPostDate, changefreq: 'weekly', priority: '0.7' },
		{ loc: '/about', lastmod: null, changefreq: 'monthly', priority: '0.7' }
	];

	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${staticPages
	.map(
		(page) => `  <url>
    <loc>${origin}${page.loc}</loc>${page.lastmod ? `\n    <lastmod>${page.lastmod}</lastmod>` : ''}
    <changefreq>${page.changefreq}</changefreq>
    <priority>${page.priority}</priority>
  </url>`
	)
	.join('\n')}
${categories
	.map((cat) => {
		const catLastmod = cat.posts && cat.posts.length > 0 ? cat.posts[0].date : latestPostDate;
		return `  <url>
    <loc>${origin}/category/${cat.slug}</loc>${catLastmod ? `\n    <lastmod>${catLastmod}</lastmod>` : ''}
    <changefreq>weekly</changefreq>
    <priority>0.6</priority>
  </url>`;
	})
	.join('\n')}
${posts
	.map((post) => {
		const hasMultipleLangs = post.languages && post.languages.length > 1;
		const alternates = hasMultipleLangs
			? post.languages
					.map((l) => {
						const href = l === 'cs' ? `${origin}/blog/${post.slug}` : `${origin}/blog/${post.slug}?lang=${l}`;
						return `    <xhtml:link rel="alternate" hreflang="${l}" href="${href}" />`;
					})
					.concat([
						`    <xhtml:link rel="alternate" hreflang="x-default" href="${origin}/blog/${post.slug}" />`
					])
					.join('\n')
			: '';

		return `  <url>
    <loc>${origin}/blog/${post.slug}</loc>
    <lastmod>${post.date}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>${alternates ? '\n' + alternates : ''}
  </url>`;
	})
	.join('\n')}
</urlset>`.trim();

	return new Response(xml, {
		headers: {
			'Content-Type': 'application/xml; charset=utf-8',
			'Cache-Control': 'public, max-age=3600'
		}
	});
}
