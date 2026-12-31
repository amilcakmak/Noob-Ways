import React, {useState} from 'react';
import {Dice5, Mail, Shield, UserCheck} from 'lucide-react';
import {
  signInAsGuestCloud,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../../cloud/cloudSync';
import {publishPlayerLeaderboardEntry} from '../../cloud/leaderboardService';
import type {useGameEngine} from '../../hooks/useGameEngine';
import {t} from '../../localization';
import {
  USERNAME_MAX_LENGTH,
  generateRandomPlayerName,
  isValidUsername,
  sanitizeUsernameInput,
} from '../../progression/randomName';

interface LaunchAuthModalProps {
  open: boolean;
  engine: ReturnType<typeof useGameEngine>;
}

export const LaunchAuthModal: React.FC<LaunchAuthModalProps> = ({open, engine}) => {
  const {save} = engine;
  const lang = save.settings.language;
  const tr = lang === 'tr';

  const initialName =
    save.profile.username && save.profile.username !== 'Adventurer'
      ? save.profile.username
      : '';
  const [nameInput, setNameInput] = useState(initialName);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [emailMode, setEmailMode] = useState<'login' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const cleanName = sanitizeUsernameInput(nameInput);
  const nameValid = isValidUsername(cleanName);

  const ensureValidName = (): string | null => {
    if (!nameValid) {
      setErrorMsg(
        tr
          ? 'Lütfen 2-24 karakter arası bir kullanıcı adı girin veya Rastgele butonuna dokunun.'
          : 'Please enter a username (2-24 characters) or tap Random.',
      );
      return null;
    }
    return cleanName;
  };

  const finalizePlayer = async (
    chosenName: string,
    mode: 'guest' | 'cloud',
    uid: string | null,
  ) => {
    engine.completeOnboarding(chosenName, mode, uid);
    if (uid) {
      const nextSnapshot = {
        ...save,
        accountMode: mode,
        userId: uid,
        profile: {...save.profile, username: chosenName, onboardingCompleted: true},
      };
      await publishPlayerLeaderboardEntry(nextSnapshot).catch(() => {});
    }
  };

  const handleRandomName = () => {
    setNameInput(generateRandomPlayerName());
    setErrorMsg(null);
  };

  const handleGuestStart = async () => {
    const valid = ensureValidName();
    if (!valid) return;
    setBusy(true);
    setErrorMsg(null);
    const res = await signInAsGuestCloud(lang);
    if (res.ok && res.user) {
      await finalizePlayer(valid, 'guest', res.user.uid);
    } else {
      // Gracefully continue in local Guest mode even if Anonymous Auth is not enabled yet in Firebase Console.
      await finalizePlayer(valid, 'guest', null);
    }
    setBusy(false);
  };

  const handleGoogleStart = async () => {
    const valid = ensureValidName();
    if (!valid) return;
    setBusy(true);
    setErrorMsg(null);
    const res = await signInWithGoogle();
    if (!res.ok || !res.user) {
      setErrorMsg(res.message);
      setBusy(false);
      return;
    }
    await finalizePlayer(valid, 'cloud', res.user.uid);
    setBusy(false);
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const valid = ensureValidName();
    if (!valid) return;
    if (!email.trim() || password.length < 6) {
      setErrorMsg(
        tr
          ? 'Geçerli bir e-posta ve en az 6 karakterli şifre girin.'
          : 'Enter a valid email and a password of at least 6 characters.',
      );
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const res =
      emailMode === 'signup'
        ? await signUpWithEmail(email, password, valid, lang)
        : await signInWithEmail(email, password, lang);
    if (!res.ok || !res.user) {
      setErrorMsg(res.message);
      setBusy(false);
      return;
    }
    await finalizePlayer(valid, 'cloud', res.user.uid);
    setBusy(false);
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      style={{backgroundColor: 'rgba(8, 4, 15, 0.92)'}}
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'auth_launch_title')}
    >
      <div
        className="nw-panel w-full max-w-[386px] rounded-2xl p-5 space-y-4 overflow-y-auto max-h-[90vh]"
        style={{borderColor: 'var(--nw-border-strong)', boxShadow: 'var(--nw-shadow)'}}
      >
        <div className="text-center space-y-1">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-2xl border mb-1" style={{borderColor: 'var(--nw-accent)', backgroundColor: 'var(--nw-magic-soft)'}}>
            <Shield className="w-5 h-5" style={{color: 'var(--nw-accent)'}} />
          </div>
          <h1 className="font-display text-lg font-bold tracking-wide" style={{color: 'var(--nw-accent)'}}>
            {t(lang, 'auth_launch_title')}
          </h1>
          <p className="text-xs" style={{color: 'var(--nw-text-muted)'}}>
            {t(lang, 'auth_launch_sub')}
          </p>
        </div>

        {/* Mandatory Username Field + Random Generator Button */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold block" style={{color: 'var(--nw-text)'}}>
            {t(lang, 'auth_username_label')}
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={nameInput}
              maxLength={USERNAME_MAX_LENGTH}
              onChange={(e) => {
                setNameInput(e.target.value);
                setErrorMsg(null);
              }}
              placeholder={tr ? 'Örn: DemirYürek' : 'e.g. IronHeart'}
              className="nw-panel-elevated flex-1 min-h-[44px] rounded-xl px-3 text-sm font-medium focus:outline-none focus:ring-2"
              style={{borderColor: nameValid ? 'var(--nw-accent)' : 'var(--nw-border)'}}
            />
            <button
              type="button"
              onClick={handleRandomName}
              className="nw-btn-secondary min-h-[44px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              <Dice5 className="w-4 h-4" style={{color: 'var(--nw-accent)'}} />
              <span>{t(lang, 'auth_random_btn')}</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div
            className="text-[11px] px-3 py-2 rounded-xl border"
            style={{
              backgroundColor: 'rgba(239, 91, 114, 0.12)',
              borderColor: 'var(--nw-danger)',
              color: 'var(--nw-danger)',
            }}
          >
            {errorMsg}
          </div>
        )}

        {/* Account Provider Options */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogleStart()}
            className="nw-btn-primary w-full min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-2"
          >
            <UserCheck className="w-4 h-4" />
            <span>{t(lang, 'auth_google_btn')}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGuestStart()}
            className="nw-btn-secondary w-full min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2"
          >
            <span>{t(lang, 'auth_guest_btn')}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setShowEmailForm((prev) => !prev);
              setErrorMsg(null);
            }}
            className="nw-btn-secondary w-full min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2"
          >
            <Mail className="w-4 h-4" style={{color: 'var(--nw-accent)'}} />
            <span>{t(lang, 'auth_email_toggle')}</span>
          </button>
        </div>

        {/* Inline Email Sign-In / Sign-Up Form */}
        {showEmailForm && (
          <form onSubmit={(e) => void handleEmailSubmit(e)} className="pt-2 border-t space-y-2.5" style={{borderColor: 'var(--nw-border)'}}>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl border" style={{backgroundColor: 'var(--nw-bg-elevated)', borderColor: 'var(--nw-border)'}}>
              <button
                type="button"
                onClick={() => setEmailMode('signup')}
                className="min-h-[34px] rounded-lg text-[11px] font-semibold"
                style={{
                  backgroundColor: emailMode === 'signup' ? 'var(--nw-accent)' : 'transparent',
                  color: emailMode === 'signup' ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
                }}
              >
                {tr ? 'Kayıt Ol' : 'Sign Up'}
              </button>
              <button
                type="button"
                onClick={() => setEmailMode('login')}
                className="min-h-[34px] rounded-lg text-[11px] font-semibold"
                style={{
                  backgroundColor: emailMode === 'login' ? 'var(--nw-accent)' : 'transparent',
                  color: emailMode === 'login' ? 'var(--nw-accent-text)' : 'var(--nw-text-muted)',
                }}
              >
                {tr ? 'Giriş Yap' : 'Sign In'}
              </button>
            </div>

            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={tr ? 'E-posta adresi' : 'Email address'}
              className="nw-panel-elevated w-full min-h-[42px] rounded-xl px-3 text-xs focus:outline-none"
              autoComplete="email"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={tr ? 'Şifre (en az 6 karakter)' : 'Password (min 6 chars)'}
              className="nw-panel-elevated w-full min-h-[42px] rounded-xl px-3 text-xs focus:outline-none"
              autoComplete={emailMode === 'signup' ? 'new-password' : 'current-password'}
            />
            <button
              type="submit"
              disabled={busy}
              className="nw-btn-primary w-full min-h-[44px] rounded-xl text-xs font-bold"
            >
              {busy
                ? tr
                  ? 'İşleniyor…'
                  : 'Please wait…'
                : emailMode === 'signup'
                  ? tr
                    ? 'E-posta ile Kayıt Ol ve Başla'
                    : 'Sign Up & Start'
                  : tr
                    ? 'E-posta ile Giriş Yap'
                    : 'Sign In'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
