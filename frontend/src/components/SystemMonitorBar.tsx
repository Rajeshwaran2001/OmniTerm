import { useState, useEffect } from 'react';
import { EventsOn, EventsOff } from '../../wailsjs/runtime/runtime';
import { Cpu, HardDrive, Clock, Activity } from 'lucide-react';

export default function SystemMonitorBar({ connID }: { connID: string }) {
  const [cpu, setCpu] = useState(0);
  const [memUsed, setMemUsed] = useState(0);
  const [memTotal, setMemTotal] = useState(0);
  const [disk, setDisk] = useState('0');
  const [uptime, setUptime] = useState(0);

  useEffect(() => {
    EventsOn(`ssh:telemetry:${connID}`, (data: string) => {
      try {
        const stats = JSON.parse(data);
        setCpu(Number(stats.cpu) || 0);
        setMemUsed(stats.mem?.used || 0);
        setMemTotal(stats.mem?.total || 1); // fallback to 1 to avoid NaN div
        setDisk(stats.disk);
        setUptime(Number(stats.uptime) || 0);
      } catch (e) {
        console.error("Telemetry parse err:", e);
      }
    });

    return () => {
      EventsOff(`ssh:telemetry:${connID}`);
    };
  }, [connID]);

  const formatUptime = (seconds: number) => {
    const d = Math.floor(seconds / (3600*24));
    const h = Math.floor(seconds % (3600*24) / 3600);
    const m = Math.floor(seconds % 3600 / 60);
    
    if (d > 0) return `${d} days ${h} hrs`;
    if (h > 0) return `${h} hours ${m} min`;
    return `${m} minutes`;
  };

  const getCpuColor = (perc: number) => {
    if (perc > 80) return '#ef4444'; // Red
    if (perc > 50) return '#f59e0b'; // Yellow
    return '#10b981'; // Green
  };

  const memPerc = memTotal > 1 ? (memUsed / memTotal) * 100 : 0;

  return (
    <div style={{
      height: '28px',
      backgroundColor: '#18181b', // very dark
      borderTop: '1px solid #27272a',
      display: 'flex',
      alignItems: 'center',
      padding: '0 10px',
      fontSize: '0.75rem',
      color: '#a1a1aa', // zinc-400
      fontFamily: 'monospace',
      gap: '20px'
    }}>
      
      {/* CPU */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', borderRight: '1px solid #3f3f46', paddingRight: '20px' }}>
         <Cpu size={14} color={getCpuColor(cpu)} />
         <span>CPU: {cpu.toFixed(1)}%</span>
         <div style={{ width: '40px', height: '6px', backgroundColor: '#3f3f46', borderRadius: '3px', overflow: 'hidden' }}>
            <div style={{ width: `${cpu}%`, height: '100%', backgroundColor: getCpuColor(cpu), transition: 'width 0.5s' }} />
         </div>
      </div>

      {/* RAM */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', borderRight: '1px solid #3f3f46', paddingRight: '20px' }}>
         <Activity size={14} color="#10b981" />
         <span>RAM: {(memUsed/1024).toFixed(2)} GB / {(memTotal/1024).toFixed(2)} GB</span>
         <div style={{ width: '40px', height: '6px', backgroundColor: '#3f3f46', borderRadius: '3px', overflow: 'hidden' }}>
            <div style={{ width: `${memPerc}%`, height: '100%', backgroundColor: '#10b981', transition: 'width 0.5s' }} />
         </div>
      </div>

      {/* Uptime */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', borderRight: '1px solid #3f3f46', paddingRight: '20px' }}>
         <Clock size={14} color="#3b82f6" />
         <span>UP: {formatUptime(uptime)}</span>
      </div>

      {/* Disk */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
         <HardDrive size={14} color="#8b5cf6" />
         <span>/: {disk}%</span>
      </div>
      
    </div>
  );
}
