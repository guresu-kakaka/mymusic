import { NativeEventEmitter, NativeModules, Platform } from 'react-native';

interface DesktopLyricsNativeModule {
  hasPermission(): Promise<boolean>;
  requestPermission(): Promise<boolean>;
  show(): Promise<boolean>;
  hide(): Promise<boolean>;
  setLocked(locked: boolean): Promise<boolean>;
  updateLyric(currentLine: string, nextLine: string, title: string): void;
  addListener?(eventName: string): void;
  removeListeners?(count: number): void;
}

const nativeMod: DesktopLyricsNativeModule | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.DesktopLyrics as DesktopLyricsNativeModule | undefined)
    : undefined;

let emitter: NativeEventEmitter | null = null;

function getEmitter(): NativeEventEmitter | null {
  if (!nativeMod) return null;
  if (!emitter) {
    emitter = new NativeEventEmitter(nativeMod as unknown as never);
  }
  return emitter;
}

export const DesktopLyricsBridge = {
  isSupported(): boolean {
    return Boolean(nativeMod);
  },

  async hasPermission(): Promise<boolean> {
    if (!nativeMod) return false;
    try {
      return await nativeMod.hasPermission();
    } catch {
      return false;
    }
  },

  async requestPermission(): Promise<boolean> {
    if (!nativeMod) return false;
    try {
      return await nativeMod.requestPermission();
    } catch {
      return false;
    }
  },

  async show(): Promise<boolean> {
    if (!nativeMod) return false;
    try {
      return await nativeMod.show();
    } catch {
      return false;
    }
  },

  async hide(): Promise<boolean> {
    if (!nativeMod) return false;
    try {
      return await nativeMod.hide();
    } catch {
      return false;
    }
  },

  async setLocked(locked: boolean): Promise<boolean> {
    if (!nativeMod) return false;
    try {
      return await nativeMod.setLocked(locked);
    } catch {
      return false;
    }
  },

  updateLyric(currentLine: string, nextLine: string, title: string): void {
    if (!nativeMod) return;
    try {
      nativeMod.updateLyric(currentLine, nextLine, title);
    } catch {
      // Ignore native call error
    }
  },

  onClosed(callback: () => void): () => void {
    const em = getEmitter();
    if (!em) return () => {};
    const sub = em.addListener('DesktopLyricsClosed', callback);
    return () => sub.remove();
  },

  onLocked(callback: () => void): () => void {
    const em = getEmitter();
    if (!em) return () => {};
    const sub = em.addListener('DesktopLyricsLocked', callback);
    return () => sub.remove();
  },
};
