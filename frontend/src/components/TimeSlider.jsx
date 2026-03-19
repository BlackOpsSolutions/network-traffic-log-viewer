import { useRef, useCallback, useEffect, useState } from 'react';

// Unix epoch -> "YYYY-MM-DDTHH:mm:ss" for datetime-local input
function tsToInputValue(ts) {
  const d = new Date(ts * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// "YYYY-MM-DDTHH:mm:ss" -> unix epoch
function inputValueToTs(val) {
  const d = new Date(val);
  return d.getTime() / 1000;
}

function formatDuration(seconds) {
  if (seconds < 60) return `${seconds.toFixed(0)}s`;
  if (seconds < 3600) return `${(seconds / 60).toFixed(1)}m`;
  if (seconds < 86400) return `${(seconds / 3600).toFixed(1)}h`;
  return `${(seconds / 86400).toFixed(1)}d`;
}

function formatTimeShort(ts) {
  const d = new Date(ts * 1000);
  return d.toLocaleString(undefined, {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
}

const inputStyle = {
  background: 'rgba(255,255,255,0.06)',
  border: '1px solid #444',
  borderRadius: 4,
  color: '#fff',
  fontFamily: 'monospace',
  fontSize: 11,
  padding: '3px 6px',
  cursor: 'pointer',
  colorScheme: 'dark',
};

export default function TimeSlider({ minTs, maxTs, value, onChange, totalConnections, filteredConnections }) {
  const trackRef = useRef(null);
  const [dragging, setDragging] = useState(null);
  const range = maxTs - minTs;

  const posToTs = useCallback((clientX) => {
    const rect = trackRef.current.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return minTs + pct * range;
  }, [minTs, range]);

  const handleMouseDown = (handle) => (e) => {
    e.preventDefault();
    setDragging(handle);
  };

  useEffect(() => {
    if (!dragging) return;
    const handleMove = (e) => {
      const ts = posToTs(e.clientX);
      onChange(prev => {
        if (dragging === 'start') {
          return [Math.min(ts, prev[1] - range * 0.005), prev[1]];
        } else {
          return [prev[0], Math.max(ts, prev[0] + range * 0.005)];
        }
      });
    };
    const handleUp = () => setDragging(null);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [dragging, posToTs, onChange, range]);

  const handleTrackClick = (e) => {
    if (dragging) return;
    const ts = posToTs(e.clientX);
    onChange(prev => {
      const distStart = Math.abs(ts - prev[0]);
      const distEnd = Math.abs(ts - prev[1]);
      if (distStart < distEnd) {
        return [Math.min(ts, prev[1] - range * 0.005), prev[1]];
      } else {
        return [prev[0], Math.max(ts, prev[0] + range * 0.005)];
      }
    });
  };

  const handleStartChange = (e) => {
    const ts = inputValueToTs(e.target.value);
    if (!isNaN(ts)) {
      onChange(prev => [Math.max(minTs, Math.min(ts, prev[1] - 1)), prev[1]]);
    }
  };

  const handleEndChange = (e) => {
    const ts = inputValueToTs(e.target.value);
    if (!isNaN(ts)) {
      onChange(prev => [prev[0], Math.min(maxTs, Math.max(ts, prev[0] + 1))]);
    }
  };

  const startPct = ((value[0] - minTs) / range) * 100;
  const endPct = ((value[1] - minTs) / range) * 100;

  return (
    <div style={{
      position: 'fixed',
      bottom: 60,
      left: '50%',
      transform: 'translateX(-50%)',
      width: '70vw',
      maxWidth: 900,
      background: 'rgba(14, 14, 30, 0.95)',
      border: '1px solid #333',
      borderRadius: 8,
      padding: '12px 20px',
      zIndex: 600,
      color: '#ccc',
      fontSize: 12,
      boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
    }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ color: '#888' }}>From</span>
          <input
            type="datetime-local"
            step="1"
            value={tsToInputValue(value[0])}
            min={tsToInputValue(minTs)}
            max={tsToInputValue(value[1] - 1)}
            onChange={handleStartChange}
            style={inputStyle}
          />
          <span style={{ color: '#555' }}>&rarr;</span>
          <span style={{ color: '#888' }}>To</span>
          <input
            type="datetime-local"
            step="1"
            value={tsToInputValue(value[1])}
            min={tsToInputValue(value[0] + 1)}
            max={tsToInputValue(maxTs)}
            onChange={handleEndChange}
            style={inputStyle}
          />
          <span style={{ color: '#4ae0e0', fontSize: 11 }}>
            ({formatDuration(value[1] - value[0])})
          </span>
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span style={{ color: '#aaa', fontSize: 11 }}>
            {filteredConnections} / {totalConnections} connections
          </span>
          <button onClick={() => onChange([minTs, maxTs])} style={{
            background: 'transparent',
            border: '1px solid #555',
            color: '#aaa',
            borderRadius: 4,
            padding: '2px 8px',
            cursor: 'pointer',
            fontSize: 11,
          }}>
            Reset
          </button>
        </div>
      </div>

      {/* Track */}
      <div
        ref={trackRef}
        onMouseDown={handleTrackClick}
        style={{ position: 'relative', height: 24, cursor: 'pointer' }}
      >
        <div style={{
          position: 'absolute', top: 10, left: 0, right: 0,
          height: 4, background: '#222', borderRadius: 2,
        }} />
        <div style={{
          position: 'absolute', top: 10,
          left: `${startPct}%`,
          width: `${endPct - startPct}%`,
          height: 4, background: '#4a90d9', borderRadius: 2,
        }} />
        <div
          onMouseDown={handleMouseDown('start')}
          style={{
            position: 'absolute', top: 4,
            left: `${startPct}%`, transform: 'translateX(-50%)',
            width: 16, height: 16, borderRadius: '50%',
            background: dragging === 'start' ? '#fff' : '#4a90d9',
            border: '2px solid #fff', cursor: 'ew-resize', zIndex: 2,
          }}
        />
        <div
          onMouseDown={handleMouseDown('end')}
          style={{
            position: 'absolute', top: 4,
            left: `${endPct}%`, transform: 'translateX(-50%)',
            width: 16, height: 16, borderRadius: '50%',
            background: dragging === 'end' ? '#fff' : '#4a90d9',
            border: '2px solid #fff', cursor: 'ew-resize', zIndex: 2,
          }}
        />
      </div>

      {/* Labels */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 2, fontSize: 10, color: '#555' }}>
        <span>{formatTimeShort(minTs)}</span>
        <span>{formatTimeShort(maxTs)}</span>
      </div>
    </div>
  );
}
