import { describe, expect, it } from 'vitest';
import { googleMapsUrl } from './photo';

describe('googleMapsUrl', () => {
  it('builds a maps search link for places and addresses', () => {
    expect(googleMapsUrl('Jayanagar, Bengaluru')).toBe(
      'https://www.google.com/maps/search/?api=1&query=Jayanagar%2C%20Bengaluru',
    );
    expect(googleMapsUrl('  ')).toBeNull();
    expect(googleMapsUrl(null)).toBeNull();
  });

  it('passes through full http(s) links and rejects other schemes as links', () => {
    expect(googleMapsUrl('https://maps.app.goo.gl/abc123')).toBe('https://maps.app.goo.gl/abc123');
    expect(googleMapsUrl('http://example.test/place')).toBe('http://example.test/place');
    expect(googleMapsUrl('javascript:alert(1)')).toBe(
      'https://www.google.com/maps/search/?api=1&query=javascript%3Aalert(1)',
    );
  });
});
