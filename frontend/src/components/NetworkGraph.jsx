import { useEffect, useRef, useState, useCallback } from 'react';
import * as d3 from 'd3';

const PANEL_WIDTH = 360;

export default function NetworkGraph({ data, filteredData }) {
  const svgRef = useRef(null);
  const simulationRef = useRef(null);
  const selectionsRef = useRef(null); // { link, hitArea, node, label }
  const [tooltip, setTooltip] = useState(null);
  const [selectedNode, setSelectedNode] = useState(null);
  const [selectedLink, setSelectedLink] = useState(null);

  const hideTooltip = useCallback(() => setTooltip(null), []);

  // Use filteredData for panel details, fall back to full data
  const activeData = filteredData || data;

  // Find related links for a selected node
  const selectedLinks = selectedNode
    ? activeData.links.filter(l => {
        const sid = l.source.id ?? l.source;
        const tid = l.target.id ?? l.target;
        return sid === selectedNode.id || tid === selectedNode.id;
      })
    : [];

  // Find selected node's filtered stats
  const selectedNodeFiltered = selectedNode
    ? activeData.nodes.find(n => n.id === selectedNode.id) || selectedNode
    : null;

  // Find selected link's filtered stats
  const selectedLinkFiltered = selectedLink
    ? activeData.links.find(l => {
        const sid = l.source.id ?? l.source;
        const tid = l.target.id ?? l.target;
        const selSid = selectedLink.source.id ?? selectedLink.source;
        const selTid = selectedLink.target.id ?? selectedLink.target;
        return sid === selSid && tid === selTid;
      }) || selectedLink
    : null;

  useEffect(() => {
    if (!data) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    // Separate servers and clients, sort by traffic descending
    const servers = data.nodes
      .filter(n => n.id.startsWith('10.'))
      .sort((a, b) => b.totalConnections - a.totalConnections);
    const clients = data.nodes
      .filter(n => !n.id.startsWith('10.'))
      .sort((a, b) => b.totalConnections - a.totalConnections);

    // Size canvas based on node count — each node gets generous horizontal space
    const nodeSpacing = 200;
    const maxNodes = Math.max(servers.length, clients.length);
    const width = Math.max(maxNodes * nodeSpacing + 400, window.innerWidth * 3);
    const height = 2000;
    svg.attr('width', width).attr('height', height);

    // Two Y layers: servers on top, clients on bottom
    const serverY = height * 0.25;
    const clientY = height * 0.75;

    // Scale node radius by total connections
    const maxConn = d3.max(data.nodes, d => d.totalConnections);
    const radiusScale = d3.scaleSqrt().domain([1, maxConn]).range([6, 40]);

    // Scale link width by total count
    const maxLinkCount = d3.max(data.links, d => d.totalCount);
    const linkWidthScale = d3.scaleLinear().domain([1, maxLinkCount]).range([1, 6]);

    // Color by IP range
    const colorNode = (ip) => ip.startsWith('10.') ? '#4a90d9' : '#e8874a';

    // Assign each server its own evenly-spaced X position
    const padding = 150;
    const serverXPositions = new Map();
    const serverUsable = width - padding * 2;
    servers.forEach((s, i) => {
      serverXPositions.set(s.id, padding + (serverUsable / servers.length) * (i + 0.5));
    });

    // Assign each client its own evenly-spaced X position (sorted by traffic)
    const clientXPositions = new Map();
    const clientUsable = width - padding * 2;
    clients.forEach((c, i) => {
      clientXPositions.set(c.id, padding + (clientUsable / clients.length) * (i + 0.5));
    });

    // X/Y targets per node
    const xTarget = (d) => serverXPositions.get(d.id) ?? clientXPositions.get(d.id) ?? width / 2;
    const yTarget = (d) => d.id.startsWith('10.') ? serverY : clientY;

    // Container for zoom
    const g = svg.append('g');

    // Zoom behavior — start zoomed out to fit
    const zoom = d3.zoom()
      .scaleExtent([0.05, 8])
      .on('zoom', (event) => g.attr('transform', event.transform));
    svg.call(zoom);

    // Fit to screen on load
    const screenW = window.innerWidth;
    const screenH = window.innerHeight;
    const initialScale = Math.min(screenW / width, screenH / height) * 0.9;
    const tx = (screenW - width * initialScale) / 2;
    const ty = (screenH - height * initialScale) / 2;
    svg.call(zoom.transform, d3.zoomIdentity.translate(tx, ty).scale(initialScale));

    // Arrow markers for directed edges
    svg.append('defs').append('marker')
      .attr('id', 'arrowhead')
      .attr('viewBox', '0 -5 10 10')
      .attr('refX', 20)
      .attr('refY', 0)
      .attr('markerWidth', 8)
      .attr('markerHeight', 8)
      .attr('orient', 'auto')
      .append('path')
      .attr('d', 'M0,-5L10,0L0,5')
      .attr('fill', '#999');

    // Helper: is a link connected to a given node id?
    const isLinkConnected = (l, nodeId) => {
      const sid = l.source.id ?? l.source;
      const tid = l.target.id ?? l.target;
      return sid === nodeId || tid === nodeId;
    };

    // Click handler for links
    const handleLinkClick = (event, d) => {
      event.stopPropagation();
      setSelectedNode(null);
      setSelectedLink(prev => {
        const prevKey = prev ? `${prev.source.id ?? prev.source}->${prev.target.id ?? prev.target}` : null;
        const curKey = `${d.source.id ?? d.source}->${d.target.id ?? d.target}`;
        return prevKey === curKey ? null : d;
      });
    };

    // Restore a link's appearance based on current selection state
    const restoreLink = (el, d) => {
      const s = selectionsRef.current;
      const selNode = s?._selectedId;
      const selLinkKey = s?._selectedLinkKey;
      const dKey = `${d.source.id ?? d.source}->${d.target.id ?? d.target}`;

      if (selLinkKey && dKey === selLinkKey) {
        el.attr('stroke', '#4ae0e0').attr('stroke-opacity', 1);
      } else if (selNode && isLinkConnected(d, selNode)) {
        el.attr('stroke', '#4ae0e0').attr('stroke-opacity', 0.9);
      } else {
        const dimmed = selNode || selLinkKey;
        el.attr('stroke', '#666').attr('stroke-opacity', dimmed ? 0.06 : 0.3);
      }
    };

    // Links
    const link = g.append('g')
      .selectAll('line')
      .data(data.links)
      .join('line')
      .attr('stroke', '#666')
      .attr('stroke-opacity', 0.3)
      .attr('stroke-width', d => linkWidthScale(d.totalCount))
      .attr('marker-end', 'url(#arrowhead)')
      .style('cursor', 'pointer')
      .on('mouseenter', (event, d) => {
        d3.select(event.target).attr('stroke', '#fff').attr('stroke-opacity', 1);
        setTooltip({ x: event.clientX, y: event.clientY, type: 'link', data: d });
      })
      .on('mousemove', (event) => {
        setTooltip(prev => prev ? { ...prev, x: event.clientX, y: event.clientY } : null);
      })
      .on('mouseleave', (event, d) => {
        restoreLink(d3.select(event.target), d);
        hideTooltip();
      })
      .on('click', handleLinkClick);

    // Hit area for links (wider invisible target, even wider when selected)
    const hitArea = g.append('g')
      .selectAll('line')
      .data(data.links)
      .join('line')
      .attr('stroke', 'transparent')
      .attr('stroke-width', 15)
      .style('cursor', 'pointer')
      .on('mouseenter', (event, d) => {
        link.filter(l => l === d).attr('stroke', '#fff').attr('stroke-opacity', 1);
        setTooltip({ x: event.clientX, y: event.clientY, type: 'link', data: d });
      })
      .on('mousemove', (event) => {
        setTooltip(prev => prev ? { ...prev, x: event.clientX, y: event.clientY } : null);
      })
      .on('mouseleave', (event, d) => {
        restoreLink(link.filter(l => l === d), d);
        hideTooltip();
      })
      .on('click', handleLinkClick);

    // Nodes
    const node = g.append('g')
      .selectAll('circle')
      .data(data.nodes)
      .join('circle')
      .attr('r', d => radiusScale(d.totalConnections))
      .attr('fill', d => colorNode(d.id))
      .attr('stroke', '#222')
      .attr('stroke-width', 1.5)
      .style('cursor', 'pointer')
      .on('mouseenter', (event, d) => {
        d3.select(event.target).attr('stroke', '#fff').attr('stroke-width', 2.5);
        setTooltip({ x: event.clientX, y: event.clientY, type: 'node', data: d });
      })
      .on('mousemove', (event) => {
        setTooltip(prev => prev ? { ...prev, x: event.clientX, y: event.clientY } : null);
      })
      .on('mouseleave', (event, d) => {
        const sel = selectionsRef.current?._selectedId;
        const isSelected = sel === d.id;
        const isNeighbor = sel && data.links.some(l => isLinkConnected(l, sel) && isLinkConnected(l, d.id));
        if (isSelected) {
          d3.select(event.target).attr('stroke', '#4ae0e0').attr('stroke-width', 3);
        } else if (isNeighbor) {
          d3.select(event.target).attr('stroke', '#4ae0e0').attr('stroke-width', 2);
        } else {
          d3.select(event.target).attr('stroke', '#222').attr('stroke-width', 1.5);
        }
        hideTooltip();
      })
      .on('click', (event, d) => {
        event.stopPropagation();
        setSelectedLink(null);
        setSelectedNode(prev => prev?.id === d.id ? null : d);
      })
      .call(d3.drag()
        .on('start', (event, d) => {
          if (!event.active) simulationRef.current.alphaTarget(0.3).restart();
          d.fx = d.x;
          d.fy = d.y;
        })
        .on('drag', (event, d) => {
          d.fx = event.x;
          d.fy = event.y;
        })
        .on('end', (event, d) => {
          if (!event.active) simulationRef.current.alphaTarget(0);
          d.fx = null;
          d.fy = null;
        }));

    // Store selections for highlight effect
    selectionsRef.current = { link, hitArea, node, label: null, linkWidthScale, radiusScale, colorNode, isLinkConnected };

    // Labels for nodes
    const label = g.append('g')
      .selectAll('text')
      .data(data.nodes)
      .join('text')
      .text(d => d.id)
      .attr('font-size', 11)
      .attr('fill', '#ccc')
      .attr('dx', d => radiusScale(d.totalConnections) + 4)
      .attr('dy', 3)
      .style('pointer-events', 'none')
      .style('user-select', 'none');

    selectionsRef.current.label = label;

    // Click background to deselect
    svg.on('click', () => { setSelectedNode(null); setSelectedLink(null); });

    // Simulation with much more spread
    const simulation = d3.forceSimulation(data.nodes)
      .force('link', d3.forceLink(data.links).id(d => d.id).distance(400).strength(0.05))
      .force('charge', d3.forceManyBody().strength(-500).distanceMax(800))
      .force('x', d3.forceX(d => xTarget(d)).strength(0.4))
      .force('y', d3.forceY(d => yTarget(d)).strength(0.6))
      .force('collision', d3.forceCollide().radius(d => radiusScale(d.totalConnections) + 20))
      .on('tick', () => {
        link
          .attr('x1', d => d.source.x)
          .attr('y1', d => d.source.y)
          .attr('x2', d => d.target.x)
          .attr('y2', d => d.target.y);

        hitArea
          .attr('x1', d => d.source.x)
          .attr('y1', d => d.source.y)
          .attr('x2', d => d.target.x)
          .attr('y2', d => d.target.y);

        node
          .attr('cx', d => d.x)
          .attr('cy', d => d.y);

        label
          .attr('x', d => d.x)
          .attr('y', d => d.y);
      });

    simulationRef.current = simulation;

    return () => simulation.stop();
  }, [data, hideTooltip]);

  // Update visual weights when filteredData changes (without rebuilding layout)
  useEffect(() => {
    const s = selectionsRef.current;
    if (!s || !filteredData) return;

    const { link, hitArea, node, radiusScale } = s;

    // Build lookup maps for filtered data
    const filteredNodeMap = new Map();
    for (const n of filteredData.nodes) filteredNodeMap.set(n.id, n);

    const filteredLinkMap = new Map();
    for (const l of filteredData.links) {
      const sid = l.source.id ?? l.source;
      const tid = l.target.id ?? l.target;
      filteredLinkMap.set(`${sid}->${tid}`, l);
    }

    // Max filtered counts for scaling
    const maxFilteredConn = Math.max(1, ...filteredData.nodes.map(n => n.totalConnections));
    const maxFilteredLink = Math.max(1, ...filteredData.links.map(l => l.totalCount));

    const filteredRadiusScale = d3.scaleSqrt().domain([0, maxFilteredConn]).range([4, 40]);
    const filteredLinkWidth = d3.scaleLinear().domain([0, maxFilteredLink]).range([0.5, 8]);

    // Update node radii based on filtered traffic
    node.each(function (d) {
      const fn = filteredNodeMap.get(d.id);
      const count = fn ? fn.totalConnections : 0;
      d3.select(this)
        .transition().duration(300)
        .attr('r', count > 0 ? filteredRadiusScale(count) : 4)
        .attr('opacity', count > 0 ? 1 : 0.15);
    });

    // Update link widths based on filtered traffic
    link.each(function (d) {
      const sid = d.source.id ?? d.source;
      const tid = d.target.id ?? d.target;
      const fl = filteredLinkMap.get(`${sid}->${tid}`);
      const count = fl ? fl.totalCount : 0;
      d3.select(this)
        .transition().duration(300)
        .attr('stroke-width', count > 0 ? filteredLinkWidth(count) : 0.3)
        .attr('stroke-opacity', count > 0 ? 0.4 : 0.03);
    });

    // Update hit areas
    hitArea.each(function (d) {
      const sid = d.source.id ?? d.source;
      const tid = d.target.id ?? d.target;
      const fl = filteredLinkMap.get(`${sid}->${tid}`);
      const count = fl ? fl.totalCount : 0;
      d3.select(this).attr('stroke-width', count > 0 ? 15 : 5);
    });

    // Store filtered scales for other effects
    s._filteredLinkWidth = filteredLinkWidth;
    s._filteredLinkMap = filteredLinkMap;
    s._filteredNodeMap = filteredNodeMap;
  }, [filteredData]);

  // Highlight effect when a node is selected
  useEffect(() => {
    const s = selectionsRef.current;
    if (!s) return;

    const { link, hitArea, node, label, linkWidthScale, radiusScale, colorNode, isLinkConnected } = s;
    const selId = selectedNode?.id ?? null;
    s._selectedId = selId; // store for hover handlers

    if (!selId) {
      // Reset everything to defaults
      link
        .attr('stroke', '#666')
        .attr('stroke-opacity', 0.3)
        .attr('stroke-width', d => linkWidthScale(d.totalCount));
      hitArea.attr('stroke-width', 15);
      node
        .attr('opacity', 1)
        .attr('stroke', '#222')
        .attr('stroke-width', 1.5);
      label.attr('opacity', 1);
    } else {
      // Dim everything, then highlight connected
      link.each(function (d) {
        const connected = isLinkConnected(d, selId);
        d3.select(this)
          .attr('stroke', connected ? '#4ae0e0' : '#666')
          .attr('stroke-opacity', connected ? 0.9 : 0.06)
          .attr('stroke-width', connected ? Math.max(linkWidthScale(d.totalCount) * 2, 3) : linkWidthScale(d.totalCount));
      });
      hitArea.each(function (d) {
        const connected = isLinkConnected(d, selId);
        d3.select(this).attr('stroke-width', connected ? 30 : 15);
      });
      node.each(function (d) {
        const isSelected = d.id === selId;
        const isNeighbor = data.links.some(l => isLinkConnected(l, selId) && isLinkConnected(l, d.id));
        d3.select(this)
          .attr('opacity', isSelected || isNeighbor ? 1 : 0.15)
          .attr('stroke', isSelected ? '#4ae0e0' : isNeighbor ? '#4ae0e0' : '#222')
          .attr('stroke-width', isSelected ? 3 : isNeighbor ? 2 : 1.5);
      });
      label.each(function (d) {
        const isSelected = d.id === selId;
        const isNeighbor = data.links.some(l => isLinkConnected(l, selId) && isLinkConnected(l, d.id));
        d3.select(this).attr('opacity', isSelected || isNeighbor ? 1 : 0.1);
      });
    }
  }, [selectedNode, data]);

  // Highlight effect when a link is selected
  useEffect(() => {
    const s = selectionsRef.current;
    if (!s || selectedNode) return; // node selection takes priority

    const { link, hitArea } = s;
    const selLink = selectedLink;
    s._selectedLinkKey = selLink
      ? `${selLink.source.id ?? selLink.source}->${selLink.target.id ?? selLink.target}`
      : null;

    const linkKey = (d) => `${d.source.id ?? d.source}->${d.target.id ?? d.target}`;

    if (!selLink) {
      // Reset all links
      link
        .attr('stroke', '#666')
        .attr('stroke-opacity', 0.3);
      hitArea.attr('stroke-width', 15);
    } else {
      const selKey = s._selectedLinkKey;
      link.each(function (d) {
        const match = linkKey(d) === selKey;
        d3.select(this)
          .attr('stroke', match ? '#4ae0e0' : '#666')
          .attr('stroke-opacity', match ? 1 : 0.1);
      });
      hitArea.each(function (d) {
        const match = linkKey(d) === selKey;
        d3.select(this).attr('stroke-width', match ? 30 : 15);
      });
    }
  }, [selectedLink, selectedNode]);

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden', background: '#1a1a2e' }}>
      <svg ref={svgRef} style={{ display: 'block' }} />
      {tooltip && <Tooltip {...tooltip} />}
      {selectedNodeFiltered && (
        <DetailPanel
          node={selectedNodeFiltered}
          links={selectedLinks}
          onClose={() => setSelectedNode(null)}
        />
      )}
      {selectedLinkFiltered && !selectedNode && (
        <LinkDetailPanel
          link={selectedLinkFiltered}
          onClose={() => setSelectedLink(null)}
        />
      )}
      <Legend />
    </div>
  );
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Tooltip({ x, y, type, data }) {
  const style = {
    position: 'fixed',
    left: x + 15,
    top: y + 15,
    background: 'rgba(20, 20, 40, 0.95)',
    border: '1px solid #4a90d9',
    borderRadius: 6,
    padding: '8px 12px',
    color: '#e0e0e0',
    fontSize: 12,
    pointerEvents: 'none',
    zIndex: 1000,
    maxWidth: 260,
    boxShadow: '0 4px 20px rgba(0,0,0,0.5)',
  };

  if (type === 'node') {
    return (
      <div style={style}>
        <strong style={{ color: '#fff' }}>{data.id}</strong>
        <div style={{ color: '#aaa', marginTop: 2 }}>
          {data.totalConnections} connections &middot; {formatBytes(data.totalBytes)}
        </div>
        <div style={{ color: '#888', marginTop: 2, fontSize: 11 }}>Click for details</div>
      </div>
    );
  }

  return (
    <div style={style}>
      <strong style={{ color: '#fff' }}>{data.source.id ?? data.source} &rarr; {data.target.id ?? data.target}</strong>
      <div style={{ color: '#aaa', marginTop: 2 }}>
        {data.totalCount} requests &middot; {formatBytes(data.totalBytes)}
      </div>
      <div style={{ color: '#888', marginTop: 2, fontSize: 11 }}>Click for details</div>
    </div>
  );
}

