// Mutable per-frame state (no React) plus a small store for UI that does re-render.
import { create } from 'zustand';

export const drive = {
  /** scroll position as a scene index: 0 hero, 1..7 departments, 8 closing */
  pRaw: 0,
  p: 0,
  /** desktop layout leaves room for the text column on the left */
  wide: true,
  reduced: false,
  /** explore mode: the department the camera flies to (-1 = free orbit) */
  focus: -1,
};

interface UI { mode: 'scroll' | 'explore'; scene: number; ready: boolean; focus: number; touring: boolean; set: (s: Partial<UI>) => void }
export const useUI = create<UI>((set) => ({ mode: 'scroll', scene: 0, ready: false, focus: -1, touring: false, set: (s) => set(s) }));
