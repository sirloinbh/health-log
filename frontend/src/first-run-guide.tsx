import { type ReactNode, useEffect, useState } from 'react';

import { WelcomeScreen } from './components/onboarding/welcome-screen';
import { getSettings, saveSettings, type UserSettings } from './lib/user-settings';

// The first-run guide (#499, project-standards#1327): show what the app does until a person has seen it. It asks for no
// settings, because no screen uses the time zone, the weight unit or the currency yet (#549). The server says
// `saved: false` for a user it has no settings of. "Get started" saves the values it answered, its defaults, so the
// guide stays away in other browsers too; this browser remembers it even if that save fails. A failed load never
// blocks the app: the guide only shows on a clear `saved: false`.
export const SEEN_KEY = 'health-log:first-run-skipped';

function seen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function FirstRunGuide({ children }: { children: ReactNode }) {
  // The defaults of a user who has not seen the guide yet. While the first answer is on its way the app shows as usual:
  // most people have seen it, so they never see a blank screen.
  const [defaults, setDefaults] = useState<UserSettings | null>(null);
  useEffect(() => {
    let live = true;
    getSettings()
      .then(({ settings, saved }) => {
        if (live && !saved && !seen()) setDefaults(settings);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (!defaults) return children;
  return (
    <WelcomeScreen
      title="Welcome to Diet, Sleep and Health Log"
      description="Record your meals, sleep, body and clinic visits in one place, and see how your habits add up."
      highlights={[
        'Log meals, water, sleep and symptoms for each day',
        'Keep clinic visits, medicines and lab results together',
        'Follow your goals on the dashboard and the Level page',
      ]}
      onStart={() => {
        try {
          localStorage.setItem(SEEN_KEY, '1');
        } catch {
          // The save below is enough.
        }
        void saveSettings(defaults).catch(() => undefined);
        setDefaults(null);
      }}
    />
  );
}
