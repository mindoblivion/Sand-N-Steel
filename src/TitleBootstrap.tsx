import React, { useCallback, useEffect, useState } from 'react';
import { TitleScreen } from './components/hub/TitleScreen';
import { loadSavedProfile, wasStoredSaveQuarantined } from './services/storage';
import { preloadTitleStage } from './utils/preloadAssets';
import { getSettings, updateSettings } from './services/settings';
import { sounds } from './audio/soundEffects';
import { music } from './audio/musicEngine';
import type { PlayerProfile } from './types/game';
import type { AppProps } from './App';

type RuntimeScreen = 'title' | 'create_character' | 'city_3d';
type RuntimeAction = 'settings' | 'drive' | 'google' | 'facebook' | 'apple' | 'microsoft' | 'email' | 'new-character';
type RuntimeProps = AppProps;

/** The title-only shell. The gameplay graph is loaded only after an explicit user action. */
export function TitleBootstrap() {
  const [savedProfile] = useState<PlayerProfile | null>(() => loadSavedProfile());
  const [saveQuarantineNotice] = useState(() => wasStoredSaveQuarantined());
  const [isMuted, setIsMuted] = useState(() => getSettings().muted);
  const [runtime, setRuntime] = useState<{ Component: React.ComponentType<RuntimeProps>; props: RuntimeProps } | null>(null);

  useEffect(() => {
    try { music.init(sounds.getAudioContext()); } catch { /* audio is best effort */ }
    sounds.setMuted(isMuted);
    music.setMuted(isMuted);
  }, [isMuted]);

  const launchRuntime = useCallback((screen: RuntimeScreen, action?: RuntimeAction) => {
    // This is deliberately inside the explicit Continue/Play path; initial title mount
    // and account/settings entry do not preload the gameplay stage.
    if (!action || action === 'new-character') preloadTitleStage();
    void import('./App').then(({ default: App }) => {
      // App is imported only after a title action and receives the title's already-resolved handoff.
      setRuntime({
        Component: App,
        props: { initialProfile: savedProfile, currentScreen: screen, initialTitleAction: action, initialSaveQuarantineNotice: saveQuarantineNotice },
      });
    });
  }, [savedProfile, saveQuarantineNotice]);

  const toggleMute = () => {
    const next = !isMuted;
    updateSettings({ muted: next });
    setIsMuted(next);
  };

  const action = (name: RuntimeAction) => launchRuntime('title', name);

  if (runtime) {
    const Runtime = runtime.Component;
    return <Runtime {...runtime.props} />;
  }

  return (
    <TitleScreen
      savedProfile={savedProfile}
      saveQuarantineNotice={saveQuarantineNotice}
      onContinueAdventure={() => launchRuntime('city_3d')}
      // SAVE-SAFETY — never straight into creation: an unreadable stored save
      // reads as no profile here, so this tap must pass App's overwrite gate
      // (`beginCharacterCreation`), which confirms before anything is replaced.
      onNewCharacter={() => action('new-character')}
      onOpenDriveSync={() => action('drive')}
      onToggleMute={toggleMute}
      isMuted={isMuted}
      onOpenSettings={() => action('settings')}
      onGoogleSignIn={() => action('google')}
      isGoogleLoading={false}
      onFacebookSignIn={() => action('facebook')}
      isFacebookLoading={false}
      onAppleSignIn={() => action('apple')}
      isAppleLoading={false}
      onMicrosoftSignIn={() => action('microsoft')}
      isMicrosoftLoading={false}
      onEmailSignIn={() => action('email')}
    />
  );
}

export default TitleBootstrap;
