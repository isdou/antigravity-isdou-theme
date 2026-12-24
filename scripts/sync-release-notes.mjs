import fs from 'node:fs';
import path from 'node:path';

/**
 * Keep release-note titles factual. Extract Markdown headings instead of
 * interpreting prose, version bumps, or machine-generated output as features.
 */
export function extractReleaseNoteTitles(markdown, limit = 6) {
  const ignored = /^(?:release|full changelog|documentation status|文档状态|版本状态)$/i;
  const titles = String(markdown || '').split(/\r?\n/)
    .map(line => line.match(/^#{2,4}\s+(.+?)\s*#*$/)?.[1]?.trim())
    .filter(title => title && !ignored.test(title));
  return [...new Set(titles)].slice(0, limit);
}

export function upsertReleaseNote(rootDir, { version, date, titles = [] }) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Invalid release version: ${version}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Invalid release date: ${date}`);
  const file = path.join(rootDir, 'docs', 'releases-data.mjs');
  const original = fs.readFileSync(file, 'utf8');
  const cleanTitles = [...new Set(titles.map(title => String(title).trim()).filter(Boolean))].slice(0, 6);
  if (original.includes(`version: '${version}'`)) return { changed: false, reason: 'existing' };
  if (!cleanTitles.length) throw new Error('Release notes need a factual feature title; edit docs/releases-data.mjs before publishing.');
  const fallback = cleanTitles;
  const literal = value => JSON.stringify(value).replaceAll('`', '\\`');
  const entry = `  {\n    version: '${version}', date: '${date}', status: 'source',\n    en: [${fallback.map(title => `[${literal(title)}, 'See the Git commit and GitHub Release for implementation details, compatibility, and distribution status.']`).join(', ')}],\n    zh: [${fallback.map(title => `[${literal(title)}, '实现细节、兼容性与分发状态请核对 Git 提交和 GitHub Release；本条由发布标题同步，未补充的事实不作推断。']`).join(', ')}]\n  },\n`;
  const updated = original.replace('export const releases = [\n', `export const releases = [\n${entry}`);
  if (updated === original) throw new Error('Cannot locate releases-data.mjs insertion point.');
  fs.writeFileSync(file, updated);
  return { changed: true, titles: fallback };
}
