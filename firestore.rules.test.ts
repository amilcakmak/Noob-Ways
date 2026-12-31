import fs from 'node:fs';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import {sanitizeSaveForCloud} from './src/cloud/cloudSync';
import {createDefaultSave} from './src/storage/saveService';

const rulesPath = path.resolve(import.meta.dirname, 'firestore.rules');
const blueprintPath = path.resolve(import.meta.dirname, 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
  entities: Record<string, {required?: string[]}>;
  firestore: Record<string, unknown>;
};

describe('Firebase Security Rules & Blueprint Invariants', () => {
  it('enforces default-deny catch-all at top of ruleset', () => {
    expect(rulesText).toMatch(/match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  });

  it('covers every collection declared in firebase-blueprint.json', () => {
    expect(Object.keys(blueprint.firestore)).toEqual(
      expect.arrayContaining([
        '/users/{userId}',
        '/users/{userId}/private/{docId}',
        '/users/{userId}/saves/{saveId}',
        '/leaderboard/{entryId}',
      ]),
    );
    expect(rulesText).toContain('match /users/{userId}');
    expect(rulesText).toContain('match /private/{docId}');
    expect(rulesText).toContain('match /saves/{saveId}');
    expect(rulesText).toContain('match /leaderboard/{entryId}');
  });

  it('blocks list scraping, enforces email_verified writes, and isolates PII', () => {
    expect(rulesText.match(/allow list: if false;/g)?.length).toBeGreaterThanOrEqual(3);
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain("docId == 'profile'");
    expect(rulesText).toContain("saveId == 'main'");
    expect(rulesText).toContain("existing().entryType == 'player'");
    expect(rulesText).toContain("allow list: if resource.data.entryType in ['player', 'bot'];");
  });

  it('enforces Dirty Dozen guards (ownerId, createdAt/updatedAt server time, hasAll/hasOnly, Master Gate)', () => {
    expect(rulesText).toContain('incoming().ownerId == existing().ownerId');
    expect(rulesText).toContain('incoming().createdAt == existing().createdAt');
    expect(rulesText).toContain('ts == request.time');
    expect(rulesText).toContain('data.keys().hasAll(');
    expect(rulesText).toContain('data.keys().hasOnly(');
    expect(rulesText).toContain('affectedKeys().hasOnly(');
    expect(rulesText).toContain('isParentAccountOwner(userId)');
    expect(rulesText).toContain('parentAccountExistsAfter(userId)');
    expect(rulesText).toContain('p.party.size() >= 1 && p.party.size() <= 3');
  });

  it('sanitizes cloud saves to satisfy blueprint and rule boundaries', () => {
    const base = createDefaultSave();
    base.profile.username = 'A'.repeat(200);
    base.party = ['demirkan', 'alin', 'kael', 'lina'] as unknown as typeof base.party;
    base.economy.transactions = Array.from({length: 120}, (_, i) => ({
      id: `tx_${i}`,
      currency: 'gold' as const,
      delta: 1,
      reason: 'test',
      timestamp: Date.now(),
    }));
    const cleaned = sanitizeSaveForCloud(base, 'uid_test_123');
    expect(cleaned.accountMode).toBe('cloud');
    expect(cleaned.userId).toBe('uid_test_123');
    expect(cleaned.profile.username.length).toBeLessThanOrEqual(80);
    expect(cleaned.party.length).toBe(3);
    expect(cleaned.economy.transactions.length).toBe(50);
  });
});