function DetailPanel({ node, links, onClose }) {
  const inbound = links
    .filter(l => (l.target.id ?? l.target) === node.id)
    .sort((a, b) => b.totalCount - a.totalCount);
  const outbound = links
    .filter(l => (l.source.id ?? l.source) === node.id)
    .sort((a, b) => b.totalCount - a.totalCount);

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: PANEL_WIDTH,
      height: '100vh',
      background: 'rgba(14, 14, 30, 0.97)',
      borderRight: '1px solid #333',
      overflowY: 'auto',
      zIndex: 500,
      padding: '20px 16px',
      color: '#e0e0e0',
      fontSize: 13,
      boxShadow: '4px 0 24px rgba(0,0,0,0.5)',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ fontWeight: 'bold', fontSize: 18, color: '#fff' }}>{node.id}</div>
        <button
          onClick={onClose}
          style={{
            background: 'transparent',
            border: '1px solid #555',
            color: '#aaa',
            borderRadius: 4,
            padding: '4px 10px',
            cursor: 'pointer',
            fontSize: 13,
          }}
        >
          Close
        </button>
      </div>

      <div style={{ marginBottom: 16, padding: '10px 12px', background: 'rgba(255,255,255,0.04)', borderRadius: 6 }}>
        <div>Total connections: <strong style={{ color: '#fff' }}>{node.totalConnections}</strong></div>
        <div>Total bytes: <strong style={{ color: '#fff' }}>{formatBytes(node.totalBytes)}</strong></div>
      </div>

      {/* Ingress ports */}
      {node.ingress.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 'bold', color: '#6ecf6e', marginBottom: 6, fontSize: 14 }}>
            Ingress Ports (incoming)
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ color: '#888', borderBottom: '1px solid #333', fontSize: 11 }}>
                <th style={{ textAlign: 'left', padding: '4px 6px' }}>Port</th>
                <th style={{ textAlign: 'left', padding: '4px 6px' }}>Service</th>
                <th style={{ textAlign: 'right', padding: '4px 6px' }}>Count</th>
                <th style={{ textAlign: 'right', padding: '4px 6px' }}>Bytes</th>
              </tr>
            </thead>
            <tbody>
              {node.ingress.map(p => (
                <tr key={p.port} style={{ borderBottom: '1px solid #1a1a2e' }}>
                  <td style={{ padding: '4px 6px', fontFamily: 'monospace' }}>{p.port}</td>
                  <td style={{ padding: '4px 6px', color: '#aaa' }}>{p.service}</td>
                  <td style={{ textAlign: 'right', padding: '4px 6px' }}>{p.count}</td>
                  <td style={{ textAlign: 'right', padding: '4px 6px', color: '#aaa' }}>{formatBytes(p.bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Egress ports */}
      {node.egress.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 'bold', color: '#e88a4a', marginBottom: 6, fontSize: 14 }}>
            Egress Ports (outgoing)
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ color: '#888', borderBottom: '1px solid #333', fontSize: 11 }}>
                <th style={{ textAlign: 'left', padding: '4px 6px' }}>Port</th>
                <th style={{ textAlign: 'left', padding: '4px 6px' }}>Service</th>
                <th style={{ textAlign: 'right', padding: '4px 6px' }}>Count</th>
                <th style={{ textAlign: 'right', padding: '4px 6px' }}>Bytes</th>
              </tr>
            </thead>
            <tbody>
              {node.egress.map(p => (
                <tr key={p.port} style={{ borderBottom: '1px solid #1a1a2e' }}>
                  <td style={{ padding: '4px 6px', fontFamily: 'monospace' }}>{p.port}</td>
                  <td style={{ padding: '4px 6px', color: '#aaa' }}>{p.service}</td>
                  <td style={{ textAlign: 'right', padding: '4px 6px' }}>{p.count}</td>
                  <td style={{ textAlign: 'right', padding: '4px 6px', color: '#aaa' }}>{formatBytes(p.bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Connected nodes - Inbound */}
      {inbound.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 'bold', color: '#6ecf6e', marginBottom: 6, fontSize: 14 }}>
            Inbound Connections ({inbound.length})
          </div>
          {inbound.map(l => {
            const srcId = l.source.id ?? l.source;
            return (
              <div key={srcId} style={{
                padding: '6px 8px',
                marginBottom: 4,
                background: 'rgba(255,255,255,0.03)',
                borderRadius: 4,
                borderLeft: '3px solid #6ecf6e',
              }}>
                <div style={{ fontFamily: 'monospace', color: '#fff' }}>{srcId} &rarr; {node.id}</div>
                <div style={{ fontSize: 11, color: '#aaa', marginTop: 2 }}>
                  {l.totalCount} requests &middot; {formatBytes(l.totalBytes)}
                  &nbsp;&middot;&nbsp;
                  Ports: {l.ports.map(p => `${p.port}/${p.service}`).join(', ')}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Connected nodes - Outbound */}
      {outbound.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 'bold', color: '#e88a4a', marginBottom: 6, fontSize: 14 }}>
            Outbound Connections ({outbound.length})
          </div>
          {outbound.map(l => {
            const tgtId = l.target.id ?? l.target;
            return (
              <div key={tgtId} style={{
                padding: '6px 8px',
                marginBottom: 4,
                background: 'rgba(255,255,255,0.03)',
                borderRadius: 4,
                borderLeft: '3px solid #e88a4a',
              }}>
                <div style={{ fontFamily: 'monospace', color: '#fff' }}>{node.id} &rarr; {tgtId}</div>
                <div style={{ fontSize: 11, color: '#aaa', marginTop: 2 }}>
                  {l.totalCount} requests &middot; {formatBytes(l.totalBytes)}
                  &nbsp;&middot;&nbsp;
                  Ports: {l.ports.map(p => `${p.port}/${p.service}`).join(', ')}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function LinkDetailPanel({ link, onClose }) {
  const srcId = link.source.id ?? link.source;
  const tgtId = link.target.id ?? link.target;

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: PANEL_WIDTH,
      height: '100vh',
      background: 'rgba(14, 14, 30, 0.97)',
      borderRight: '1px solid #333',
      overflowY: 'auto',
      zIndex: 500,
      padding: '20px 16px',
      color: '#e0e0e0',
      fontSize: 13,
      boxShadow: '4px 0 24px rgba(0,0,0,0.5)',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ fontWeight: 'bold', fontSize: 16, color: '#fff' }}>Connection Details</div>
        <button
          onClick={onClose}
          style={{
            background: 'transparent',
            border: '1px solid #555',
            color: '#aaa',
            borderRadius: 4,
            padding: '4px 10px',
            cursor: 'pointer',
            fontSize: 13,
          }}
        >
          Close
        </button>
      </div>

      {/* Direction */}
      <div style={{
        padding: '12px',
        background: 'rgba(255,255,255,0.04)',
        borderRadius: 6,
        marginBottom: 16,
        borderLeft: '3px solid #4ae0e0',
      }}>
        <div style={{ fontSize: 11, color: '#888', marginBottom: 4 }}>Direction</div>
        <div style={{ fontFamily: 'monospace', fontSize: 15, color: '#fff' }}>
          {srcId} &rarr; {tgtId}
        </div>
      </div>

      {/* Summary */}
      <div style={{ marginBottom: 16, padding: '10px 12px', background: 'rgba(255,255,255,0.04)', borderRadius: 6 }}>
        <div>Total requests: <strong style={{ color: '#fff' }}>{link.totalCount}</strong></div>
        <div>Total bytes: <strong style={{ color: '#fff' }}>{formatBytes(link.totalBytes)}</strong></div>
        <div>Unique ports: <strong style={{ color: '#fff' }}>{link.ports.length}</strong></div>
      </div>

      {/* Port breakdown */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontWeight: 'bold', color: '#4ae0e0', marginBottom: 8, fontSize: 14 }}>
          Port Breakdown
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ color: '#888', borderBottom: '1px solid #333', fontSize: 11 }}>
              <th style={{ textAlign: 'left', padding: '4px 6px' }}>Port</th>
              <th style={{ textAlign: 'left', padding: '4px 6px' }}>Protocol</th>
              <th style={{ textAlign: 'right', padding: '4px 6px' }}>Count</th>
              <th style={{ textAlign: 'right', padding: '4px 6px' }}>Bytes</th>
              <th style={{ textAlign: 'right', padding: '4px 6px' }}>%</th>
            </tr>
          </thead>
          <tbody>
            {link.ports.map(p => (
              <tr key={p.port} style={{ borderBottom: '1px solid #1a1a2e' }}>
                <td style={{ padding: '4px 6px', fontFamily: 'monospace' }}>{p.port}</td>
                <td style={{ padding: '4px 6px', color: '#aaa' }}>{p.service || '—'}</td>
                <td style={{ textAlign: 'right', padding: '4px 6px' }}>{p.count}</td>
                <td style={{ textAlign: 'right', padding: '4px 6px', color: '#aaa' }}>{formatBytes(p.bytes)}</td>
                <td style={{ textAlign: 'right', padding: '4px 6px', color: '#4ae0e0' }}>
                  {((p.count / link.totalCount) * 100).toFixed(1)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Visual bar chart of port distribution */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontWeight: 'bold', color: '#4ae0e0', marginBottom: 8, fontSize: 14 }}>
          Distribution
        </div>
        {link.ports.map(p => {
          const pct = (p.count / link.totalCount) * 100;
          return (
            <div key={p.port} style={{ marginBottom: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 2 }}>
                <span style={{ fontFamily: 'monospace' }}>:{p.port} {p.service ? `(${p.service})` : ''}</span>
                <span style={{ color: '#aaa' }}>{p.count} req</span>
              </div>
              <div style={{ height: 6, background: 'rgba(255,255,255,0.06)', borderRadius: 3 }}>
                <div style={{
                  height: '100%',
                  width: `${pct}%`,
                  background: '#4ae0e0',
                  borderRadius: 3,
                }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Legend() {
  return (
    <div style={{
      position: 'fixed',
      top: 16,
      right: 16,
      background: 'rgba(20, 20, 40, 0.9)',
      border: '1px solid #333',
      borderRadius: 8,
      padding: '12px 16px',
      color: '#ccc',
      fontSize: 13,
      zIndex: 100,
    }}>
      <div style={{ fontWeight: 'bold', marginBottom: 8, color: '#fff', fontSize: 14 }}>Network Traffic Viewer</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: '50%', background: '#4a90d9' }} />
        Server (10.x.x.x)
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: '50%', background: '#e8874a' }} />
        Client (192.168.x.x)
      </div>
      <div style={{ fontSize: 11, color: '#888' }}>
        Node size = connection count<br />
        Top row = servers &middot; Bottom row = clients<br />
        Line thickness = traffic volume<br />
        Scroll to zoom &middot; Drag nodes &middot; Click for details
      </div>
    </div>
  );
}
