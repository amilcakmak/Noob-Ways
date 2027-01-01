import fs from 'node:fs';
import {pathToFileURL} from 'node:url';

/**
 * Merges a newly built manifest entry into an existing ota-history.json payload.
 * Deduplicates by version, sorts newest-first (publishedAt desc, then version desc),
 * and caps the output list at `limit` entries (default: 10).
 */
export function mergeOtaHistory(existingPayload, nextManifest, limit = 10) {
  const maxEntries = Math.max(1, Number(limit) || 10);
  const existingList = Array.isArray(existingPayload)
    ? existingPayload
    : existingPayload && typeof existingPayload === 'object' && Array.isArray(existingPayload.releases)
      ? existingPayload.releases
      : [];

  const combined = [];
  if (nextManifest && typeof nextManifest === 'object') {
    combined.push(nextManifest);
  }
  for (const item of existingList) {
    if (item && typeof item === 'object') combined.push(item);
  }

  const byVersion = new Map();
  for (const entry of combined) {
    const ver = typeof entry.version === 'string' ? entry.version.trim() : '';
    const zipUrl = typeof entry.zipUrl === 'string' ? entry.zipUrl.trim() : '';
    if (!ver || !zipUrl.startsWith('https://')) continue;
    if (!byVersion.has(ver)) {
      byVersion.set(ver, entry);
    }
  }

  const deduped = Array.from(byVersion.values());
  deduped.sort((a, b) => {
    const tA = a.publishedAt ? Date.parse(String(a.publishedAt)) : 0;
    const tB = b.publishedAt ? Date.parse(String(b.publishedAt)) : 0;
    if (Number.isFinite(tA) && Number.isFinite(tB) && tA !== tB) return tB - tA;
    return String(b.version ?? '').localeCompare(String(a.version ?? ''), undefined, {numeric: true});
  });

  return deduped.slice(0, maxEntries);
}

/**
 * Extracts known version strings from ota-history.json and ota-manifest.json
 * so extract-changelog.mjs can guarantee strictly unique -bN version numbers.
 */
export function collectKnownVersions(historyPayload, manifestPayload) {
  const out = [];
  const list = Array.isArray(historyPayload)
    ? historyPayload
    : historyPayload && typeof historyPayload === 'object' && Array.isArray(historyPayload.releases)
      ? historyPayload.releases
      : [];

  for (const item of list) {
    if (item && typeof item === 'object' && typeof item.version === 'string' && item.version.trim()) {
      out.push(item.version.trim());
    }
  }
  if (
    manifestPayload &&
    typeof manifestPayload === 'object' &&
    typeof manifestPayload.version === 'string' &&
    manifestPayload.version.trim()
  ) {
    out.push(manifestPayload.version.trim());
  }
  return Array.from(new Set(out));
}

function readJsonIfExists(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function runCli() {
  const prevHistoryPath = process.argv[2] || '';
  const newManifestPath = process.argv[3] || '';
  const outHistoryPath = process.argv[4] || '';
  const limit = Number.parseInt(process.argv[5] || '10', 10) || 10;

  if (!newManifestPath || !outHistoryPath) {
    console.error('Usage: node scripts/update-ota-history.mjs <prev-history.json> <new-manifest.json> <out-history.json> [limit]');
    process.exit(1);
  }

  const prevHistory = readJsonIfExists(prevHistoryPath);
  const newManifest = readJsonIfExists(newManifestPath);
  if (!newManifest) {
    console.error(`Invalid or missing manifest: ${newManifestPath}`);
    process.exit(1);
  }

  const merged = mergeOtaHistory(prevHistory, newManifest, limit);
  fs.writeFileSync(outHistoryPath, JSON.stringify(merged, null, 2));
  console.log(`Updated ${outHistoryPath} with ${merged.length} release(s).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
