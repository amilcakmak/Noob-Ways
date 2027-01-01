import {describe, expect, it} from 'vitest';
import {
  compareVersions,
  formatBytes,
  formatDisplayVersion,
  isUpdateAvailable,
  isUpdateMandatory,
  parseOtaManifest,
} from '../ota/otaLogic';
import {extractLatestChangelog} from '../../scripts/extract-changelog.mjs';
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
