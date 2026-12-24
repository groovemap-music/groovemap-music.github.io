// The one statement of where GrooveMap's data comes from, that GrooveMap is
// independent of those sources, and how this site's own source is licensed.
// The footer on every page renders it, so the pages cannot drift apart.
//
// What backs each part (sibling repositories, read-only):
//   - Discogs and MusicBrainz are GrooveMap's two current data sources:
//     design docs/research/provider-licensing.md ("Current providers"), and the
//     discogs-ingestion and musicbrainz-ingestion repositories.
//   - Not affiliated: they are third-party providers whose terms GrooveMap
//     follows (same file). No repository records any partnership.
//   - Licences are left out on purpose. The same file shows MusicBrainz data is
//     split (core data CC0, supplementary data such as tags CC BY-NC-SA 3.0),
//     and musicbrainz-sql-loader stores tags, so a one-line licence claim would
//     be wrong. No repository records a required attribution wording.
//   - The site's MIT License: LICENSE and README.md ("Versioning, release, and
//     license") in this repository.
export const dataSources = [
  { name: 'Discogs', href: 'https://www.discogs.com/' },
  { name: 'MusicBrainz', href: 'https://musicbrainz.org/' },
];

const sourceNames = dataSources.map((source) => source.name);

export const credits = {
  dataLead: 'Music data from',
  notAffiliated: `GrooveMap is not affiliated with ${sourceNames.join(' or ')}.`,
  licenceLead: 'Site source under the',
  licenceName: 'MIT License',
  licenceHref:
    'https://github.com/groovemap-music/groovemap-music.github.io/blob/main/LICENSE',
};

// The footer line as a reader sees it, with the links reduced to their text.
export const creditLine = [
  `${credits.dataLead} ${sourceNames.join(' and ')}.`,
  credits.notAffiliated,
  `${credits.licenceLead} ${credits.licenceName}.`,
].join(' ');
