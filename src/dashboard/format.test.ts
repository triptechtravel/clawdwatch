import { describe, it, expect } from 'vitest';
import {
  LABEL,
  clockTime,
  deliveryTone,
  formatDuration,
  percentile,
  timeAgo,
  timestamp,
  tone,
  uptimePercent,
  parseMrkdwn,
  sentSummary,
} from './format';

const NOW = Date.parse('2026-07-27T13:00:00.000Z');

describe('deliveryTone', () => {
  const at = (msAgo: number) => new Date(NOW - msAgo).toISOString();

  it('reflects a recent delivery outcome', () => {
    expect(deliveryTone({ ok: true, deliveredAt: at(60_000) }, NOW)).toBe('ok');
    expect(deliveryTone({ ok: false, deliveredAt: at(60_000) }, NOW)).toBe('down');
  });

  it('ages an old failure down to unknown rather than leaving it red', () => {
    // The bug this guards: alerts are sparse, so a failure from days ago stayed
    // "latest" and pinned the notifier red until the next alert happened to fire.
    expect(deliveryTone({ ok: false, deliveredAt: at(6.5 * 86_400_000) }, NOW)).toBe('idle');
    expect(deliveryTone({ ok: true, deliveredAt: at(6.5 * 86_400_000) }, NOW)).toBe('idle');
  });

  it('treats the 24h boundary as stale and anything under it as current', () => {
    expect(deliveryTone({ ok: false, deliveredAt: at(24 * 3600_000 - 1) }, NOW)).toBe('down');
    expect(deliveryTone({ ok: false, deliveredAt: at(24 * 3600_000) }, NOW)).toBe('idle');
  });

  it('does not claim health from an unparseable timestamp', () => {
    expect(deliveryTone({ ok: true, deliveredAt: 'not-a-date' }, NOW)).toBe('idle');
  });
});

describe('tone', () => {
  it('maps every status to a class token', () => {
    expect(tone('healthy')).toBe('ok');
    expect(tone('degraded')).toBe('warn');
    expect(tone('unhealthy')).toBe('down');
    expect(tone('unknown')).toBe('idle');
  });

  it('labels every status', () => {
    expect(Object.keys(LABEL).sort()).toEqual(['degraded', 'healthy', 'unhealthy', 'unknown']);
    // "Down" reads better than "Unhealthy" in a status pill.
    expect(LABEL.unhealthy).toBe('Down');
  });
});

describe('formatDuration', () => {
  it.each([
    [12_000, '12s'],
    [45 * 60_000, '45m'],
    [2 * 3_600_000, '2h'],
    [(2 * 60 + 10) * 60_000, '2h 10m'],
    [24 * 3_600_000, '1d'],
    [(24 + 3) * 3_600_000, '1d 3h'],
  ])('formats %i as %s', (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected);
  });

  it('clamps a negative duration rather than printing nonsense', () => {
    expect(formatDuration(-5000)).toBe('0s');
  });
});

describe('timeAgo', () => {
  it('says never when there is no timestamp', () => {
    expect(timeAgo(null, NOW)).toBe('never');
  });

  it('collapses the last minute to "just now"', () => {
    expect(timeAgo(new Date(NOW - 30_000).toISOString(), NOW)).toBe('just now');
  });

  it('reports older times as a duration', () => {
    expect(timeAgo(new Date(NOW - 18 * 60_000).toISOString(), NOW)).toBe('18m ago');
  });

  it('survives an unparseable timestamp', () => {
    expect(timeAgo('nonsense', NOW)).toBe('unknown');
  });
});

describe('timestamp', () => {
  it('shows only the time for today', () => {
    const today = new Date(NOW - 60 * 60_000).toISOString();
    expect(timestamp(today, NOW)).toBe(clockTime(today));
  });

  it('adds a date for anything older, so it cannot be misread as today', () => {
    const old = new Date(NOW - 3 * 86_400_000).toISOString();
    const rendered = timestamp(old, NOW);
    expect(rendered).not.toBe(clockTime(old));
    expect(rendered).toMatch(/\d+ \w+/);
  });

  it('survives an unparseable timestamp', () => {
    expect(timestamp('nonsense', NOW)).toBe('--:--');
  });
});

describe('uptimePercent', () => {
  it('is null with no samples rather than a misleading 100%', () => {
    expect(uptimePercent([])).toBeNull();
  });

  it('computes the success ratio', () => {
    expect(uptimePercent([{ success: true }, { success: true }, { success: false }])).toBeCloseTo(
      66.67,
      1,
    );
  });

  it('reports a total outage as zero', () => {
    expect(uptimePercent([{ success: false }])).toBe(0);
  });
});

describe('percentile', () => {
  it('is null with no values', () => {
    expect(percentile([], 0.95)).toBeNull();
  });

  it('picks the p95 sample', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(values, 0.95)).toBe(96);
  });

  it('never runs off the end of a short series', () => {
    expect(percentile([5], 0.95)).toBe(5);
    expect(percentile([1, 2], 0.99)).toBe(2);
  });

  it('does not mutate the caller array', () => {
    const values = [3, 1, 2];
    percentile(values, 0.5);
    expect(values).toEqual([3, 1, 2]);
  });
});

describe('parseMrkdwn', () => {
  it('splits the styles clawdwatch emits', () => {
    expect(parseMrkdwn('*API* is `500` _now_ <https://x.test|see>')).toEqual([
      { text: 'API', style: 'bold' },
      { text: ' is ' },
      { text: '500', style: 'code' },
      { text: ' ' },
      { text: 'now', style: 'italic' },
      { text: ' ' },
      { text: 'see', style: 'link', href: 'https://x.test' },
    ]);
  });

  it('leaves markup and unknown syntax as literal text', () => {
    expect(parseMrkdwn('<script>x</script> ~strike~')).toEqual([
      { text: '<script>x</script> ~strike~' },
    ]);
  });

  it('only links http(s) URLs', () => {
    expect(parseMrkdwn('<javascript:alert(1)|click>')).toEqual([
      { text: '<javascript:alert(1)|click>' },
    ]);
  });
});

describe('sentSummary', () => {
  it('uses the Slack header', () => {
    const payload = { attachments: [{ blocks: [{ type: 'header', text: { type: 'plain_text', text: 'Recovered — 1 endpoint' } }] }] };
    expect(sentSummary(payload, 'x')).toBe('Recovered — 1 endpoint');
  });

  it('describes a raw alert event', () => {
    expect(sentSummary({ kind: 'opened', check: { name: 'API' } }, 'x')).toBe('opened — API');
  });

  it('falls back when the payload is unknown', () => {
    expect(sentSummary(null, 'opened')).toBe('opened');
  });
});
