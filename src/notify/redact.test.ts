import { describe, expect, it } from 'vitest';
import { redactUrl } from './redact';

describe('redactUrl', () => {
  it('keeps a Slack webhook identifiable but drops its token', () => {
    const shown = redactUrl('https://hooks.slack.com/services/T0001/B0002/abcSECRETxyz');
    expect(shown).toBe('hooks.slack.com/services/T0001/B0002/…');
    expect(shown).not.toContain('SECRET');
  });

  it('shows only the host for any other URL, never the path or query', () => {
    expect(redactUrl('https://inbox.example.com/api/webhooks/123/tok?key=s3cret')).toBe(
      'inbox.example.com/…',
    );
    expect(redactUrl('https://inbox.example.com/')).toBe('inbox.example.com');
  });

  it('does not throw on garbage', () => {
    expect(redactUrl('not a url')).toBe('(invalid URL)');
  });
});
