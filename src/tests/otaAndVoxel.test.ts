import {describe, expect, it} from 'vitest';
import {
  OTA_DEFAULT_BASE_URL,
  OTA_DEFAULT_HISTORY_URL,
  OTA_DEFAULT_MANIFEST_URL,
  OTA_MANIFEST_URL,
} from '../ota/otaConfig';
import {
  appendDiagnosticLog,
  compareVersions,
  deriveGitHubReleasesApiUrl,
  deriveOtaHistoryUrl,
  formatBytes,
  formatDiagnosticReport,
  formatDisplayVersion,
  formatRelativeReleaseTime,
  isGitHubReleaseUrl,
  isR2DevUrl,
  isUpdateAvailable,
  isUpdateMandatory,
  parseGitHubReleases,
  parseOtaHistory,
  parseOtaManifest,
  preferGitHubZipUrl,
  resolveActiveBundleVersion,
  shouldFallbackToWebFetch,
} from '../ota/otaLogic';
import {
  extractLatestChangelog,
  resolveUniqueOtaVersion,
} from '../../scripts/extract-changelog.mjs';
import {
  collectKnownVersions,
  mergeOtaHistory,
} from '../../scripts/update-ota-history.mjs';
import {
  VOXEL_BIOMES,
  infectionWaveDistance,
  nextBiomeIndex,
  sampleBlockInfection,
  type InfectionWaveState,
} from '../ota/voxelBiomes';

