import {useCallback} from 'react';
import type {GameSaveData} from '../core/types';
import {createCombatState} from '../combat/combatEngine';
import {clearGameLocal, saveGameLocal} from '../storage/indexedDb';
import {createDefaultSave, importSaveFromJson} from '../storage/saveService';

type SaveUpdater = (updater: (prev: GameSaveData) => GameSaveData) => void;
type ToastTone = 'info' | 'gold' | 'danger' | 'heal';

export function useSaveActions({
  updateSave,
  pushToast,
  combatRef,
  setCombat,
}: {
  updateSave: SaveUpdater;
  pushToast: (text: string, tone?: ToastTone) => void;
  combatRef: {current: ReturnType<typeof createCombatState>};
  setCombat: (combat: ReturnType<typeof createCombatState>) => void;
}) {
  const setUsername = useCallback((username: string) => {
    updateSave((prev) => ({...prev, profile: {...prev.profile, username: username.trim().slice(0, 20) || 'Adventurer'}}));
  }, [updateSave]);

  const setTutorialStep = useCallback((step: number, completed = false) => {
    updateSave((prev) => ({...prev, profile: {...prev.profile, tutorialStep: step, tutorialCompleted: completed}}));
  }, [updateSave]);

  const importSaveJson = useCallback((json: string) => {
    const res = importSaveFromJson(json);
    if (!res.ok || !res.save) {
      pushToast(res.error ?? 'Import failed.', 'danger');
      return false;
    }
    updateSave(() => res.save!);
    void saveGameLocal(res.save);
    const next = createCombatState(res.save, 'dungeon');
    combatRef.current = next;
    setCombat(next);
    pushToast('Save imported successfully!', 'heal');
    return true;
  }, [pushToast, updateSave]);

  const replaceSave = useCallback((next: GameSaveData) => {
    updateSave(() => next);
    void saveGameLocal(next);
    const c = createCombatState(next, 'dungeon');
    combatRef.current = c;
    setCombat(c);
  }, [updateSave]);

  const wipeSave = useCallback(async () => {
    await clearGameLocal();
    const fresh = createDefaultSave();
    updateSave(() => fresh);
    const c = createCombatState(fresh, 'dungeon');
    combatRef.current = c;
    setCombat(c);
    pushToast('Local save cleared.', 'info');
  }, [pushToast, updateSave]);


  const completeOnboarding = useCallback((username: string, accountMode: 'guest' | 'cloud', userId: string | null) => {
    const clean = username.replace(/\s+/g, ' ').trim().slice(0, 24) || 'Adventurer';
    updateSave((prev) => ({
      ...prev,
      accountMode,
      userId,
      profile: {
        ...prev.profile,
        username: clean,
        onboardingCompleted: true,
      },
    }));
  }, [updateSave]);

  return {setUsername, setTutorialStep, completeOnboarding, importSaveJson, replaceSave, wipeSave};
}