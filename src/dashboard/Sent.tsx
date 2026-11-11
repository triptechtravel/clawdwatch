import { useCallback, useEffect, useState } from 'react';
import { api, type SentRow } from './api';
import {
  parseMrkdwn,
  sentSummary,
  slackAttachments,
  timeAgo,
  timestamp,
  type SlackAttachment,
} from './format';

/**
 * The sent log: every alert a notifier sent or failed to send, where it went,
 * and the message as sent. Slack messages are drawn roughly as Slack showed
 * them; anything else is shown as the JSON that went over the wire.
 */
export function Sent({ checkNames }: { checkNames: Record<string, string> }) {
  const [rows, setRows] = useState<SentRow[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [notifiers, setNotifiers] = useState<string[]>([]);
  const [notifier, setNotifier] = useState<string | null>(null);
  const [failedOnly, setFailedOnly] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (before?: number) => {
      setLoading(true);
      try {
        const page = await api.sent({ before, notifier: notifier ?? undefined, failed: failedOnly });
        setRows((prev) => (before ? [...prev, ...page.sent] : page.sent));
        setNext(page.next);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load the sent log');
      } finally {
        setLoading(false);
      }
    },
    [notifier, failedOnly],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // The filter chips come from the per-notifier summary, so a notifier that
  // has only ever failed still gets one.
  useEffect(() => {
    void api
      .deliveries()
      .then(({ deliveries }) => setNotifiers(deliveries.map((d) => d.notifier).sort()))
      .catch(() => {});
  }, []);

  return (
    <>
      <div className="toolbar">
        <div className="chips" role="group" aria-label="Filter by notifier">
          <button type="button" className="chip" aria-pressed={notifier === null} onClick={() => setNotifier(null)}>
            All notifiers
          </button>
          {notifiers.map((name) => (
            <button
              key={name}
              type="button"
              className="chip"
              aria-pressed={notifier === name}
              onClick={() => setNotifier(notifier === name ? null : name)}
            >
              {name}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="chip st-down"
          aria-pressed={failedOnly}
          onClick={() => setFailedOnly(!failedOnly)}
        >
          <span className="dot down" />
          Failed only
        </button>
        <div className="spacer" />
        <button className="btn" type="button" onClick={() => void load()} disabled={loading}>
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="sentlist">
        {rows.map((row) => {
          const expanded = open === row.id;
          const name = row.checkId ? (checkNames[row.checkId] ?? row.checkId) : 'All checks';
          return (
            <article key={row.id} className={`sent${row.ok ? '' : ' failed'}`}>
              <button
                type="button"
                className="sent-head"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : row.id)}
              >
                <span className={`dot ${row.ok ? 'ok' : 'down'}`} aria-hidden="true" />
                <span className="sent-when" title={row.deliveredAt}>
                  {timestamp(row.deliveredAt)}
                  <small>{timeAgo(row.deliveredAt)}</small>
                </span>
                <span className="sent-what">
                  <b>{sentSummary(row.payload, row.eventKind)}</b>
                  <span className="sent-where">
                    {name} · <span className="mono">{row.notifier}</span>
                    {row.destination ? <> → {row.destination}</> : null}
                  </span>
                </span>
                <span className={`pill ${row.ok ? 'ok' : 'down'}`}>
                  {row.ok ? 'Delivered' : `Failed ×${row.attempts}`}
                </span>
              </button>

              {expanded && (
                <div className="sent-body">
                  {!row.ok && row.error && <p className="sent-error">{row.error}</p>}
                  <Message payload={row.payload} />
                </div>
              )}
            </article>
          );
        })}

        {!loading && rows.length === 0 && !error && (
          <div className="empty">
            {notifier || failedOnly
              ? 'Nothing sent matches that filter.'
              : 'Nothing sent yet. Alerts appear here as notifiers deliver them.'}
          </div>
        )}
      </div>

      {next !== null && (
        <button className="btn more" type="button" disabled={loading} onClick={() => void load(next)}>
          Older
        </button>
      )}
    </>
  );
}

function Message({ payload }: { payload: unknown }) {
  const [raw, setRaw] = useState(false);
  const slack = slackAttachments(payload);

  if (payload === null || payload === undefined) {
    return <p className="weak">This delivery was recorded before the sent log kept messages.</p>;
  }

  return (
    <>
      {slack && !raw ? (
        slack.map((attachment, i) => <SlackPreview key={i} attachment={attachment} />)
      ) : (
        <pre className="sent-json">{JSON.stringify(payload, null, 2)}</pre>
      )}
      {slack && (
        <button type="button" className="linkbtn" onClick={() => setRaw(!raw)}>
          {raw ? 'Show as Slack showed it' : 'Show the JSON that was sent'}
        </button>
      )}
    </>
  );
}

function Mrkdwn({ text }: { text: string }) {
  return (
    <>
      {parseMrkdwn(text).map((part, i) => {
        switch (part.style) {
          case 'bold':
            return <b key={i}>{part.text}</b>;
          case 'italic':
            return <i key={i}>{part.text}</i>;
          case 'code':
            return <code key={i}>{part.text}</code>;
          case 'link':
            return (
              <a key={i} href={part.href} target="_blank" rel="noreferrer noopener">
                {part.text}
              </a>
            );
          default:
            return <span key={i}>{part.text}</span>;
        }
      })}
    </>
  );
}

function SlackPreview({ attachment }: { attachment: SlackAttachment }) {
  return (
    <div className="slack" style={{ borderLeftColor: attachment.color ?? 'var(--line-2)' }}>
      {(attachment.blocks ?? []).map((block, i) => {
        if (block.type === 'header') return <div key={i} className="slack-h">{block.text?.text}</div>;
        if (block.type === 'divider') return <hr key={i} />;
        if (block.type === 'section' && block.text)
          return (
            <div key={i} className="slack-s">
              <Mrkdwn text={block.text.text} />
            </div>
          );
        if (block.type === 'context')
          return (
            <div key={i} className="slack-c">
              {(block.elements ?? []).map((el, j) => (
                <Mrkdwn key={j} text={el.text ?? ''} />
              ))}
            </div>
          );
        return null;
      })}
    </div>
  );
}