describe('OTA version comparison and manifest validation', () => {
  it('compares semver and date-build versions reliably', () => {
    expect(compareVersions('1.2.0', '1.1.9')).toBeGreaterThan(0);
    expect(compareVersions('v2.0.0', '2.0.0')).toBe(0);
    expect(compareVersions('2027.01.02-b1', '2027.01.01-b99')).toBeGreaterThan(0);
    expect(compareVersions('2027.01.01-b12', '2027.01.01-b3')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0', '1.0.1')).toBeLessThan(0);
  });

  it('validates HTTPS URLs and SHA-256 checksums strictly', () => {
    const validHash = 'a'.repeat(64);
    const parsed = parseOtaManifest({
      version: '2027.01.05-b42',
      zipUrl: 'https://github.com/owner/repo/releases/download/ota-1/dist.zip',
      sha256: validHash,
      sizeBytes: 2_450_000,
      forceUpdate: false,
      notesTr: 'Hata düzeltmeleri.',
      notesEn: 'Bug fixes.',
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.sha256).toBe(validHash);
    expect(parsed?.sizeBytes).toBe(2_450_000);
    expect(parsed?.forceUpdate).toBe(false);

    // Reject insecure HTTP URLs
    expect(
      parseOtaManifest({
        version: '1.0.1',
        zipUrl: 'http://example.com/dist.zip',
      }),
    ).toBeNull();

    // Strip invalid sha256 instead of crashing
    const badHash = parseOtaManifest({
      version: '1.0.1',
      zipUrl: 'https://example.com/dist.zip',
      sha256: 'not-a-hash',
    });
    expect(badHash?.sha256).toBeUndefined();
  });

  it('detects available and mandatory updates via forceUpdate or minSupportedVersion', () => {
    const optional = parseOtaManifest({
      version: '1.2.0',
      zipUrl: 'https://example.com/dist.zip',
      forceUpdate: false,
    });
    expect(isUpdateAvailable('1.1.0', optional)).toBe(true);
    expect(isUpdateAvailable('1.2.0', optional)).toBe(false);
    expect(isUpdateMandatory('1.1.0', optional)).toBe(false);

    const forced = parseOtaManifest({
      version: '2.0.0',
      zipUrl: 'https://example.com/dist.zip',
      forceUpdate: true,
    });
    expect(isUpdateMandatory('1.9.9', forced)).toBe(true);
    expect(isUpdateMandatory('2.0.0', forced)).toBe(false);

    const minGated = parseOtaManifest({
      version: '1.5.0',
      zipUrl: 'https://example.com/dist.zip',
      forceUpdate: false,
      minSupportedVersion: '1.3.0',
    });
    expect(isUpdateMandatory('1.2.5', minGated)).toBe(true);
    expect(isUpdateMandatory('1.3.0', minGated)).toBe(false);
  });

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(150 * 1024)).toBe('150 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });

  it('parses releaseDate and displayVersion and formats display strings consistently', () => {
    const parsed = parseOtaManifest({
      version: '1.1.0',
      releaseDate: '2027-01-01',
      displayVersion: 'v1.1.0 - 2027-01-01',
      zipUrl: 'https://github.com/amilcakmak/Noob-Ways/releases/download/v1.1.0/dist.zip',
      sha256: 'b'.repeat(64),
      sizeBytes: 15_000_000,
    });
    expect(parsed?.releaseDate).toBe('2027-01-01');
    expect(parsed?.displayVersion).toBe('v1.1.0 - 2027-01-01');

    // Invalid date format is stripped
    const badDate = parseOtaManifest({
      version: '1.1.0',
      releaseDate: '01/01/2027',
      zipUrl: 'https://example.com/dist.zip',
    });
    expect(badDate?.releaseDate).toBeUndefined();

    expect(formatDisplayVersion('1.1.0', '2027-01-01', 'v1.1.0 - 2027-01-01')).toBe('v1.1.0 - 2027-01-01');
    expect(formatDisplayVersion('1.1.0', '2027-01-01')).toBe('v1.1.0 · 2027-01-01');
    expect(formatDisplayVersion('v1.1.0')).toBe('v1.1.0');
  });

  it('extracts latest SemVer + date and bilingual notes from CHANGELOG markdown', () => {
    const sample = `# Changelog

## [v1.2.0 - 2027-02-15]

### Türkçe Notlar
- **Yeni mod** eklendi.
- \`ota-manifest.json\` doğrulaması güncellendi.

### English Notes
- Added **new mode**.
- Updated \`ota-manifest.json\` validation.

## [v1.1.0 - 2027-01-01]

### Türkçe Notlar
- Eski sürüm.
`;
    const extracted = extractLatestChangelog(sample, '1.0.0', '2027-01-01');
    expect(extracted.version).toBe('1.2.0');
    expect(extracted.releaseDate).toBe('2027-02-15');
    expect(extracted.displayVersion).toBe('v1.2.0 - 2027-02-15');
    expect(extracted.notesTr).toContain('Yeni mod eklendi.');
    expect(extracted.notesTr).toContain('ota-manifest.json doğrulaması güncellendi.');
    expect(extracted.notesEn).toContain('Added new mode.');
    expect(extracted.releaseBody).toContain('## v1.2.0 - 2027-02-15');
    expect(extracted.releaseBody).not.toContain('Eski sürüm.');
  });

  it('guarantees strictly unique version strings with -bN suffixes when prior releases exist', () => {
    // Unused base version passes straight through
    expect(resolveUniqueOtaVersion('1.2.0', ['ota-v1.1.0-2027-01-01'], 5)).toBe('1.2.0');

    // Existing base version triggers -bN suffix
    expect(resolveUniqueOtaVersion('1.1.0', ['ota-v1.1.0-2027-01-01'], 4)).toBe('1.1.0-b4');

    // Existing -bN builds & legacy -rN tags always advance strictly higher
    expect(
      resolveUniqueOtaVersion(
        '1.1.0',
        ['ota-v1.1.0-2027-01-01', 'ota-v1.1.0-b9-2027-01-02', 'ota-v1.1.0-2027-01-02-r12'],
        10,
      ),
    ).toBe('1.1.0-b13');

    // Deterministic SemVer ordering with -bN suffixes
    expect(compareVersions('1.1.0-b1', '1.1.0')).toBeGreaterThan(0);
    expect(compareVersions('1.1.0-b10', '1.1.0-b2')).toBeGreaterThan(0);
    expect(compareVersions('1.1.1', '1.1.0-b99')).toBeGreaterThan(0);
  });

  it('formats relative release timestamps in both English and Turkish', () => {
    const now = Date.parse('2027-01-01T14:00:00Z');
    expect(formatRelativeReleaseTime('2027-01-01T13:59:45Z', 'en', now)).toBe(
      'update released just now',
    );
    expect(formatRelativeReleaseTime('2027-01-01T13:53:00Z', 'en', now)).toBe(
      'update released 7 minutes ago',
    );
    expect(formatRelativeReleaseTime('2027-01-01T13:53:00Z', 'tr', now)).toBe(
      'güncelleme 7 dakika önce yayınlandı',
    );
    expect(formatRelativeReleaseTime('2027-01-01T12:00:00Z', 'en', now)).toBe(
      'update released 2 hours ago',
    );
    expect(formatRelativeReleaseTime('2026-12-29T14:00:00Z', 'tr', now)).toBe(
      'güncelleme 3 gün önce yayınlandı',
    );
    expect(formatRelativeReleaseTime('invalid-date', 'en', now)).toBe('');
  });

  it('derives GitHub Releases API URLs and parses deduplicated newest-first release lists (max 10)', () => {
    expect(
      deriveGitHubReleasesApiUrl(
        'https://github.com/amilcakmak/Noob-Ways/releases/latest/download/ota-manifest.json',
      ),
    ).toBe('https://api.github.com/repos/amilcakmak/Noob-Ways/releases?per_page=20');
    expect(deriveGitHubReleasesApiUrl('https://example.com/ota.json')).toBeNull();
    expect(
      deriveGitHubReleasesApiUrl(
        'https://example.com/ota.json',
        'https://custom.example/releases',
      ),
    ).toBe('https://custom.example/releases');

    const rawReleases = Array.from({length: 12}, (_, i) => ({
      tag_name: `ota-v1.1.0-b${i + 1}-2027-01-01`,
      name: `v1.1.0-b${i + 1} - 2027-01-01`,
      published_at: new Date(Date.parse('2027-01-01T10:00:00Z') + i * 60_000).toISOString(),
      draft: false,
      prerelease: false,
      body: '### Türkçe Notlar\n- **Hız** iyileşti.\n\n### English Notes\n- Speed improved.',
      assets: [
        {
          name: 'dist.zip',
          size: 1_200_000 + i * 1000,
          browser_download_url: `https://github.com/amilcakmak/Noob-Ways/releases/download/ota-v1.1.0-b${i + 1}/dist.zip`,
        },
        {
          name: 'ota-manifest.json',
          size: 512,
          browser_download_url: `https://github.com/amilcakmak/Noob-Ways/releases/download/ota-v1.1.0-b${i + 1}/ota-manifest.json`,
        },
      ],
    }));

    // Add a duplicate version & a draft release that must be filtered out
    rawReleases.push({
      ...rawReleases[0],
      draft: true,
    });
    rawReleases.push({
      ...rawReleases[11],
      tag_name: 'ota-v1.1.0-b12-dup-2027-01-01',
    });

    const parsed = parseGitHubReleases(rawReleases, 10);
    expect(parsed.length).toBe(10);
    expect(parsed[0].version).toBe('1.1.0-b12');
    expect(parsed[9].version).toBe('1.1.0-b3');
    expect(parsed[0].notesTr).toBe('Hız iyileşti.');
    expect(parsed[0].notesEn).toBe('Speed improved.');
    expect(parsed[0].manifestUrl).toContain('ota-manifest.json');
  });

  it('defaults to public GitHub Releases URLs when env vars are unset', () => {
    expect(OTA_DEFAULT_BASE_URL).toBe(
      'https://github.com/amilcakmak/Noob-Ways/releases/latest/download',
    );
    expect(OTA_DEFAULT_MANIFEST_URL).toBe(`${OTA_DEFAULT_BASE_URL}/ota-manifest.json`);
    expect(OTA_DEFAULT_HISTORY_URL).toBe(`${OTA_DEFAULT_BASE_URL}/ota-history.json`);
    expect(OTA_MANIFEST_URL).toMatch(/^https:\/\//);
  });

  it('derives sibling ota-history.json URLs for GitHub Releases, custom domains, and R2 mirrors', () => {
    expect(
      deriveOtaHistoryUrl(
        'https://github.com/amilcakmak/Noob-Ways/releases/latest/download/ota-manifest.json',
      ),
    ).toBe('https://github.com/amilcakmak/Noob-Ways/releases/latest/download/ota-history.json');
    expect(deriveOtaHistoryUrl('https://pub-b4cdf6543bb54dd5a4088e294d79a3e3.r2.dev/ota-manifest.json')).toBe(
      'https://pub-b4cdf6543bb54dd5a4088e294d79a3e3.r2.dev/ota-history.json',
    );
    expect(deriveOtaHistoryUrl('https://ota.example.com/v1/ota-manifest.json')).toBe(
      'https://ota.example.com/v1/ota-history.json',
    );
    expect(
      deriveOtaHistoryUrl(
        'https://github.com/amilcakmak/Noob-Ways/releases/latest/download/ota-manifest.json',
        'https://custom.example.com/history.json',
      ),
    ).toBe('https://custom.example.com/history.json');
  });

  it('prefers GitHub Releases dist.zip over legacy r2.dev URLs when resolving downloads', () => {
    const ghZip =
      'https://github.com/amilcakmak/Noob-Ways/releases/download/ota-v1.1.0-b9-2027-01-01/dist.zip';
    const r2Zip = 'https://pub-b4cdf6543bb54dd5a4088e294d79a3e3.r2.dev/releases/1.1.0-b9/dist.zip';
    const customZip = 'https://ota.example.com/releases/1.1.0-b9/dist.zip';

    expect(isGitHubReleaseUrl(ghZip)).toBe(true);
    expect(isGitHubReleaseUrl(r2Zip)).toBe(false);
    expect(isR2DevUrl(r2Zip)).toBe(true);
    expect(isR2DevUrl(ghZip)).toBe(false);

    // GitHub API entry must NOT be overwritten by older manifest pointing to r2.dev
    expect(preferGitHubZipUrl(ghZip, r2Zip)).toBe(ghZip);
    // Older r2.dev entry SHOULD upgrade to GitHub Release URL when available
    expect(preferGitHubZipUrl(r2Zip, ghZip)).toBe(ghZip);
    // Non-r2 custom domains continue to win when explicitly enriched
    expect(preferGitHubZipUrl(ghZip, customZip)).toBe(customZip);
    expect(preferGitHubZipUrl(ghZip, undefined)).toBe(ghZip);
  });

  it('merges, deduplicates, collects versions, and parses R2 ota-history.json (max 10)', () => {
    const validHash = 'c'.repeat(64);
    const existing = Array.from({length: 11}, (_, i) => ({
      version: `1.1.0-b${i + 1}`,
      zipUrl: `${OTA_DEFAULT_BASE_URL}/releases/1.1.0-b${i + 1}/dist.zip`,
      sha256: validHash,
      sizeBytes: 1_500_000 + i * 100,
      forceUpdate: false,
      publishedAt: new Date(Date.parse('2027-01-01T10:00:00Z') + i * 60_000).toISOString(),
    }));
    const newest = {
      version: '1.1.0-b12',
      zipUrl: `${OTA_DEFAULT_BASE_URL}/releases/1.1.0-b12/dist.zip`,
      sha256: validHash,
      sizeBytes: 1_600_000,
      forceUpdate: false,
      publishedAt: '2027-01-01T10:20:00Z',
    };

    const merged = mergeOtaHistory(existing, newest, 10);
    expect(merged.length).toBe(10);
    expect(merged[0].version).toBe('1.1.0-b12');
    expect(merged[9].version).toBe('1.1.0-b3');

    const known = collectKnownVersions(merged, {version: '1.1.0-b99'});
    expect(known).toContain('1.1.0-b12');
    expect(known).toContain('1.1.0-b99');

    // Duplicate + insecure entries are filtered cleanly
    const parsed = parseOtaHistory(
      {
        releases: [
          ...merged,
          newest,
          {version: '9.9.9', zipUrl: 'http://insecure.example/dist.zip'},
        ],
      },
      10,
    );
    expect(parsed.length).toBe(10);
    expect(parsed[0].version).toBe('1.1.0-b12');
    expect(parsed[0].source).toBe('r2');
    expect(parsed[0].sha256).toBe(validHash);
  });

  it('ignores builtin APK versionName when resolving active OTA bundle version', () => {
    // Exact payload observed in Android Logcat on first launch
    expect(resolveActiveBundleVersion('builtin', '1.0', '1.1.0')).toBe('1.1.0');
    expect(resolveActiveBundleVersion('', '1.0', '1.1.0')).toBe('1.1.0');
    expect(resolveActiveBundleVersion('bundle-abc123', 'builtin', '1.1.0')).toBe('1.1.0');
    expect(resolveActiveBundleVersion('bundle-abc123', '1.1.0-b5', '1.1.0')).toBe('1.1.0-b5');
  });

  it('triggers WebView fetch fallback only on transport/TLS/timeout errors', () => {
    expect(shouldFallbackToWebFetch('Unable to parse TLS packet header')).toBe(true);
    expect(shouldFallbackToWebFetch('Request timed out (10000ms)')).toBe(true);
    expect(shouldFallbackToWebFetch('java.net.SocketTimeoutException')).toBe(true);
    expect(shouldFallbackToWebFetch('HTTP 404: Not Found')).toBe(false);
    expect(shouldFallbackToWebFetch('HTTP 500')).toBe(false);
    expect(shouldFallbackToWebFetch('Invalid JSON response: Unexpected token')).toBe(false);
    expect(shouldFallbackToWebFetch('')).toBe(false);
  });

  it('caps diagnostic log ring buffer and formats shareable plain-text reports', () => {
    let logs = [] as ReturnType<typeof appendDiagnosticLog>;
    for (let i = 1; i <= 5; i++) {
      logs = appendDiagnosticLog(
        logs,
        {id: i, timestamp: `12:00:0${i}`, level: i === 5 ? 'error' : 'info', tag: 'test', message: `msg-${i}`},
        3,
      );
    }
    expect(logs.length).toBe(3);
    expect(logs[0].message).toBe('msg-3');
    expect(logs[2].message).toBe('msg-5');

    const report = formatDiagnosticReport(
      {
        bundleId: 'builtin',
        bundleVersion: '1.0',
        nativeVersion: '1.0',
        activeVersion: '1.1.0',
        manifestUrl: OTA_DEFAULT_MANIFEST_URL,
        historyUrl: OTA_DEFAULT_HISTORY_URL,
        manifestSource: 'default',
      },
      logs,
    );
    expect(report).toContain('activeVersion=1.1.0');
    expect(report).toContain('bundleId=builtin');
    expect(report).toContain(`historyUrl=${OTA_DEFAULT_HISTORY_URL}`);
    expect(report).toContain('[ERROR] [test] msg-5');
  });
});

describe('voxel biome infection wave math', () => {
  it('cycles through all 5 biomes seamlessly', () => {
    expect(VOXEL_BIOMES.length).toBe(5);
    expect(nextBiomeIndex(0)).toBe(1);
    expect(nextBiomeIndex(VOXEL_BIOMES.length - 1)).toBe(0);
  });

  it('keeps blocks uninfected while wave is inactive and flips them as radius expands', () => {
    const wave: InfectionWaveState = {
      originX: 24,
      originZ: 24,
      radius: 10,
      maxRadius: 48,
      seedOffset: 0,
      active: false,
    };
    expect(sampleBlockInfection(24, 24, wave).infected).toBe(false);

    wave.active = true;
    const center = sampleBlockInfection(24, 24, wave);
    expect(center.infected).toBe(true);
    expect(center.frontier).toBe(0);

    const farCorner = sampleBlockInfection(0, 0, wave);
    expect(farCorner.infected).toBe(false);

    wave.radius = 60;
    expect(sampleBlockInfection(0, 0, wave).infected).toBe(true);
  });

  it('produces an organic non-uniform infection distance around origin', () => {
    const wave: InfectionWaveState = {
      originX: 24,
      originZ: 24,
      radius: 10,
      maxRadius: 48,
      seedOffset: 1.5,
      active: true,
    };
    const d1 = infectionWaveDistance(34, 24, wave);
    const d2 = infectionWaveDistance(24, 34, wave);
    expect(d1).not.toBeCloseTo(d2, 2);
  });
});
