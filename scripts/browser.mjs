import { chromium } from 'playwright-core';

// Launches the Google Chrome already installed on the machine (GitHub's
// ubuntu runners ship it). playwright-core downloads no browsers, and nothing
// here runs `playwright install`. CHROME_PATH points at another Chrome or
// Chromium binary when Chrome is not in its standard location.
export async function launchChrome() {
  const executablePath = process.env.CHROME_PATH || undefined;
  try {
    return await chromium.launch({
      ...(executablePath ? { executablePath } : { channel: 'chrome' }),
      headless: true,
      args: ['--mute-audio', '--no-first-run', '--no-default-browser-check'],
    });
  } catch (error) {
    throw new Error(
      [
        'The browser smoke test needs Google Chrome and could not start it.',
        executablePath
          ? `CHROME_PATH is set to ${executablePath}.`
          : 'Install Google Chrome, or set CHROME_PATH to a Chrome or Chromium binary.',
        'This check never skips: a missing browser is a failure, not a pass.',
        `Cause: ${error.message.split('\n')[0]}`,
      ].join('\n'),
      { cause: error },
    );
  }
}
