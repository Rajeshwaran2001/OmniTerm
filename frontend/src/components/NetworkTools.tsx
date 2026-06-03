import { useState } from 'react';
import { ScanSubnet } from '../../wailsjs/go/main/NetworkScanner';
import { main } from '../../wailsjs/go/models';
import { Activity, Search, ShieldCheck } from 'lucide-react';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';

export default function NetworkTools(): JSX.Element {
  const [baseIP, setBaseIP] = useState('192.168.1');
  const [targetPort, setTargetPort] = useState(22);
  const [results, setResults] = useState<main.ScanResult[]>([]);
  const [scanning, setScanning] = useState(false);

  const handleScan = async (e: React.FormEvent): Promise<void> => {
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
    <div style={{ flex: 1, padding: 'var(--space-32)', backgroundColor: 'var(--surface-base)', overflowY: 'auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-12)', marginBottom: 'var(--space-32)' }}>
        <Activity size={28} color="var(--accent)" />
        <h2 style={{ margin: 0 }}>Network Diagnostics</h2>
      </div>

      <div style={{ backgroundColor: 'var(--surface-card)', padding: 'var(--space-20)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-1)', marginBottom: 'var(--space-32)' }}>
        <h3 style={{ marginTop: 0, fontSize: 'var(--font-size-md)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 'var(--space-8)' }}>Subnet Sweeper</h3>
        <p style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-base)' }}>Rapidly sweep a `/24` subnet for open ports using concurrent TCP dialing.</p>

        <form onSubmit={handleScan} style={{ display: 'flex', gap: 'var(--space-16)', alignItems: 'flex-end', marginTop: 'var(--space-20)' }}>
          <div style={{ flex: 2 }}>
            <Input
              label="Base IP (e.g. 192.168.1)"
              value={baseIP}
              onChange={(e) => setBaseIP(e.target.value)}
              required
            />
          </div>
          <div style={{ flex: 1 }}>
            <Input
              label="Target Port"
              type="number"
              value={targetPort}
              onChange={(e) => setTargetPort(Number(e.target.value))}
              required
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            isLoading={scanning}
            leftIcon={<Search size={18} />}
          >
            Run Scan
          </Button>
        </form>
      </div>

      {results.length > 0 && (
        <div style={{ backgroundColor: 'var(--surface-card)', padding: 'var(--space-20)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-1)' }}>
          <h3 style={{ marginTop: 0, fontSize: 'var(--font-size-md)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 'var(--space-8)' }}>Discovered Hosts</h3>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 'var(--space-16)', marginTop: 'var(--space-20)' }}>
            {results.map((r, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-8)', padding: 'var(--space-16)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', backgroundColor: 'var(--surface-base)' }}>
                <ShieldCheck size={20} color="var(--success)" />
                <div>
                  <div style={{ fontWeight: 600, fontSize: 'var(--font-size-base)', fontFamily: 'var(--font-mono)' }}>{r.ip}</div>
                  <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>Port {r.port} Open</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!scanning && results.length === 0 && (
        <div style={{ textAlign: 'center', padding: 'var(--space-48)', color: 'var(--text-muted)', fontStyle: 'italic' }}>
          Ready to scan.
        </div>
      )}
    </div>
  );
}
