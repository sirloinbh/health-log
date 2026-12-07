import { screen } from '@testing-library/react';

/**
 * The sidebar's "Main menu". The shell renders three landmarks with that name (the phone's bottom tab bar, the rail
 * and the sidebar; CSS shows one per width), so a test that clicks a menu link picks the sidebar one.
 */
export function mainMenu(): HTMLElement {
  const nav = screen
    .getAllByRole('navigation', { name: 'Main menu', hidden: true })
    .find((item) => item.closest('aside') !== null && item.dataset['slot'] !== 'navigation-rail');
  if (!nav) throw new Error('No sidebar main menu');
  return nav;
}
