/**
 * The public home of the MCP servers: the one GitHub repository every manifest, plugin and README links to.
 * It lives on the public account, which holds generated exports only.
 */

export const PUBLIC_REPO = 'steyble/steyble-mcp';
export const PUBLIC_REPO_URL = `https://github.com/${PUBLIC_REPO}`;

/** True when the repository exists and is public; false on 404, a private repo or no network. */
export async function publicRepoIsLive(fetchImpl = fetch) {
  try {
    const res = await fetchImpl(`https://api.github.com/repos/${PUBLIC_REPO}`, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'steyble-mcp-pack' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return false;
    const body = await res.json();
    return body?.private === false && body?.full_name?.toLowerCase() === PUBLIC_REPO;
  } catch {
    return false;
  }
}
