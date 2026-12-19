import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { SwipeToDelete } from './components/touch-actions/swipe-to-delete';
import { ownPress } from './own-press';

// #438: the swipe row may capture the pointer on a press; a press on a control inside must not reach it.
function setup() {
  render(
    <SwipeToDelete itemLabel="visit" onDelete={() => {}}>
      <div data-testid="content" onPointerDown={ownPress}>
        <p>Plain text</p>
        <button type="button">Edit</button>
        <a href="/visits">Prescribed medication</a>
      </div>
    </SwipeToDelete>,
  );
  const row = screen.getByTestId('content').parentElement as HTMLElement;
  const capture = vi.fn();
  row.setPointerCapture = capture;
  return capture;
}

test('a press on a button or a link stays with the control', () => {
  const capture = setup();
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Edit' }), { pointerId: 1 });
  fireEvent.pointerDown(screen.getByRole('link', { name: 'Prescribed medication' }), {
    pointerId: 1,
  });
  expect(capture).not.toHaveBeenCalled();
});

test('a press on plain area still reaches the swipe row', () => {
  const capture = setup();
  fireEvent.pointerDown(screen.getByText('Plain text'), { pointerId: 3 });
  expect(capture).toHaveBeenCalledWith(3);
});
