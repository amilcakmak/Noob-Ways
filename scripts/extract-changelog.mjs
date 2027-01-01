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

// CLI mode when executed directly by GitHub Actions or local shell
if (import.meta.url === `file://${process.argv[1]}`) {
  const root = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const changelogPath = path.join(root, 'CHANGELOG.md');
  const changelogText = fs.existsSync(changelogPath)
    ? fs.readFileSync(changelogPath, 'utf8')
    : '';
  const result = extractLatestChangelog(changelogText, pkg.version);

  // Use package.json version if explicitly higher or keep synchronized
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
      write('version', result.version);
      write('release_date', result.releaseDate);
      write('display_version', result.displayVersion);
      write('notes_tr', result.notesTr);
      write('notes_en', result.notesEn);
      write('release_body', result.releaseBody);
    } else {
      console.log(JSON.stringify(result, null, 2));
    }
  }
}
