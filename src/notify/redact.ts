/**
 * Show where a URL points without the parts that are credentials.
 *
 * Webhook URLs routinely carry their secret in the path (Slack's
 * `/services/T…/B…/<token>`, Discord's `/api/webhooks/<id>/<token>`) or the
 * query, so the sent log keeps the host and only path segments that look like
 * identifiers, never the last segment of a webhook path, and never the query.
 */
export function redactUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return '(invalid URL)';
  }

  if (url.hostname === 'hooks.slack.com') {
    // /services/T0000/B0000/<token> — team and hook ids identify the channel
    // integration; the token is the credential.
    const [, kind, team, hook] = url.pathname.split('/');
    return team && hook ? `${url.host}/${kind}/${team}/${hook}/…` : `${url.host}/…`;
  }

  return url.pathname === '/' || url.pathname === '' ? url.host : `${url.host}/…`;
}
