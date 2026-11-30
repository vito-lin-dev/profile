/**
 * Stops with a clear message on a Node.js older than the one CI uses.
 * Imported first by the scripts you run by hand, so an old Node fails at the
 * start with this message instead of halfway through with a confusing error
 * (Node 20, for example, cannot expand "scripts/test/*.test.mjs" by itself).
 */

const REQUIRED_MAJOR = 22;
const major = Number(process.versions.node.split(".")[0]);

if (major < REQUIRED_MAJOR) {
  console.error(`This site needs Node ${REQUIRED_MAJOR} or newer (CI uses ${REQUIRED_MAJOR}); this is Node ${process.versions.node}.`);
  console.error("Upgrade, then run the command again:");
  console.error("  Homebrew:  brew upgrade node");
  console.error(`  nvm:       nvm install ${REQUIRED_MAJOR} && nvm alias default ${REQUIRED_MAJOR}`);
  console.error("  otherwise: the LTS installer from https://nodejs.org/");
  process.exit(1);
}
