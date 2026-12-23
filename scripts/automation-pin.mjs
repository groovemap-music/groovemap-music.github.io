// Dependabot moves the automation pin release by release, so validate its
// shape (full lowercase SHA plus a version comment), never one fixed revision.
export const reusableCallerPattern =
  /^\s*uses: groovemap-music\/automation\/\.github\/workflows\/reusable-ci\.yml@[0-9a-f]{40} # v\d+\.\d+\.\d+$/mu;
