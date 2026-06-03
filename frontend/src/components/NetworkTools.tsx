import { useState } from 'react';
import { ScanSubnet } from '../../wailsjs/go/main/NetworkScanner';
import { main } from '../../wailsjs/go/models';
import { Activity, Search, ShieldCheck } from 'lucide-react';

export default function NetworkTools() {
  const [baseIP, setBaseIP] = useState('192.168.1');
  const [targetPort, setTargetPort] = useState(22);
  const [results, setResults] = useState<main.ScanResult[]>([]);
  const [scanning, setScanning] = useState(false);

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    setScanning(true);
    setResults([]);
    try {
      const res = await ScanSubnet(baseIP, targetPort);
      setResults(res || []);
    } catch (err) {
      console.error(err);
    } finally {
      setScanning(false);
    }
  };

  return (
    <div style={{ flex: 1, padding: '30px', backgroundColor: 'var(--bg-app)', overflowY: 'auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '30px' }}>
        <Activity size={28} color="var(--accent-color)" />
        <h2 style={{ margin: 0 }}>Network Diagnostics</h2>
      </div>

      <div style={{ backgroundColor: 'var(--bg-panel)', padding: '20px', borderRadius: '12px', boxShadow: 'var(--shadow-sm)', marginBottom: '30px' }}>
        <h3 style={{ marginTop: 0, fontSize: '1.1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>Subnet Sweeper</h3>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Rapidly sweep a `/24` subnet for open ports using concurrent TCP dialing.</p>
        
        <form onSubmit={handleScan} style={{ display: 'flex', gap: '15px', alignItems: 'flex-end', marginTop: '20px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', flex: 2 }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '5px' }}>Base IP (e.g. 192.168.1)</label>
            <input className="vault-input" style={{ margin: 0 }} value={baseIP} onChange={(e) => setBaseIP(e.target.value)} required />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '5px' }}>Target Port</label>
            <input type="number" className="vault-input" style={{ margin: 0 }} value={targetPort} onChange={(e) => setTargetPort(Number(e.target.value))} required />
          </div>
          <button type="submit" className="vault-btn" style={{ flex: 1, height: '45px', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px' }} disabled={scanning}>
            {scanning ? 'Sweeping...' : <><Search size={18} /> Run Scan</>}
          </button>
        </form>
      </div>

      {results.length > 0 && (
        <div style={{ backgroundColor: 'var(--bg-panel)', padding: '20px', borderRadius: '12px', boxShadow: 'var(--shadow-sm)' }}>
          <h3 style={{ marginTop: 0, fontSize: '1.1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>Discovered Hosts</h3>
          
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '15px', marginTop: '20px' }}>
            {results.map((r, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '15px', borderRadius: '8px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-input)' }}>
                <ShieldCheck size={20} color="#10b981" />
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{r.ip}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Port {r.port} Open</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      
      {!scanning && results.length === 0 && (
        <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
          Ready to scan.
        </div>
      )}
    </div>
  );
}
