// Policy for .github/workflows/pages.yml: the artifact that gets deployed must come
// from a job that ran `npm run validate:site` on that same build, on a pinned runner.
// The workflow is read as text (two-space job layout) so no YAML dependency is needed.

export function splitJobs(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  const jobs = new Map();
  if (start === -1) return jobs;
  let name = null;
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break;
    const header = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (header) {
      name = header[1];
      jobs.set(name, []);
    } else if (name) {
      jobs.get(name).push(line);
    }
  }
  return jobs;
}

function scalar(body, key) {
  const match = new RegExp(`^ {4}${key}:\\s*(.+?)\\s*$`, 'm').exec(
    body.join('\n'),
  );
  return match ? match[1] : undefined;
}

function needsOf(body) {
  const value = scalar(body, 'needs');
  if (!value) return [];
  return value
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

const usesAction = (body, action) =>
  body.some((line) => new RegExp(`uses:\\s*actions/${action}@`).test(line));

export function pagesPolicyErrors(text) {
  const errors = [];
  const jobs = splitJobs(text);
  const deployJobs = [...jobs].filter(([, body]) =>
    usesAction(body, 'deploy-pages'),
  );
  if (deployJobs.length === 0) return ['no job uses actions/deploy-pages'];

  const validationRunner = /^\s+runner:\s*(\S+)/m.exec(
    (jobs.get('validation') ?? []).join('\n'),
  )?.[1];

  for (const [deployName, deployBody] of deployJobs) {
    const sources = needsOf(deployBody).filter((need) =>
      usesAction(jobs.get(need) ?? [], 'upload-pages-artifact'),
    );
    if (sources.length !== 1) {
      errors.push(
        `${deployName}: must need exactly one job that uploads the Pages artifact`,
      );
      continue;
    }
    const [source] = sources;
    const body = jobs.get(source);
    const lines = body.map((line) => line.trim());
    const validate = lines.findIndex((line) =>
      /^run:\s*npm run validate:site\s*$/.test(line),
    );
    const upload = lines.findIndex((line) =>
      /uses:\s*actions\/upload-pages-artifact@/.test(line),
    );
    const build = lines.findIndex((line) =>
      /^run:\s*npm run build\s*$/.test(line),
    );
    if (validate === -1) {
      errors.push(
        `${source}: uploads the deployed artifact without running npm run validate:site`,
      );
    } else {
      if (build === -1 || validate < build) {
        errors.push(
          `${source}: npm run validate:site must run after npm run build`,
        );
      }
      if (upload < validate) {
        errors.push(
          `${source}: the artifact must be uploaded after npm run validate:site`,
        );
      }
    }
    const runner = scalar(body, 'runs-on');
    if (!runner || /latest/.test(runner)) {
      errors.push(
        `${source}: runs-on must be a pinned runner image, not ${runner}`,
      );
    } else if (validationRunner && runner !== validationRunner) {
      errors.push(
        `${source}: runs-on ${runner} differs from the validation runner ${validationRunner}`,
      );
    }
  }
  return errors;
}
