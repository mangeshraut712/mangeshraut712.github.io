import { writeFile } from 'fs/promises';
import { resolve } from 'path';
import { upstreamStudies } from '../../src/js/data/upstream-studies.js';
import { blogPosts } from '../../src/js/modules/blog-data.js';
import { allStudies } from './generate-case-study-pages.mjs';

export const CATALOG_SITE_URL = 'https://mangeshraut712.github.io/mangeshrautarchive';

function publicText(value) {
  const text = String(value ?? '').trim();
  return text || '';
}

function publicDescription(entry) {
  return publicText(entry.summary) || publicText(entry.description) || publicText(entry.tagline);
}

function catalogEntry({ title, description, type, category, url }) {
  const entry = { title, type, url };
  if (description) entry.description = description;
  if (category) entry.category = category;
  return entry;
}

export function buildCatalog() {
  const caseStudies = allStudies.map(study =>
    catalogEntry({
      title: publicText(study.title),
      description: publicDescription(study),
      type: 'case-study',
      category: upstreamStudies.includes(study) ? 'Open source' : 'Project',
      url: `${CATALOG_SITE_URL}/case-studies/${study.slug}.html`,
    })
  );

  const articles = blogPosts.map(post =>
    catalogEntry({
      title: publicText(post.title),
      description: publicDescription(post),
      type: 'article',
      category: publicText(post.kicker) || publicText(post.tags?.[0]),
      url: `${CATALOG_SITE_URL}/blog/${post.id}.html`,
    })
  );

  return {
    name: 'Mangesh Raut portfolio catalog',
    url: `${CATALOG_SITE_URL}/`,
    description:
      'Public case studies and Field Notes articles from the Mangesh Raut portfolio. This catalog lists published pages only.',
    caseStudies,
    articles,
  };
}

export function buildCaseStudyItemList() {
  const itemListElement = allStudies.map((study, index) => {
    const work = {
      '@type': 'CreativeWork',
      name: publicText(study.title),
      url: `${CATALOG_SITE_URL}/case-studies/${study.slug}.html`,
    };
    const description = publicDescription(study);
    if (description) work.description = description;
    return {
      '@type': 'ListItem',
      position: index + 1,
      item: work,
    };
  });

  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Case studies',
    description: 'Public project and open-source case studies by Mangesh Raut.',
    numberOfItems: itemListElement.length,
    itemListElement,
  };
}

export async function writeCatalog(distDir) {
  const catalogPath = resolve(distDir, 'catalog.json');
  await writeFile(catalogPath, `${JSON.stringify(buildCatalog(), null, 2)}\n`, 'utf8');
  return catalogPath;
}
