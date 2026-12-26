// docs/tasks.json is the one list of work. This writes the readable version; `--check` only compares.
import { readFileSync, writeFileSync } from 'node:fs';

const at = (p) => new URL(`../docs/${p}`, import.meta.url);
const { version, updated, status, areas, tasks } = JSON.parse(readFileSync(at('tasks.json'), 'utf8'));
const seen = new Set();
for (const t of tasks) {
  if (seen.has(t.id)) throw new Error(`Doppelte Nummer ${t.id}`);
  seen.add(t.id);
  if (!status[t.status]) throw new Error(`${t.id}: Status „${t.status}“ gibt es nicht`);
  if (!areas[t.area]) throw new Error(`${t.id}: Bereich „${t.area}“ gibt es nicht`);
}
const count = Object.keys(status).map((s) => [s, tasks.filter((t) => t.status === s).length]);
const md = `# Aufgabenmatrix ${version}

Stand ${updated}. Erzeugt aus [tasks.json](tasks.json) mit \`npm run tasks\`; Änderungen gehören dorthin.
Diese Liste ist die einzige laufend gepflegte. Sie ersetzt die Matrizen aus 0.8 (DEVELOPMENT_STATUS, EXTENSION_MATRIX).

| Status | Bedeutung | Anzahl |
|---|---|---|
${count.map(([s, n]) => `| ${s} | ${status[s]} | ${n} |`).join('\n')}

Priorität: 1 zuerst, 3 zuletzt.
${Object.entries(areas)
  .map(([a, title]) => `\n## ${title}\n\n| Nr. | Prio | Aufgabe | Status | Nachweis oder Rest |\n|---|---|---|---|---|\n${tasks.filter((t) => t.area === a).map((t) => `| ${t.id} | ${t.prio} | ${t.title} | ${t.status} | ${t.note ?? '–'} |`).join('\n')}`)
  .join('\n')}
`;
if (process.argv.includes('--check')) {
  if (readFileSync(at('TASKS.md'), 'utf8') !== md) {
    console.error('docs/TASKS.md passt nicht zu docs/tasks.json: npm run tasks');
    process.exit(1);
  }
} else writeFileSync(at('TASKS.md'), md);
