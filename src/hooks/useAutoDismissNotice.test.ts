import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTICE_TIMEOUT_MS, useAutoDismissNotice } from './useAutoDismissNotice';

describe('useAutoDismissNotice', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('clears the notice after the timeout', () => {
    const { result } = renderHook(() => useAutoDismissNotice());
    act(() => result.current[1]('Paciente registrado.'));
    expect(result.current[0]).toBe('Paciente registrado.');
    act(() => { vi.advanceTimersByTime(NOTICE_TIMEOUT_MS - 1); });
    expect(result.current[0]).toBe('Paciente registrado.');
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current[0]).toBeUndefined();
  });

  it('restarts the timer when a new notice arrives', () => {
    const { result } = renderHook(() => useAutoDismissNotice());
    act(() => result.current[1]('Primero'));
    act(() => { vi.advanceTimersByTime(NOTICE_TIMEOUT_MS - 1000); });
    act(() => result.current[1]('Segundo'));
    act(() => { vi.advanceTimersByTime(NOTICE_TIMEOUT_MS - 1000); });
    expect(result.current[0]).toBe('Segundo');
    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current[0]).toBeUndefined();
  });
});
