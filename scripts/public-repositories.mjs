// The public repositories in the design repository's catalog
// (catalog/repositories.json, publication_status "public") at design commit
// 4fdf635. Every other repository under the organization is private: its URL
// 404s for visitors, so no page or document in this public repository may
// reference it.
export const organization = 'groovemap-music';

export const publicRepositories = [
  '.github',
  'analytics-engine',
  'automation',
  'catalog-api',
  'database-schema',
  'deployment',
  'design',
  'discogs-graph-enricher',
  'discogs-ingestion',
  'discogs-sql-loader',
  'graph-explorer',
  'groovemap-music.github.io',
  'mcp-server',
  'musicbrainz-graph-enricher',
  'musicbrainz-ingestion',
  'musicbrainz-sql-loader',
  'operations-console',
  'operations-toolkit',
  'postgres',
  'python-libraries',
];
