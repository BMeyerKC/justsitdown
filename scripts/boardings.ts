// Opens a page with the newest saved boardings. Your own Google login is the gate: Google refuses anyone without access to the project.
// Run: npm run boardings, after installing the gcloud CLI and running "gcloud auth login" once.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { boardingsPage, plain, type Boarding } from './boardingsPage.ts';

const project: string = JSON.parse(readFileSync(new URL('../.firebaserc', import.meta.url), 'utf8')).projects.default;

let token: string;
try {
  token = execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim();
} catch {
  console.error('\nCould not use your Google login. Install the gcloud CLI (https://cloud.google.com/sdk/docs/install), then run: gcloud auth login');
  process.exit(1);
}

const response = await fetch(`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents:runQuery`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'x-goog-user-project': project },
  body: JSON.stringify({
    structuredQuery: {
      from: [{ collectionId: 'boardings' }],
      orderBy: [{ field: { fieldPath: 'startedAt' }, direction: 'DESCENDING' }],
      limit: 200, // shortcut: only the newest, add paging when older boardings matter
    },
  }),
});
if (!response.ok) {
  console.error(`Google refused (${response.status}): ${await response.text()}`);
  process.exit(1);
}
// With nothing saved, Google still answers with one row that has no document.
const rows: { document?: { fields: object } }[] = await response.json();
const boardings = rows.flatMap(({ document }) => (document ? [plain({ mapValue: document }) as Boarding] : []));

const file = join(tmpdir(), 'just-sit-down-boardings.html');
writeFileSync(file, boardingsPage(boardings));
console.log(`${boardings.length} boardings: ${file}`);
const open = { win32: 'start ""', darwin: 'open' }[process.platform as string] ?? 'xdg-open';
execSync(`${open} "${file}"`);
