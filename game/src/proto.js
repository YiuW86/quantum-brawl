// Shared between the TV host (net.js) and the phone pad (pad.js). Keep free of three.js imports.
export const PLAYER_HEX = ['#ff4d6d', '#34c3ff', '#ffd24f', '#6dff8a'];
export const peerId = (code) => 'qbrawl-v1-' + code;
// dev/testing only: ?ps=host:port points at a self-hosted PeerJS server instead of the public cloud
export function peerOpts() {
  const ps = new URLSearchParams(location.search).get('ps');
  if (!ps) return { debug: 0 };
  const [host, port] = ps.split(':');
  return { debug: 0, host, port: +port || 9000, path: '/', secure: false };
}
