/**
 * Future-compatible audio abstraction layer.
 * Audio & music assets are intentionally deferred in this phase, so all calls are safe no-ops.
 */
export interface AudioService {
  setSoundEnabled(enabled: boolean): void;
  setMusicEnabled(enabled: boolean): void;
  playSfx(key: 'hit' | 'crit' | 'heal' | 'skill' | 'victory' | 'defeat' | 'upgrade' | 'ui'): void;
  playMusic(track: 'dungeon' | 'boss' | 'pvp'): void;
  stopMusic(): void;
}

class DeferredAudioService implements AudioService {
  private soundEnabled = false;
  private musicEnabled = false;

  setSoundEnabled(enabled: boolean) {
    this.soundEnabled = enabled;
  }

  setMusicEnabled(enabled: boolean) {
    this.musicEnabled = enabled;
  }

  playSfx() {
    if (!this.soundEnabled) return;
  }

  playMusic() {
    if (!this.musicEnabled) return;
  }

  stopMusic() {}
}

export const audioService: AudioService = new DeferredAudioService();
