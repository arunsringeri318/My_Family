/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const publicDir = path.join(root, 'public');
const manifest = JSON.parse(readFileSync(path.join(publicDir, 'manifest.json'), 'utf8')) as {
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  scope: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
  shortcuts: Array<{ name: string; url: string; icons?: Array<{ src: string }> }>;
};

function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(file);
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe('PWA manifest', () => {
  it('declares the installable app identity and standalone display', () => {
    expect(manifest.name).toBe('My Family');
    expect(manifest.short_name).toBeTruthy();
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
    expect(manifest.description.length).toBeGreaterThan(20);
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('ships 192px and 512px any and maskable PNG icons with matching dimensions', () => {
    for (const purpose of ['any', 'maskable']) {
      for (const size of [192, 512]) {
        const icon = manifest.icons.find((item) => item.purpose === purpose && item.sizes === `${size}x${size}`);
        expect(icon, `${purpose} ${size}px icon`).toBeDefined();
        expect(icon?.type).toBe('image/png');

        const file = path.join(publicDir, icon!.src);
        expect(existsSync(file)).toBe(true);
        expect(pngSize(file)).toEqual({ width: size, height: size });
      }
    }
  });

  it('keeps every shortcut URL relative to the app base path and its icons valid', () => {
    expect(manifest.shortcuts.length).toBeGreaterThanOrEqual(3);
    for (const shortcut of manifest.shortcuts) {
      expect(shortcut.name).toBeTruthy();
      expect(shortcut.url.startsWith('./')).toBe(true);
      for (const icon of shortcut.icons ?? []) {
        expect(existsSync(path.join(publicDir, icon.src))).toBe(true);
      }
    }
  });
});

describe('PWA wiring', () => {
  it('links the manifest, apple touch icon and app meta tags from index.html', () => {
    const html = readFileSync(path.join(root, 'index.html'), 'utf8');
    expect(html).toContain('<link rel="manifest" href="/manifest.json" />');
    expect(html).toContain('rel="apple-touch-icon"');
    expect(html).toContain('name="apple-mobile-web-app-capable"');
    expect(html).toContain('name="mobile-web-app-capable"');
    expect(html).toContain('name="theme-color"');
    expect(existsSync(path.join(publicDir, 'icons/apple-touch-icon.png'))).toBe(true);
    expect(pngSize(path.join(publicDir, 'icons/apple-touch-icon.png'))).toEqual({ width: 180, height: 180 });
  });

  it('includes a service worker with install, activate and fetch handlers', () => {
    const sw = readFileSync(path.join(publicDir, 'sw.js'), 'utf8');
    expect(sw).toContain("addEventListener('install'");
    expect(sw).toContain("addEventListener('activate'");
    expect(sw).toContain("addEventListener('fetch'");
    expect(sw).toContain('skipWaiting');
    expect(sw).toContain('networkFirstNavigation');
  });
});
