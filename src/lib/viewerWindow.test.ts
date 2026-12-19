import { describe, expect, it } from 'vitest';
import { pickViewerScreen, windowFeatures, placementFor, type ScreenLike } from './viewerWindow';

const imac: ScreenLike = { availLeft: 0, availTop: 25, availWidth: 2560, availHeight: 1415, isPrimary: true, isInternal: true };
const side: ScreenLike = { availLeft: 2560, availTop: 0, availWidth: 1920, availHeight: 1080, isPrimary: false, isInternal: false };

describe('viewerWindow', () => {
  it('puts the viewer on the other screen, preferring the iMac built-in one', () => {
    expect(pickViewerScreen([imac, side], side)).toBe(imac);
    expect(pickViewerScreen([imac, side], imac)).toBe(side);
  });
  it('returns nothing with a single screen', () => {
    expect(pickViewerScreen([imac], imac)).toBeUndefined();
  });
  it('builds popup features for the target screen', () => {
    expect(windowFeatures(placementFor(imac))).toBe('popup=yes,left=0,top=25,width=2560,height=1415');
  });
});
