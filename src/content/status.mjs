// The one statement of what GrooveMap can do today. The home page prints it once,
// where a visitor decides what to do; About and Self-host do not repeat it.
//
// Every claim is backed by the sibling repositories (read at deployment commit
// d1804d3):
//   - "run the whole stack on your own Docker host":
//     deployment README "Run GrooveMap in your homelab" and docs/homelab.md.
//   - "a hosted copy is not offered": no repository documents a public hosted
//     instance. docs/homelab.md and the organization profile describe running
//     GrooveMap on your own hardware, and this site is static.
// Keep it free of dates, versions, sizes and promises.
export const status = {
  works: 'You can run the whole GrooveMap stack on your own Docker host.',
  notYet:
    'There is no hosted copy to sign in to. This website only describes the project.',
};

export const statusLine = `Today: ${status.works} ${status.notYet}`;
