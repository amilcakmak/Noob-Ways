import fs from 'node:fs';
import path from 'node:path';

/**
 * Extracts the latest version block from CHANGELOG.md and returns structured
 * release metadata for GitHub Actions and ota-manifest.json.
 *
 * Expected heading format:
 *   ## [v1.1.0 - 2027-01-01]
 *   ### Türkçe Notlar
 *   - ...
 *   ### English Notes
 *   - ...
 */
export function extractLatestChangelog(changelogText, fallbackVersion = '1.0.0', fallbackDate) {
  const today = fallbackDate || new Date().toISOString().slice(0, 10);
  const headingRegex = /^##\s+\[?v?(\d+\.\d+\.\d+)\s*-\s*(\d{4}-\d{2}-\d{2})\]?\s*$/gm;
  const match = headingRegex.exec(changelogText);

  if (!match) {
    const version = String(fallbackVersion).replace(/^v/i, '').trim() || '1.0.0';
    return {
      version,
      releaseDate: today,
      displayVersion: `v${version} - ${today}`,
      notesTr: 'Yeni iyileştirmeler ve içerik güncellemeleri hazır.',
      notesEn: 'New improvements and content updates are ready.',
      releaseBody: `## v${version} - ${today}\n\nOtomatik web güncelleme paketi.`,
    };
  }

  const version = match[1];
  const releaseDate = match[2];
  const sectionStart = match.index + match[0].length;
  const rest = changelogText.slice(sectionStart);
  const nextHeading = /^##\s+/m.exec(rest);
  const body = (nextHeading ? rest.slice(0, nextHeading.index) : rest).trim();

  const extractSubBullets = (titlePattern) => {
    const subMatch = new RegExp(`^###\\s+${titlePattern}\\s*$`, 'mi').exec(body);
    if (!subMatch) return '';
    const subRest = body.slice(subMatch.index + subMatch[0].length);
    const nextSub = /^###\s+/m.exec(subRest);
    const chunk = (nextSub ? subRest.slice(0, nextSub.index) : subRest).trim();
    const lines = chunk
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.startsWith('- ') || l.startsWith('* '))
      .map((l) => l.slice(2).replace(/\*\*/g, '').replace(/`/g, '').trim());
    const joined = lines.join(' • ');
    if (joined.length <= 270) return joined;
    const clipped = joined.slice(0, 267);
    const lastSep = Math.max(clipped.lastIndexOf(' • '), clipped.lastIndexOf('. '), clipped.lastIndexOf(' '));
    return `${(lastSep > 120 ? clipped.slice(0, lastSep) : clipped).trim()}…`;
  };

  const notesTr =
    extractSubBullets('Türkçe Notlar|Turkish Notes') ||
    'Yeni iyileştirmeler ve içerik güncellemeleri hazır.';
  const notesEn =
    extractSubBullets('English Notes|İngilizce Notlar') ||
    'New improvements and content updates are ready.';

  return {
    version,
    releaseDate,
    displayVersion: `v${version} - ${releaseDate}`,
    notesTr,
    notesEn,
    releaseBody: `## v${version} - ${releaseDate}\n\n${body}`,
  };
}

/**
 * Extracts a normalized version token (e.g. "1.1.0" or "1.1.0-b42") from a raw
 * version string, displayVersion, or GitHub release tag such as
 * "ota-v1.1.0-2027-01-01-r42" or "ota-v1.1.0-b5-2027-01-01".
 */
export function extractVersionToken(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  const tagBuildMatch = raw.match(/(?:^|[^0-9a-z])v?(\d+\.\d+\.\d+)-b(\d+)(?:[^0-9]|$)/i);
  if (tagBuildMatch) {
    return `${tagBuildMatch[1]}-b${Number.parseInt(tagBuildMatch[2], 10)}`;
  }
  const tagRunMatch = raw.match(/(?:^|[^0-9a-z])v?(\d+\.\d+\.\d+)-\d{4}-\d{2}-\d{2}-r(\d+)(?:[^0-9]|$)/i);
  if (tagRunMatch) {
    return `${tagRunMatch[1]}-b${Number.parseInt(tagRunMatch[2], 10)}`;
  }
  const coreMatch = raw.match(/(?:^|[^0-9a-z])v?(\d+\.\d+\.\d+)(?:[^0-9]|$)/i);
  if (coreMatch) return coreMatch[1];
  return null;
}

/**
 * Guarantees that every published OTA version is strictly unique against existing
 * releases. If `baseVersion` (e.g. "1.1.0") already exists or already has "-bN"
 * builds, returns `${core}-b${nextBuild}` where `nextBuild` strictly exceeds every
 * previously published build suffix for that core version.
 */
export function resolveUniqueOtaVersion(baseVersion, existingVersions = [], runNumber = 0) {
  const cleanBase = String(baseVersion ?? '')
    .trim()
    .replace(/^v/i, '')
    .split('-', 2)[0]
    .trim();
  const core = /^\d+\.\d+\.\d+$/.test(cleanBase) ? cleanBase : '1.0.0';

  const usedExact = new Set();
  let coreExists = false;
  let maxBuild = 0;

  for (const item of existingVersions) {
    const token = extractVersionToken(item);
    if (!token) continue;
    usedExact.add(token);
    if (token === core) {
      coreExists = true;
    } else if (token.startsWith(`${core}-b`)) {
      coreExists = true;
      const num = Number.parseInt(token.slice(core.length + 2), 10);
      if (Number.isFinite(num) && num > maxBuild) maxBuild = num;
    }
  }

  if (!coreExists && !usedExact.has(core)) {
    return core;
  }

  const parsedRun = Number.parseInt(String(runNumber ?? 0), 10);
  let nextBuild = Number.isFinite(parsedRun) && parsedRun > maxBuild ? parsedRun : maxBuild + 1;
  if (nextBuild < 1) nextBuild = 1;

  let candidate = `${core}-b${nextBuild}`;
  while (usedExact.has(candidate)) {
    nextBuild += 1;
    candidate = `${core}-b${nextBuild}`;
  }
  return candidate;
}

function parseExistingVersionsEnv(raw) {
  if (!raw || typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map((v) => String(v));
    } catch {
      // Fallback to line splitting below
    }
  }
  return trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

// CLI mode when executed directly by GitHub Actions or local shell
if (import.meta.url === `file://${process.argv[1]}`) {
  const root = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const changelogPath = path.join(root, 'CHANGELOG.md');
  const changelogText = fs.existsSync(changelogPath)
    ? fs.readFileSync(changelogPath, 'utf8')
    : '';
  const extracted = extractLatestChangelog(changelogText, pkg.version);
  const existingVersions = parseExistingVersionsEnv(process.env.EXISTING_OTA_VERSIONS || '');
  const runNumber = Number.parseInt(process.env.GITHUB_RUN_NUMBER || '0', 10) || 0;
  const uniqueVersion = resolveUniqueOtaVersion(extracted.version, existingVersions, runNumber);
  const displayVersion = `v${uniqueVersion} - ${extracted.releaseDate}`;
  const releaseTag = `ota-v${uniqueVersion}-${extracted.releaseDate}`;
  const result = {
    ...extracted,
    baseVersion: extracted.version,
    version: uniqueVersion,
    displayVersion,
    tag: releaseTag,
    releaseBody: extracted.releaseBody.replace(
      `## v${extracted.version} - ${extracted.releaseDate}`,
      `## ${displayVersion}`,
    ),
  };

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    const outFile = process.env.GITHUB_OUTPUT;
    if (outFile) {
      const write = (k, v) => {
        const val = String(v ?? '');
        if (val.includes('\n')) {
          const delim = 'CHANGELOG_EOF';
          fs.appendFileSync(outFile, `${k}<<${delim}\n${val}\n${delim}\n`);
        } else {
          fs.appendFileSync(outFile, `${k}=${val}\n`);
        }
      };
      write('base_version', result.baseVersion);
      write('version', result.version);
      write('release_date', result.releaseDate);
      write('display_version', result.displayVersion);
      write('tag', result.tag);
      write('notes_tr', result.notesTr);
      write('notes_en', result.notesEn);
      write('release_body', result.releaseBody);
    } else {
      console.log(JSON.stringify(result, null, 2));
    }
  }
}
