/**
 * Parse raw JSON-lines network log data.
 * Returns raw connections (with timestamps) + full aggregate graph.
 */
export function processNetworkData(rawLines) {
  const connections = rawLines
    .split('\n')
    .filter(line => line.trim())
    .map(line => JSON.parse(line))
    .sort((a, b) => a.ts - b.ts);

  const graph = aggregateConnections(connections);
  const minTs = connections[0]?.ts ?? 0;
  const maxTs = connections[connections.length - 1]?.ts ?? 0;

  return { connections, graph, minTs, maxTs };
}

/**
 * Aggregate a list of connections into nodes + links for D3.
 */
export function aggregateConnections(connections) {
  const nodeMap = new Map();

  function ensureNode(ip) {
    if (!nodeMap.has(ip)) {
      nodeMap.set(ip, {
        id: ip,
        totalConnections: 0,
        totalBytes: 0,
        ingress: new Map(),
        egress: new Map(),
      });
    }
    return nodeMap.get(ip);
  }

  const edgeKey = (src, dst) => `${src}->${dst}`;
  const edgeMap = new Map();

  for (const conn of connections) {
    const src = conn['id.orig_h'];
    const dst = conn['id.resp_h'];
    const dstPort = conn['id.resp_p'];
    const service = conn['service'] || '';
    const origBytes = conn['orig_bytes'] || 0;
    const respBytes = conn['resp_bytes'] || 0;
    const totalBytes = origBytes + respBytes;

    const srcNode = ensureNode(src);
    srcNode.totalConnections++;
    srcNode.totalBytes += totalBytes;
    const srcEgress = srcNode.egress.get(dstPort) || { count: 0, bytes: 0, service };
    srcEgress.count++;
    srcEgress.bytes += origBytes;
    srcNode.egress.set(dstPort, srcEgress);

    const dstNode = ensureNode(dst);
    dstNode.totalConnections++;
    dstNode.totalBytes += totalBytes;
    const dstIngress = dstNode.ingress.get(dstPort) || { count: 0, bytes: 0, service };
    dstIngress.count++;
    dstIngress.bytes += respBytes;
    dstNode.ingress.set(dstPort, dstIngress);

    const ek = edgeKey(src, dst);
    if (!edgeMap.has(ek)) {
      edgeMap.set(ek, {
        source: src,
        target: dst,
        totalCount: 0,
        totalBytes: 0,
        ports: new Map(),
      });
    }
    const edge = edgeMap.get(ek);
    edge.totalCount++;
    edge.totalBytes += totalBytes;
    const portInfo = edge.ports.get(dstPort) || { count: 0, bytes: 0, service };
    portInfo.count++;
    portInfo.bytes += totalBytes;
    edge.ports.set(dstPort, portInfo);
  }

  const nodes = Array.from(nodeMap.values()).map(n => ({
    id: n.id,
    totalConnections: n.totalConnections,
    totalBytes: n.totalBytes,
    ingress: Array.from(n.ingress.entries())
      .map(([port, info]) => ({ port, ...info }))
      .sort((a, b) => b.count - a.count),
    egress: Array.from(n.egress.entries())
      .map(([port, info]) => ({ port, ...info }))
      .sort((a, b) => b.count - a.count),
  }));

  const links = Array.from(edgeMap.values()).map(e => ({
    source: e.source,
    target: e.target,
    totalCount: e.totalCount,
    totalBytes: e.totalBytes,
    ports: Array.from(e.ports.entries())
      .map(([port, info]) => ({ port, ...info }))
      .sort((a, b) => b.count - a.count),
  }));

  return { nodes, links };
}
