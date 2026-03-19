import { useState, useEffect, useCallback, useMemo } from 'react';
import NetworkGraph from './components/NetworkGraph';
import TimeSlider from './components/TimeSlider';
import { processNetworkData, aggregateConnections } from './utils/processData';

const SAMPLE_URL = '/sample-data-small.json.txt';

function App() {
  const [rawData, setRawData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [fileName, setFileName] = useState(null);
  const [timeRange, setTimeRange] = useState(null); // [startTs, endTs]

  const loadData = useCallback((text, name) => {
    try {
      const data = processNetworkData(text);
      setRawData(data);
      setFileName(name);
      setTimeRange([data.minTs, data.maxTs]);
      setError(null);
    } catch (err) {
      setError(`Failed to parse "${name}": ${err.message}`);
      setRawData(null);
    }
    setLoading(false);
  }, []);

  const loadFromUrl = useCallback((url, name) => {
    setLoading(true);
    setError(null);
    fetch(url)
      .then(res => {
        if (!res.ok) throw new Error(`Failed to load ${name}`);
        return res.text();
      })
      .then(text => loadData(text, name))
      .catch(err => {
        setError(err.message);
        setLoading(false);
      });
  }, [loadData]);

  useEffect(() => {
    loadFromUrl(SAMPLE_URL, 'Sample');
  }, [loadFromUrl]);

  // Full graph for layout (always all nodes/links)
  const fullData = rawData?.graph ?? null;

  // Time-filtered graph for visual weights
  const filteredData = useMemo(() => {
    if (!rawData || !timeRange) return null;
    const [start, end] = timeRange;
    if (start <= rawData.minTs && end >= rawData.maxTs) return rawData.graph;
    const filtered = rawData.connections.filter(c => c.ts >= start && c.ts <= end);
    return aggregateConnections(filtered);
  }, [rawData, timeRange]);

  const filteredCount = useMemo(() => {
    if (!rawData || !timeRange) return 0;
    const [start, end] = timeRange;
    if (start <= rawData.minTs && end >= rawData.maxTs) return rawData.connections.length;
    return rawData.connections.filter(c => c.ts >= start && c.ts <= end).length;
  }, [rawData, timeRange]);

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setError(null);
    const reader = new FileReader();
    reader.onload = () => loadData(reader.result, file.name);
    reader.onerror = () => {
      setError('Failed to read file');
      setLoading(false);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadSample = () => {
    const a = document.createElement('a');
    a.href = SAMPLE_URL;
    a.download = 'sample-network-data.txt';
    a.click();
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#1a1a2e', color: '#ccc', fontSize: 18 }}>
        Loading network data...
      </div>
    );
  }

  if (!fullData) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#1a1a2e', color: '#ccc', gap: 16 }}>
        {error && <div style={{ color: '#e55', marginBottom: 8 }}>{error}</div>}
        <FilePickerButton onChange={handleFileUpload} />
        <button onClick={() => loadFromUrl(SAMPLE_URL, 'Sample')} style={linkBtnStyle}>or load sample data</button>
        <button onClick={handleDownloadSample} style={linkBtnStyle}>download sample file</button>
      </div>
    );
  }

  return (
    <div style={{ position: 'relative' }}>
      <div style={{
        position: 'fixed', top: 12, left: '50%', transform: 'translateX(-50%)',
        zIndex: 600, color: '#fff', fontSize: 18, fontWeight: 'bold',
        letterSpacing: 1, textShadow: '0 2px 8px rgba(0,0,0,0.6)',
      }}>
        BlackOps NetLogViewer
      </div>
      <NetworkGraph data={fullData} filteredData={filteredData} />
      {rawData && (
        <TimeSlider
          minTs={rawData.minTs}
          maxTs={rawData.maxTs}
          value={timeRange}
          onChange={setTimeRange}
          totalConnections={rawData.connections.length}
          filteredConnections={filteredCount}
        />
      )}
      <TopBar
        fileName={fileName}
        onChange={handleFileUpload}
        onLoadSample={() => loadFromUrl(SAMPLE_URL, 'Sample')}
        onDownload={handleDownloadSample}
      />
      <div style={{
        position: 'fixed', bottom: 4, left: '50%', transform: 'translateX(-50%)',
        zIndex: 600, color: '#555', fontSize: 10,
      }}>
        Powered by BlackOps Solutions IT
      </div>
      {error && (
        <div style={{ position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)', background: '#411', border: '1px solid #e55', borderRadius: 6, padding: '8px 16px', color: '#e55', zIndex: 1000 }}>
          {error}
        </div>
      )}
    </div>
  );
}

function FilePickerButton({ onChange }) {
  return (
    <label style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 8,
      padding: '10px 20px',
      background: '#4a90d9',
      color: '#fff',
      borderRadius: 6,
      cursor: 'pointer',
      fontSize: 14,
      fontWeight: 'bold',
    }}>
      Upload Log File
      <input
        type="file"
        accept=".txt,.json,.log,.jsonl"
        onChange={onChange}
        style={{ display: 'none' }}
      />
    </label>
  );
}

function TopBar({ fileName, onChange, onLoadSample, onDownload }) {
  return (
    <div style={{
      position: 'fixed',
      bottom: 16,
      left: '50%',
      transform: 'translateX(-50%)',
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      background: 'rgba(14, 14, 30, 0.95)',
      border: '1px solid #333',
      borderRadius: 8,
      padding: '8px 16px',
      zIndex: 600,
      color: '#ccc',
      fontSize: 13,
    }}>
      <span style={{ color: '#888' }}>Loaded:</span>
      <span style={{ color: '#fff', fontWeight: 'bold' }}>{fileName}</span>
      <Divider />
      <label style={uploadBtnStyle}>
        Upload File
        <input
          type="file"
          accept=".txt,.json,.log,.jsonl"
          onChange={onChange}
          style={{ display: 'none' }}
        />
      </label>
      <Divider />
      <button onClick={onLoadSample} style={barBtnStyle}>Load Sample</button>
      <button onClick={onDownload} style={barBtnStyle}>Download Sample</button>
    </div>
  );
}

function Divider() {
  return <div style={{ width: 1, height: 20, background: '#444' }} />;
}

const barBtnStyle = {
  background: 'transparent',
  border: '1px solid #555',
  color: '#aaa',
  borderRadius: 4,
  padding: '5px 12px',
  cursor: 'pointer',
  fontSize: 12,
};

const uploadBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '5px 12px',
  background: '#4a90d9',
  color: '#fff',
  borderRadius: 4,
  cursor: 'pointer',
  fontSize: 12,
  fontWeight: 'bold',
};

const linkBtnStyle = {
  background: 'transparent',
  border: 'none',
  color: '#4a90d9',
  cursor: 'pointer',
  fontSize: 13,
  textDecoration: 'underline',
};

export default App;
