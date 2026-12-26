// Whether this device runs the app as a menu screen (TV mode) instead of showing the sign-in.
import * as Device from 'expo-device';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { prefs } from './storage';
import { tvModeOn } from './tv-core';

export const IS_TV = Platform.isTV || Device.deviceType === Device.DeviceType.TV;

let mode: boolean | null = null; // null = not read yet
const subs = new Set<() => void>();
const set = (on: boolean) => { mode = on; for (const fn of subs) fn(); };

export async function loadTvMode() { set(tvModeOn(await prefs.get('tv').catch(() => null), IS_TV)); }
export async function setTvMode(on: boolean) { set(on); await prefs.set('tv', on ? '1' : '0').catch(() => {}); }
export function useTvMode(): boolean | null {
  return useSyncExternalStore((fn) => { subs.add(fn); return () => { subs.delete(fn); }; }, () => mode, () => mode);
}
